/**
 * [INPUT]: depends on describe, test, expect from "nsh/test"; depends on en, zhCN, translate, t, localizeAppError, localizeSubtitleGroupLabel, localizeSubtitleChoiceLabel from ../src/i18n; depends on createLocaleStore, localeStore, LOCALE_STORAGE_KEY from ../src/stores/localeStore; depends on createMemoryStorage from ../src/services/storageAdapter; depends on error classes from ../src/models/errors; depends on formatRelativeTime from ../src/utils/format
 * [OUTPUT]: executable NSH headless unit test suite verifying i18n dictionary parity, reactive translation, error localization, and localeStore persistence
 * [POS]: tests/ localization verification suite ensuring zero drift between English and Simplified Chinese dictionaries
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { describe, expect, test } from "nsh/test";

import {
  en,
  localizeAppError,
  localizeSubtitleChoiceLabel,
  localizeSubtitleGroupLabel,
  t,
  translate,
  type TranslationKey,
  zhCN,
} from "../src/i18n/index.ts";
import {
  AuthError,
  NetworkError,
  NotFoundError,
  RateLimitError,
  SessionExpiredError,
} from "../src/models/errors.ts";
import { createMemoryStorage } from "../src/services/storageAdapter.ts";
import {
  createLocaleStore,
  LOCALE_STORAGE_KEY,
  localeStore,
} from "../src/stores/localeStore.ts";
import { formatRelativeTime } from "../src/utils/format.ts";

function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{(\w+)\}/g) ?? [];
  return [...new Set(matches)].sort();
}

// ============================================================================
// 1. Dictionary Key & Placeholder Parity
// ============================================================================

describe("i18n dictionary parity", () => {
  test("en and zhCN have identical keys, non-empty values, and matching {placeholders}", () => {
    const enKeys = Object.keys(en).sort();
    const zhKeys = Object.keys(zhCN).sort();
    expect(zhKeys).toEqual(enKeys);
    expect(enKeys.length).toBeGreaterThan(100);

    for (const key of enKeys as TranslationKey[]) {
      const enVal = en[key];
      const zhVal = zhCN[key];
      expect(enVal.trim().length).toBeGreaterThan(0);
      expect(zhVal.trim().length).toBeGreaterThan(0);
      expect(extractPlaceholders(zhVal)).toEqual(extractPlaceholders(enVal));
    }
  });
});

// ============================================================================
// 2. Translation, Interpolation, Reactivity & Domain Helpers
// ============================================================================

describe("i18n translate, reactive t(), errors & relative time", () => {
  test("translate interpolates placeholders and leaves unmatched tokens intact", () => {
    expect(
      translate("en", "browser.toastLibrarySet", { name: "Anime" }),
    ).toBe('Library folder set to "Anime"');
    expect(
      translate("zh-CN", "browser.toastLibrarySet", { name: "动画" }),
    ).toBe("已将媒体库设为“动画”");
    expect(
      translate("zh-CN", "player.hudVolume", { percent: 75 }),
    ).toBe("音量 75%");
    expect(translate("en", "player.hudVolume", {})).toBe("Volume {percent}%");
  });

  test("reactive t() reflects localeStore switches immediately", async () => {
    const prev = localeStore.locale();
    try {
      await localeStore.setLocale("en");
      expect(t("settings.title")).toBe("Settings");
      await localeStore.setLocale("zh-CN");
      expect(t("settings.title")).toBe("设置");
    } finally {
      await localeStore.setLocale(prev);
    }
  });

  test("localizeAppError maps AppError codes and timeout/permission variants", () => {
    expect(localizeAppError(new NotFoundError(), "zh-CN")).toBe(
      zhCN["error.notFound"],
    );
    expect(localizeAppError(new SessionExpiredError(), "zh-CN")).toBe(
      zhCN["error.sessionExpired"],
    );
    expect(localizeAppError(new RateLimitError(), "en")).toBe(
      en["error.rateLimit"],
    );
    expect(
      localizeAppError(
        new NetworkError("The connection timed out. Check your network."),
        "zh-CN",
      ),
    ).toBe(zhCN["error.networkTimeout"]);
    expect(
      localizeAppError(
        new AuthError("You do not have permission to open this item."),
        "zh-CN",
      ),
    ).toBe(zhCN["error.authForbidden"]);
  });

  test("subtitle group/choice label helpers and formatRelativeTime localize cleanly", () => {
    expect(localizeSubtitleGroupLabel("Embedded tracks", "zh-CN")).toBe(
      "内嵌字幕",
    );
    expect(localizeSubtitleGroupLabel("External subtitles", "zh-CN")).toBe(
      "外挂字幕",
    );
    expect(
      localizeSubtitleChoiceLabel({ kind: "off", label: "Off" }, "zh-CN"),
    ).toBe("关闭");
    expect(
      localizeSubtitleChoiceLabel({ kind: "auto", label: "Auto" }, "zh-CN"),
    ).toBe("自动");
    expect(
      localizeSubtitleChoiceLabel(
        { kind: "embedded", label: "Japanese" },
        "zh-CN",
      ),
    ).toBe("Japanese");

    const now = Date.parse("2026-07-15T12:00:00.000Z");
    expect(formatRelativeTime("2026-07-15T11:59:30.000Z", now, "zh-CN")).toBe(
      "刚刚",
    );
    expect(formatRelativeTime("2026-07-15T11:48:00.000Z", now, "zh-CN")).toBe(
      "12 分钟前",
    );
    expect(formatRelativeTime("2026-07-15T09:00:00.000Z", now, "zh-CN")).toBe(
      "3 小时前",
    );
    expect(formatRelativeTime("2026-07-10T12:00:00.000Z", now, "zh-CN")).toBe(
      "5 天前",
    );
  });
});

// ============================================================================
// 3. LocaleStore Persistence, Toggle & Corrupt Storage Fallback
// ============================================================================

describe("LocaleStore", () => {
  test("loads persisted locale, saves changes, toggles, and handles corrupt storage", async () => {
    const mem = createMemoryStorage();
    const store = createLocaleStore(mem, "en");
    expect(store.locale()).toBe("en");
    expect(store.loaded()).toBe(false);

    expect(await store.load()).toBe("en");
    expect(store.loaded()).toBe(true);

    await store.setLocale("zh-CN");
    expect(store.locale()).toBe("zh-CN");
    expect(mem.snapshot()[LOCALE_STORAGE_KEY]).toBe("zh-CN");

    await store.toggleLocale();
    expect(store.locale()).toBe("en");
    expect(mem.snapshot()[LOCALE_STORAGE_KEY]).toBe("en");

    // Reload from persisted storage
    const reloaded = createLocaleStore(mem, "zh-CN");
    expect(await reloaded.load()).toBe("en");

    // Corrupt/unsupported persisted value falls back to defaultLocale
    const corruptMem = createMemoryStorage({
      [LOCALE_STORAGE_KEY]: "fr-FR",
    });
    const fallbackStore = createLocaleStore(corruptMem, "zh-CN");
    expect(await fallbackStore.load()).toBe("zh-CN");
    expect(fallbackStore.loaded()).toBe(true);
  });
});
