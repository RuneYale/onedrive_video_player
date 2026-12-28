/**
 * [INPUT]: depends on en, TranslationKey from ./en; depends on zhCN from ./zhCN; depends on LocaleCode, SUPPORTED_LOCALES, isLocaleCode, detectSystemLocale from ./locale; depends on AppError, AppErrorCode, toAppError from ../models/errors; depends on localeStore from ../stores/localeStore; depends on formatRelativeTime from ../utils/format
 * [OUTPUT]: exports LocaleCode, SUPPORTED_LOCALES, isLocaleCode, detectSystemLocale, en, zhCN, DICTIONARIES, TranslationKey, TranslationParams, translate, t, localizeAppError, localizeSubtitleGroupLabel, localizeSubtitleChoiceLabel, and formatRelativeTimeLocalized
 * [POS]: i18n/ unified localization entrypoint providing pure translation, reactive `t()`, and localized error/track/time helpers
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { type AppErrorCode, toAppError } from "../models/errors.ts";
import { localeStore } from "../stores/localeStore.ts";
import { formatRelativeTime } from "../utils/format.ts";
import { type TranslationKey, en } from "./en.ts";
import {
  type LocaleCode,
  SUPPORTED_LOCALES,
  detectSystemLocale,
  isLocaleCode,
} from "./locale.ts";
import { zhCN } from "./zhCN.ts";

export {
  type LocaleCode,
  SUPPORTED_LOCALES,
  detectSystemLocale,
  isLocaleCode,
  en,
  zhCN,
  type TranslationKey,
};

// ============================================================================
// Dictionaries & Interpolation Engine
// ============================================================================

export type TranslationParams = Record<string, string | number>;

export const DICTIONARIES: Readonly<Record<LocaleCode, Readonly<Record<TranslationKey, string>>>> = {
  en,
  "zh-CN": zhCN,
};

/**
 * Resolves `key` in `locale` (falling back to `en`) and interpolates
 * `{param}` placeholders when `params` is provided.
 */
export function translate(
  locale: LocaleCode,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const dict = DICTIONARIES[locale] ?? en;
  const template = dict[key] ?? en[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value !== undefined ? String(value) : match;
  });
}

/**
 * Reactive translation accessor backed by `localeStore.locale()`.
 * Calling `t(key, params)` inside JSX or `computed`/`effect` automatically
 * re-evaluates when the user switches languages.
 */
export function t(key: TranslationKey, params?: TranslationParams): string {
  return translate(localeStore.locale(), key, params);
}

// ============================================================================
// Localized Domain Helpers (Errors, Subtitle Track Labels, Relative Time)
// ============================================================================

const ERROR_CODE_KEY_MAP: Readonly<Record<AppErrorCode, TranslationKey>> = {
  network: "error.network",
  auth: "error.auth",
  session_expired: "error.sessionExpired",
  not_authenticated: "error.notAuthenticated",
  not_found: "error.notFound",
  rate_limit: "error.rateLimit",
  server: "error.server",
  playback: "error.playback",
  device_code_pending: "error.deviceCodePending",
  device_code_slow_down: "error.deviceCodeSlowDown",
  device_code_expired: "error.deviceCodeExpired",
  device_code_denied: "error.deviceCodeDenied",
  unknown: "error.unknown",
};

/**
 * Maps any thrown value or `AppError` into a localized user-facing message
 * without mutating `AppError.message`.
 */
export function localizeAppError(
  error: unknown,
  locale: LocaleCode = localeStore.locale(),
): string {
  const appErr = toAppError(error);
  if (appErr.code === "network" && appErr.message.toLowerCase().includes("timed out")) {
    return translate(locale, "error.networkTimeout");
  }
  if (appErr.code === "auth" && appErr.message.toLowerCase().includes("permission")) {
    return translate(locale, "error.authForbidden");
  }
  const key = ERROR_CODE_KEY_MAP[appErr.code] ?? "error.unknown";
  return translate(locale, key);
}

/** Localizes standard `buildSubtitleChoices` group headings (`State`, `Embedded tracks`, `External subtitles`). */
export function localizeSubtitleGroupLabel(
  label: string,
  locale: LocaleCode = localeStore.locale(),
): string {
  if (label === "State") return translate(locale, "player.subGroupState");
  if (label === "Embedded tracks") return translate(locale, "player.subGroupEmbedded");
  if (label === "External subtitles") return translate(locale, "player.subGroupExternal");
  return label;
}

/** Localizes `off` / `auto` subtitle choice labels while preserving track/file labels. */
export function localizeSubtitleChoiceLabel(
  choice: { kind: string; label: string },
  locale: LocaleCode = localeStore.locale(),
): string {
  if (choice.kind === "off") return translate(locale, "player.subOff");
  if (choice.kind === "auto") return translate(locale, "player.subAuto");
  return choice.label;
}

/** Reactive wrapper around `formatRelativeTime` bound to `localeStore.locale()`. */
export function formatRelativeTimeLocalized(
  iso: string | Date | null | undefined,
  nowMs: number = Date.now(),
): string {
  return formatRelativeTime(iso, nowMs, localeStore.locale());
}
