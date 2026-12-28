# src/i18n/
> L2 | Parent: ../GEMINI.md

Member list
en.ts: Canonical English (`en`) UI string dictionary and `TranslationKey` union type covering all pages, modals, player chrome, time labels, and errors
index.ts: Unified localization entrypoint exporting `translate`, reactive `t()`, `localizeAppError`, subtitle label helpers, and `formatRelativeTimeLocalized`
locale.ts: Dependency-free `LocaleCode` (`"zh-CN" | "en"`), `SUPPORTED_LOCALES`, `isLocaleCode`, and `detectSystemLocale()` runtime detector
zhCN.ts: Simplified Chinese (`zh-CN`) dictionary statically checked for 100% key parity against `en.ts`

[PROTOCOL]: Update this header on change, then check GEMINI.md
