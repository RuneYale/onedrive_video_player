/**
 * [INPUT]: self-contained locale code taxonomy and runtime system locale detector
 * [OUTPUT]: exports LocaleCode, SUPPORTED_LOCALES, isLocaleCode, and detectSystemLocale
 * [POS]: i18n/ dependency-free locale primitive shared by localeStore and i18n/index without circular imports
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

// ============================================================================
// Supported Locales & System Detection
// ============================================================================

export type LocaleCode = "zh-CN" | "en";

export const SUPPORTED_LOCALES: readonly LocaleCode[] = ["zh-CN", "en"] as const;

export function isLocaleCode(value: unknown): value is LocaleCode {
  return value === "zh-CN" || value === "en";
}

/**
 * Detects the host OS / JS runtime locale via `Intl.DateTimeFormat`, mapping
 * any `zh*` tag to `"zh-CN"` and falling back to `"en"` otherwise.
 */
export function detectSystemLocale(): LocaleCode {
  try {
    const raw = Intl.DateTimeFormat().resolvedOptions().locale;
    if (typeof raw === "string" && raw.toLowerCase().startsWith("zh")) {
      return "zh-CN";
    }
  } catch {
    // Intl unavailable or threw: fall back safely to English.
  }
  return "en";
}
