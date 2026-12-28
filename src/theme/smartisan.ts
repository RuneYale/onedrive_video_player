/**
 * [INPUT]: depends on colorScheme and computed from nsh
 * [OUTPUT]: exports SmartisanPalette, LIGHT_PALETTE, DARK_PALETTE, palette reactive accessor, PLAYER_SURFACE, and layout scales (SRadii, SSpace, SHair)
 * [POS]: central Smartisan OS visual token source in src/theme/, read reactively by all UI components and pages
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { colorScheme, computed } from "nsh";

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

export const SSpace = {
  xxs: 4,
  xs: 6,
  sm: 10,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  section: 28,
} as const;

export const SHair = {
  thin: 0.8,
  base: 1,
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
  readonly amber: string;

  // Shadows & Gradients (CSS strings for NSH ViewStyle)
  readonly cardShadow: string;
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
  appBar: "#FFFFFF",
  appBarBorder: "#DCDCDC",
  dialogHeader: "#F8F8F8",
  groove: "#ECECEC",
  inputBg: "#FFFFFF",
  scrim: "rgba(0, 0, 0, 0.36)",

  border: "#E2E2E2",
  borderStrong: "#D2D2D2",
  borderButton: "#DCDCDC",
  divider: "#EFEFEF",

  title: "#333333",
  titleOther: "#636363",
  body: "#555555",
  subtitle: "#7F7F7F",
  subtitleOther: "#9D9D9D",
  disabled: "#BABABA",

  icon: "#7E7E7E",
  iconDisabled: "#C7C7C7",
  chevron: "#B2B2B2",

  accent: "#5B87EB",
  accentBottom: "#4D7AE4",
  accentPressed: "#4772E6",
  accentBorder: "#3F68E2",
  accentText: "#4A73D4",
  accentTint: "rgba(91, 135, 235, 0.10)",
  accentTintStrong: "rgba(91, 135, 235, 0.16)",

  knobTop: "#FFFFFF",
  knobBottom: "#F6F6F6",
  knobHoverTop: "#FFFFFF",
  knobHoverBottom: "#EFEFEF",
  knobPressedTop: "#EAEAEA",
  knobPressedBottom: "#F2F2F2",

  tabFrameTop: "#F2F2F2",
  tabFrameBottom: "#EAEAEA",
  tabFrameBorder: "#D8D8D8",
  tabSelectedBg: "#FFFFFF",
  tabSelectedBorder: "#D2D2D2",
  tabText: "#6E6E6E",

  toastTop: "#FCF6E6",
  toastBottom: "#FCF3DC",
  toastBorder: "#D2B89C",
  toastText: "#8C6946",

  red: "#CD3F3A",
  redTint: "rgba(205, 63, 58, 0.10)",
  green: "#2E9E5B",
  amber: "#D08A2D",

  cardShadow: "0 2px 6px rgba(0, 0, 0, 0.05)",
  buttonShadow: "0 1px 2px rgba(0, 0, 0, 0.08)",
  dialogShadow: "0 16px 40px rgba(0, 0, 0, 0.18)",
  primaryGradient: "linear-gradient(180deg, #6590EE 0%, #527EE8 100%)",
  primaryPressedGradient: "linear-gradient(180deg, #4B76E3 0%, #446EDB 100%)",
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
  subtitle: "#9A9A9A",
  subtitleOther: "#7E7E7E",
  disabled: "#5C5C5C",

  icon: "#9C9C9C",
  iconDisabled: "#555555",
  chevron: "#666666",

  accent: "#6A93F0",
  accentBottom: "#5983E6",
  accentPressed: "#4F78DE",
  accentBorder: "#3F68E2",
  accentText: "#82A5F4",
  accentTint: "rgba(106, 147, 240, 0.14)",
  accentTintStrong: "rgba(106, 147, 240, 0.22)",

  knobTop: "#2E2E2E",
  knobBottom: "#262626",
  knobHoverTop: "#353535",
  knobHoverBottom: "#2C2C2C",
  knobPressedTop: "#232323",
  knobPressedBottom: "#282828",

  tabFrameTop: "#1A1A1A",
  tabFrameBottom: "#171717",
  tabFrameBorder: "#323232",
  tabSelectedBg: "#2E2E2E",
  tabSelectedBorder: "#404040",
  tabText: "#9A9A9A",

  toastTop: "#3A3326",
  toastBottom: "#342D20",
  toastBorder: "#5E5040",
  toastText: "#E0C7A8",

  red: "#E5645A",
  redTint: "rgba(229, 100, 90, 0.16)",
  green: "#45B973",
  amber: "#E3A44B",

  cardShadow: "0 2px 8px rgba(0, 0, 0, 0.24)",
  buttonShadow: "0 1px 2px rgba(0, 0, 0, 0.30)",
  dialogShadow: "0 18px 44px rgba(0, 0, 0, 0.48)",
  primaryGradient: "linear-gradient(180deg, #749BF2 0%, #5F88EA 100%)",
  primaryPressedGradient: "linear-gradient(180deg, #567FE2 0%, #4C75D9 100%)",
  secondaryGradient: "linear-gradient(180deg, #2E2E2E 0%, #262626 100%)",
  toastGradient: "linear-gradient(180deg, #3A3326 0%, #342D20 100%)",
};

/**
 * Reactive palette following NSH `colorScheme()`.
 * Always read `palette().xxx` inside reactive JSX expressions, `computed`, or `effect`.
 */
export const palette = computed<SmartisanPalette>(() =>
  colorScheme() === "dark" ? DARK_PALETTE : LIGHT_PALETTE,
);
