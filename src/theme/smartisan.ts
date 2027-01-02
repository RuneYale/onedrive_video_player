/**
 * [INPUT]: depends on colorScheme and computed from nsh; depends on shadcnThemeStore, uiAlpha from ./shadcn; depends on tonal from ./liquidGlass
 * [OUTPUT]: exports SmartisanPalette, LIGHT_PALETTE, DARK_PALETTE, palette reactive accessor, PLAYER_SURFACE, MEDIA_OVERLAY, and layout scales (SRadii, SSpace, SType, SSize, SHair)
 * [POS]: central visual token bridge in src/theme/, mapping legacy Smartisan palette tokens onto the FlClash 4-level tonal hierarchy in liquidGlass.ts
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { colorScheme, computed } from "nsh";
import { shadcnThemeStore, uiAlpha } from "./shadcn";
import { tonal } from "./liquidGlass";

// ============================================================================
// Smartisan OS Visual Scales & Constants
// ============================================================================

/** Near-black stage used behind video surfaces to prevent first-frame white flash. */
export const PLAYER_SURFACE = "#0B0B0F";

export const SRadii = {
  xs: 4,
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  pill: 999,
} as const;

/**
 * Smartisan framework 6dp spacing grid (6 / 12 / 18 / 24 / 30 / 36 / 48).
 * `xxs` (3) is the half step for icon-to-label gaps inside one control.
 */
export const SSpace = {
  xxs: 3,
  xs: 6,
  sm: 12,
  md: 18,
  lg: 24,
  xl: 30,
  xxl: 36,
  section: 48,
} as const;

/**
 * Desktop type scale. Integer px only; fractional sizes are forbidden.
 * Derived from the Kit scale (18 / 16 / 14 / 12) with one dense step (13) and one micro step (11) for desktop density.
 */
export const SType = {
  micro: 11,
  caption: 12,
  body: 13,
  label: 14,
  title: 16,
  display: 18,
} as const;

/** Fixed desktop component sizes shared across pages. */
export const SSize = {
  toolbar: 48,
  control: 30,
  navItem: 36,
  sidebarExpanded: 228,
  sidebarCollapsed: 68,
} as const;

export const SHair = {
  thin: 0.8,
  base: 1,
} as const;

/**
 * Overlay colors drawn on top of video thumbnails.
 * They sit on the near-black PLAYER_SURFACE in both color schemes, so they do not follow `palette()`.
 */
export const MEDIA_OVERLAY = {
  badge: "rgba(11, 11, 15, 0.78)",
  badgeBorder: "rgba(255, 255, 255, 0.16)",
  rail: "rgba(255, 255, 255, 0.22)",
  glyph: "rgba(255, 255, 255, 0.24)",
  text: "#FFFFFF",
} as const;

// ============================================================================
// Smartisan OS Palette Contract
// ============================================================================

export interface SmartisanPalette {
  readonly isDark: boolean;

  // Surfaces
  readonly page: string;
  readonly pageStripe: string;
  readonly sidebar: string;
  readonly card: string;
  readonly cardHover: string;
  readonly cardPressed: string;
  readonly cardHoverBorder: string;
  readonly appBar: string;
  readonly appBarBorder: string;
  readonly dialogHeader: string;
  readonly groove: string;
  readonly inputBg: string;
  readonly scrim: string;

  // Hairlines & Borders
  readonly border: string;
  readonly borderStrong: string;
  readonly borderButton: string;
  readonly divider: string;

  // Text Hierarchy
  readonly title: string;
  readonly titleOther: string;
  readonly body: string;
  readonly subtitle: string;
  readonly subtitleOther: string;
  readonly disabled: string;

  // Icons
  readonly icon: string;
  readonly iconDisabled: string;
  readonly chevron: string;

  // Brand Accent (Smartisan Blue)
  readonly accent: string;
  readonly accentBottom: string;
  readonly accentPressed: string;
  readonly accentBorder: string;
  readonly accentBorderPressed: string;
  readonly accentText: string;
  readonly accentTint: string;
  readonly accentTintStrong: string;

  // Secondary Button / Knob Surfaces
  readonly knobTop: string;
  readonly knobBottom: string;
  readonly knobHoverTop: string;
  readonly knobHoverBottom: string;
  readonly knobPressedTop: string;
  readonly knobPressedBottom: string;

  // Segmented Control
  readonly tabFrameTop: string;
  readonly tabFrameBottom: string;
  readonly tabFrameBorder: string;
  readonly tabSelectedBg: string;
  readonly tabSelectedBorder: string;
  readonly tabSelectedText: string;
  readonly tabSelectedShadow: string;
  readonly tabSeparator: string;
  readonly tabText: string;

  // Warm-Beige Smartisan Toast
  readonly toastTop: string;
  readonly toastBottom: string;
  readonly toastBorder: string;
  readonly toastText: string;

  // Semantic
  readonly red: string;
  readonly redTint: string;
  readonly green: string;
  readonly greenTint: string;
  readonly amber: string;
  readonly amberTint: string;

  // Shadows & Gradients (CSS strings for NSH ViewStyle)
  readonly cardShadow: string;
  readonly cardShadowHover: string;
  readonly buttonShadow: string;
  readonly dialogShadow: string;
  readonly primaryGradient: string;
  readonly primaryPressedGradient: string;
  readonly secondaryGradient: string;
  readonly toastGradient: string;
}

// ============================================================================
// Light & Dark Exact Palettes (Calibrated against Smartisan R2 & Flutter Kit)
// ============================================================================

export const LIGHT_PALETTE: SmartisanPalette = {
  isDark: false,

  page: "#F5F5F5",
  pageStripe: "#F0F0F0",
  sidebar: "#F7F7F7",
  card: "#FFFFFF",
  cardHover: "#FAFAFA",
  cardPressed: "#F3F4F6",
  cardHoverBorder: "#D2D2D2",
  appBar: "#FFFFFF",
  appBarBorder: "#DCDCDC",
  dialogHeader: "#F8F8F8",
  groove: "#ECECEC",
  inputBg: "#FFFFFF",
  scrim: "rgba(0, 0, 0, 0.36)",

  border: "#E2E2E2",
  borderStrong: "#C8C8C8",
  borderButton: "#CECECE",
  divider: "#F2F2F2",

  title: "#333333",
  titleOther: "#595959",
  body: "#4D4D4D",
  subtitle: "#6B6B6B",
  subtitleOther: "#767676",
  disabled: "#BABABA",

  icon: "#7E7E7E",
  iconDisabled: "#C7C7C7",
  chevron: "#B2B2B2",

  accent: "#5B87EB",
  accentBottom: "#4D7AE4",
  accentPressed: "#4772E6",
  accentBorder: "#3F68E2",
  accentBorderPressed: "#2F54D7",
  accentText: "#4A73D4",
  accentTint: "rgba(91, 135, 235, 0.10)",
  accentTintStrong: "rgba(91, 135, 235, 0.16)",

  knobTop: "#FFFFFF",
  knobBottom: "#F6F6F6",
  knobHoverTop: "#FFFFFF",
  knobHoverBottom: "#EFEFEF",
  knobPressedTop: "#EAEAEA",
  knobPressedBottom: "#F2F2F2",

  tabFrameTop: "#FFFFFF",
  tabFrameBottom: "#FAFAFA",
  tabFrameBorder: "#D0D0D0",
  tabSelectedBg: "#666666",
  tabSelectedBorder: "#595959",
  tabSelectedText: "#FFFFFF",
  tabSelectedShadow: "inset 0 2px 6px rgba(0, 0, 0, 0.14)",
  tabSeparator: "#EBEBEB",
  tabText: "#595959",

  toastTop: "#FCF6E6",
  toastBottom: "#FCF3DC",
  toastBorder: "#D2B89C",
  toastText: "#8C6946",

  red: "#CD3F3A",
  redTint: "rgba(205, 63, 58, 0.10)",
  green: "#2E9E5B",
  greenTint: "rgba(46, 158, 91, 0.14)",
  amber: "#B8741C",
  amberTint: "rgba(208, 138, 45, 0.14)",

  cardShadow: "0 10px 16px rgba(0, 0, 0, 0.04)",
  cardShadowHover: "0 10px 20px rgba(0, 0, 0, 0.08)",
  buttonShadow: "0 1px 2px rgba(0, 0, 0, 0.06)",
  dialogShadow: "0 16px 40px rgba(0, 0, 0, 0.18)",
  primaryGradient: "linear-gradient(180deg, #5B87EB 0%, #5883EB 100%)",
  primaryPressedGradient: "linear-gradient(180deg, #4772E6 0%, #4772E6 100%)",
  secondaryGradient: "linear-gradient(180deg, #FFFFFF 0%, #F5F5F5 100%)",
  toastGradient: "linear-gradient(180deg, #FCF6E6 0%, #FCF3DC 100%)",
};

export const DARK_PALETTE: SmartisanPalette = {
  isDark: true,

  page: "#161616",
  pageStripe: "#1A1A1A",
  sidebar: "#1B1B1B",
  card: "#222222",
  cardHover: "#272727",
  cardPressed: "#2D2D2D",
  cardHoverBorder: "#4A4A4A",
  appBar: "#1E1E1E",
  appBarBorder: "#2E2E2E",
  dialogHeader: "#262626",
  groove: "#141414",
  inputBg: "#1B1B1B",
  scrim: "rgba(0, 0, 0, 0.58)",

  border: "#333333",
  borderStrong: "#424242",
  borderButton: "#3A3A3A",
  divider: "#2C2C2C",

  title: "#E4E4E4",
  titleOther: "#C4C4C4",
  body: "#BDBDBD",
  subtitle: "#A0A0A0",
  subtitleOther: "#8A8A8A",
  disabled: "#5C5C5C",

  icon: "#9C9C9C",
  iconDisabled: "#555555",
  chevron: "#666666",

  accent: "#6A93F0",
  accentBottom: "#5983E6",
  accentPressed: "#4F78DE",
  accentBorder: "#3F68E2",
  accentBorderPressed: "#2F54D7",
  accentText: "#82A5F4",
  accentTint: "rgba(106, 147, 240, 0.14)",
  accentTintStrong: "rgba(106, 147, 240, 0.22)",

  knobTop: "#2E2E2E",
  knobBottom: "#262626",
  knobHoverTop: "#353535",
  knobHoverBottom: "#2C2C2C",
  knobPressedTop: "#232323",
  knobPressedBottom: "#282828",

  tabFrameTop: "#262626",
  tabFrameBottom: "#222222",
  tabFrameBorder: "#333333",
  tabSelectedBg: "#4A4A4A",
  tabSelectedBorder: "#555555",
  tabSelectedText: "#FFFFFF",
  tabSelectedShadow: "inset 0 4px 10px rgba(0, 0, 0, 0.24)",
  tabSeparator: "#2C2C2C",
  tabText: "#9A9A9A",

  toastTop: "#3A3326",
  toastBottom: "#342D20",
  toastBorder: "#5E5040",
  toastText: "#E0C7A8",

  red: "#E5645A",
  redTint: "rgba(229, 100, 90, 0.16)",
  green: "#45B973",
  greenTint: "rgba(69, 185, 115, 0.16)",
  amber: "#E3A44B",
  amberTint: "rgba(227, 164, 75, 0.16)",

  cardShadow: "0 2px 8px rgba(0, 0, 0, 0.24)",
  cardShadowHover: "0 6px 16px rgba(0, 0, 0, 0.36)",
  buttonShadow: "0 1px 2px rgba(0, 0, 0, 0.30)",
  dialogShadow: "0 18px 44px rgba(0, 0, 0, 0.48)",
  primaryGradient: "linear-gradient(180deg, #749BF2 0%, #5F88EA 100%)",
  primaryPressedGradient: "linear-gradient(180deg, #567FE2 0%, #4C75D9 100%)",
  secondaryGradient: "linear-gradient(180deg, #2E2E2E 0%, #262626 100%)",
  toastGradient: "linear-gradient(180deg, #3A3326 0%, #342D20 100%)",
};

/**
 * Reactive palette derived from the active `shadcn-nsh` theme (`WinUI 3` on Windows,
 * `Material 3` on Android, `Apple` on iOS/macOS, or user-selected preset).
 * Eliminates legacy Smartisan skeuomorphic gradients across both desktop and mobile.
 */
export const palette = computed<SmartisanPalette>(() => {
  const dark = colorScheme() === "dark";
  void shadcnThemeStore.preset();
  const base = dark ? DARK_PALETTE : LIGHT_PALETTE;
  const tn = tonal();
  return {
    ...base,
    isDark: dark,
    page: tn.page,
    pageStripe: tn.block,
    sidebar: tn.under,
    card: tn.card,
    cardHover: tn.block,
    cardPressed: tn.inset,
    cardHoverBorder: tn.hairline,
    appBar: tn.page,
    appBarBorder: tn.hairline,
    dialogHeader: tn.card,
    groove: tn.block,
    inputBg: tn.card,
    border: tn.hairline,
    borderStrong: tn.hairline,
    borderButton: tn.hairline,
    divider: tn.hairline,
    title: tn.onSurface,
    titleOther: tn.onSurface,
    body: tn.onSurface,
    subtitle: tn.onSurfaceVariant,
    subtitleOther: tn.muted,
    icon: tn.onSurfaceVariant,
    chevron: tn.muted,
    accent: tn.primary,
    accentBottom: tn.primary,
    accentPressed: tn.primary,
    accentBorder: tn.primary,
    accentBorderPressed: tn.primary,
    accentText: tn.primary,
    accentTint: tn.primaryContainer,
    accentTintStrong: uiAlpha(tn.primary, dark ? 0.28 : 0.2),
    knobTop: tn.block,
    knobBottom: tn.block,
    knobHoverTop: tn.inset,
    knobHoverBottom: tn.inset,
    knobPressedTop: tn.inset,
    knobPressedBottom: tn.inset,
    tabFrameTop: tn.block,
    tabFrameBottom: tn.block,
    tabFrameBorder: "transparent",
    tabSelectedBg: tn.primary,
    tabSelectedBorder: "transparent",
    tabSelectedText: tn.onPrimary,
    tabSelectedShadow: "none",
    tabSeparator: "transparent",
    tabText: tn.onSurfaceVariant,
    toastTop: tn.card,
    toastBottom: tn.card,
    toastBorder: tn.hairline,
    toastText: tn.onSurface,
    red: tn.danger,
    redTint: tn.dangerContainer,
    green: tn.success,
    greenTint: tn.successContainer,
    amber: tn.warning,
    amberTint: tn.warningContainer,
    cardShadow: dark ? "0 2px 10px rgba(0, 0, 0, 0.24)" : "0 2px 10px rgba(20, 28, 52, 0.05)",
    cardShadowHover: dark ? "0 8px 22px rgba(0, 0, 0, 0.36)" : "0 8px 22px rgba(20, 28, 52, 0.10)",
    buttonShadow: "none",
    primaryGradient: "none",
    primaryPressedGradient: "none",
    secondaryGradient: "none",
    toastGradient: "none",
  };
});
