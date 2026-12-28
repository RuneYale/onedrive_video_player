/**
 * [INPUT]: depends on batch, signal from "nsh"; depends on LocaleCode, detectSystemLocale, isLocaleCode from ../i18n/locale; depends on KeyValueStorage and nshStorageAdapter from ../services/storageAdapter
 * [OUTPUT]: exports LOCALE_STORAGE_KEY, LocaleStore interface, createLocaleStore factory, and singleton localeStore
 * [POS]: stores/ reactive UI display language store (`odvp_locale`) with system locale default and serialized persistence
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { type Accessor, batch, signal } from "nsh";

import {
  type LocaleCode,
  detectSystemLocale,
  isLocaleCode,
} from "../i18n/locale.ts";
import {
  type KeyValueStorage,
  nshStorageAdapter,
} from "../services/storageAdapter.ts";

// ============================================================================
// Persistent UI Locale Store
// ============================================================================

export const LOCALE_STORAGE_KEY = "odvp_locale";

export interface LocaleStore {
  readonly locale: Accessor<LocaleCode>;
  readonly loaded: Accessor<boolean>;
  load(): Promise<LocaleCode>;
  setLocale(code: LocaleCode): Promise<void>;
  toggleLocale(): Promise<void>;
}

export function createLocaleStore(
  storage: KeyValueStorage = nshStorageAdapter,
  defaultLocale: LocaleCode = detectSystemLocale(),
): LocaleStore {
  const locale = signal<LocaleCode>(defaultLocale);
  const loaded = signal<boolean>(false);
  let mutationGen = 0;
  let writeQueue: Promise<void> = Promise.resolve();

  function persist(code: LocaleCode): Promise<void> {
    const op = writeQueue.then(async () => {
      try {
        await storage.setItem(LOCALE_STORAGE_KEY, code);
      } catch {
        // Persistence failure never blocks in-memory language switching.
      }
    });
    writeQueue = op;
    return op;
  }

  async function load(): Promise<LocaleCode> {
    const gen = mutationGen;
    try {
      const raw = await storage.getItem(LOCALE_STORAGE_KEY);
      if (gen !== mutationGen) return locale();
      if (raw && isLocaleCode(raw.trim())) {
        const next = raw.trim() as LocaleCode;
        batch(() => {
          locale.set(next);
          loaded.set(true);
        });
        return next;
      }
    } catch {
      // Corrupt or unreadable storage falls back cleanly to defaultLocale.
    }
    if (gen === mutationGen) {
      loaded.set(true);
    }
    return locale();
  }

  async function setLocale(code: LocaleCode): Promise<void> {
    if (!isLocaleCode(code)) return;
    if (locale() === code && loaded()) return;
    mutationGen++;
    batch(() => {
      locale.set(code);
      loaded.set(true);
    });
    await persist(code);
  }

  async function toggleLocale(): Promise<void> {
    const next: LocaleCode = locale() === "zh-CN" ? "en" : "zh-CN";
    await setLocale(next);
  }

  return {
    locale,
    loaded,
    load,
    setLocale,
    toggleLocale,
  };
}

export const localeStore: LocaleStore = createLocaleStore();
