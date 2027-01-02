/**
 * [INPUT]: depends on platform, safeArea, horizontalSizeClass from nsh; depends on focusedWindow from nsh/desktop
 * [OUTPUT]: exports isDesktopPlatform, isMobilePlatform, isAndroidPlatform, isCompactLayout, safeTopInset, safeBottomInset, and isDesktopPlayerWindowFocused
 * [POS]: utils/ cross-platform environment detection and safe-area helper isolating nsh/desktop guards from UI pages
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { horizontalSizeClass, platform, safeArea } from "nsh";
import { focusedWindow } from "nsh/desktop";

/** True when running on a desktop host (Windows / macOS / Linux / desktop web). */
export function isDesktopPlatform(): boolean {
  return platform.desktop;
}

/** True when running on a mobile host (Android / iOS / mobile web). */
export function isMobilePlatform(): boolean {
  return !platform.desktop;
}

/** True when running on Android. */
export function isAndroidPlatform(): boolean {
  return platform.os === "android";
}

/** Reactive compact-layout predicate (phones and narrow windows < 600pt). */
export function isCompactLayout(): boolean {
  return isMobilePlatform() || horizontalSizeClass() === "compact";
}

/** Reactive top safe-area inset (status bar / camera cutout on mobile, 0 on desktop). */
export function safeTopInset(): number {
  return isMobilePlatform() ? safeArea().top : 0;
}

/** Reactive bottom safe-area inset (gesture navigation bar / home indicator on mobile, 0 on desktop). */
export function safeBottomInset(): number {
  return isMobilePlatform() ? safeArea().bottom : 0;
}

/** True only on desktop when a standalone player window currently holds focus. */
export function isDesktopPlayerWindowFocused(): boolean {
  if (!isDesktopPlatform()) return false;
  try {
    return (focusedWindow()?.id ?? "").startsWith("player");
  } catch {
    return false;
  }
}
