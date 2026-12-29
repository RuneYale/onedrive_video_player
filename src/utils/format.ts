/**
 * [INPUT]: depends on LocaleCode from ../i18n/locale
 * [OUTPUT]: exports formatDuration, formatFileSize, and formatRelativeTime
 * [POS]: utils/ shared human-readable duration, byte-size, and locale-aware relative timestamp formatters
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import type { LocaleCode } from "../i18n/locale.ts";

// ============================================================================
// Duration, File Size & Relative Time Formatters
// ============================================================================

/**
 * Formats seconds into `H:MM:SS` when >= 1 hour, or `M:SS` otherwise.
 * Non-finite or negative values clamp to `0:00`.
 */
export function formatDuration(seconds: number): string {
  const safe =
    Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const ss = String(s).padStart(2, "0");
  if (h > 0) {
    const mm = String(m).padStart(2, "0");
    return `${h}:${mm}:${ss}`;
  }
  return `${m}:${ss}`;
}

const SIZE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const;

/**
 * Formats a byte count into `512 B`, `12.0 KB`, `840.0 MB`, `1.2 GB`, etc.
 * Returns `""` for nullish, negative, or non-finite inputs.
 */
export function formatFileSize(bytes?: number | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "";
  let size = bytes;
  let unitIndex = 0;
  while (size >= 1024 && unitIndex < SIZE_UNITS.length - 1) {
    size /= 1024;
    unitIndex++;
  }
  const formatted = unitIndex === 0 ? Math.round(size).toString() : size.toFixed(1);
  return `${formatted} ${SIZE_UNITS[unitIndex]}`;
}

/**
 * Formats an ISO-8601 timestamp (or `Date`) into `"just now"`, `"12m ago"`,
 * `"3h ago"`, `"5d ago"` (or Chinese equivalents when `locale === "zh-CN"`),
 * or `"M/D"` once 30 days or older.
 */
export function formatRelativeTime(
  iso: string | Date | null | undefined,
  nowMs: number = Date.now(),
  locale: LocaleCode = "en",
): string {
  if (iso == null) return "";
  const ts = iso instanceof Date ? iso.getTime() : Date.parse(iso);
  if (!Number.isFinite(ts)) return "";

  const isZh = locale === "zh-CN";
  const diffMs = Math.max(0, nowMs - ts);
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return isZh ? "刚刚" : "just now";
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 1) return isZh ? `${minutes} 分钟前` : `${minutes}m ago`;
  const days = Math.floor(diffMs / 86_400_000);
  if (days < 1) return isZh ? `${hours} 小时前` : `${hours}h ago`;
  if (days < 30) return isZh ? `${days} 天前` : `${days}d ago`;
  const dt = iso instanceof Date ? iso : new Date(ts);
  return `${dt.getMonth() + 1}/${dt.getDate()}`;
}
