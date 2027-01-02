/**
 * [INPUT]: depends on colorScheme, computed from nsh; depends on ViewStyle from nsh; depends on shadcnThemeStore, uiAlpha, uiColors from ./shadcn
 * [OUTPUT]: exports TonalPalette, tonal, LiquidGlassVariant, liquidGlassStyle, SPRING_SNAPPY, SPRING_SOFT, SPRING_MORPH, and GRadii
 * [POS]: foundational FlClash 4-level HCT tonal palette and NSH native Liquid Glass style builder in src/theme/, consumed by LiquidGlass.tsx, smartisan.ts, and redesigned desktop/mobile pages
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { colorScheme, computed } from "nsh";
import type { ViewStyle } from "nsh";
import { shadcnThemeStore, uiAlpha, uiColors, type ThemePresetId } from "./shadcn";

// ============================================================================
// Physical Spring Curves (NSH native spring timing)
// ============================================================================

export const SPRING_SNAPPY = "spring(460, 32)" as const;
export const SPRING_SOFT = "spring(320, 26)" as const;
export const SPRING_MORPH = "spring(380, 24)" as const;

export const GRadii = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  xxl: 26,
  pill: 999,
} as const;

// ============================================================================
// FlClash 4-Level HCT Tonal Palette (Page -> Under -> Card -> Block -> Inset)
// ============================================================================

export interface TonalPalette {
  readonly isDark: boolean;

  // Surface elevation stack (borderless tonal hierarchy)
  readonly page: string;
  readonly under: string;
  readonly card: string;
  readonly block: string;
  readonly inset: string;

  // Foreground text
  readonly onSurface: string;
  readonly onSurfaceVariant: string;
  readonly muted: string;

  // Primary accent
  readonly primary: string;
  readonly onPrimary: string;
  readonly primaryContainer: string;
  readonly onPrimaryContainer: string;

  // Semantic accents
  readonly danger: string;
  readonly dangerContainer: string;
  readonly success: string;
  readonly successContainer: string;
  readonly warning: string;
  readonly warningContainer: string;

  // Subtle hairline (used sparingly only for dividers or focus rings)
  readonly hairline: string;

  // Liquid Glass tint & specular rim tokens
  readonly glassTint: string;
  readonly glassPillTint: string;
  readonly glassMenuTint: string;
  readonly glassLensTint: string;
  readonly glassPlayerTint: string;
  readonly glassRimTop: string;
  readonly glassRimBottom: string;
  readonly glassRimSide: string;
  readonly glassOuterLine: string;
  readonly glassShadow: string;
  readonly glassLensShadow: string;
}

interface PresetSurfaceOverride {
  readonly dark: Pick<
    TonalPalette,
    "page" | "under" | "card" | "block" | "inset" | "primary" | "onPrimary" | "primaryContainer" | "onPrimaryContainer"
  >;
  readonly light: Pick<
    TonalPalette,
    "page" | "under" | "card" | "block" | "inset" | "primary" | "onPrimary" | "primaryContainer" | "onPrimaryContainer"
  >;
}

const PRESET_TONES: Partial<Record<ThemePresetId, PresetSurfaceOverride>> = {
  blue: {
    dark: {
      page: "#121318",
      under: "#171920",
      card: "#21232B",
      block: "#2C2F39",
      inset: "#3A3E4B",
      primary: "#ADC6FF",
      onPrimary: "#0E2F60",
      primaryContainer: "#294678",
      onPrimaryContainer: "#D8E2FF",
    },
    light: {
      page: "#EEF0F6",
      under: "#E5E8F0",
      card: "#FBFCFF",
      block: "#EEF0F6",
      inset: "#DFE2EC",
      primary: "#3B5BA9",
      onPrimary: "#FFFFFF",
      primaryContainer: "#D8E2FF",
      onPrimaryContainer: "#142E6C",
    },
  },
  violet: {
    dark: {
      page: "#151217",
      under: "#1B171E",
      card: "#27222B",
      block: "#342E39",
      inset: "#433C49",
      primary: "#EBB5ED",
      onPrimary: "#49204E",
      primaryContainer: "#623766",
      onPrimaryContainer: "#FFD6FE",
    },
    light: {
      page: "#F4EDF5",
      under: "#ECE3EE",
      card: "#FFF9FF",
      block: "#F4EDF5",
      inset: "#E7DEEA",
      primary: "#7B4E7F",
      onPrimary: "#FFFFFF",
      primaryContainer: "#FFD6FE",
      onPrimaryContainer: "#310937",
    },
  },
  indigo: {
    dark: {
      page: "#12131A",
      under: "#181924",
      card: "#222431",
      block: "#2E3141",
      inset: "#3C4053",
      primary: "#B9C3FF",
      onPrimary: "#1B266B",
      primaryContainer: "#313E88",
      onPrimaryContainer: "#DDE1FF",
    },
    light: {
      page: "#EEF0F9",
      under: "#E5E7F2",
      card: "#FCFDFE",
      block: "#EEF0F9",
      inset: "#DFE2F0",
      primary: "#4353A8",
      onPrimary: "#FFFFFF",
      primaryContainer: "#DDE1FF",
      onPrimaryContainer: "#111C5D",
    },
  },
  emerald: {
    dark: {
      page: "#111512",
      under: "#161B17",
      card: "#212722",
      block: "#2C342E",
      inset: "#3A433C",
      primary: "#9DD49E",
      onPrimary: "#043913",
      primaryContainer: "#205027",
      onPrimaryContainer: "#B8F1B8",
    },
    light: {
      page: "#ECEFE9",
      under: "#E2E7DF",
      card: "#F9FCF6",
      block: "#ECEFE9",
      inset: "#DFE4DC",
      primary: "#37693C",
      onPrimary: "#FFFFFF",
      primaryContainer: "#B8F1B8",
      onPrimaryContainer: "#002107",
    },
  },
  teal: {
    dark: {
      page: "#101516",
      under: "#151C1D",
      card: "#1F2829",
      block: "#2A3537",
      inset: "#374447",
      primary: "#8DD5D3",
      onPrimary: "#003736",
      primaryContainer: "#004F4E",
      onPrimaryContainer: "#B2EFED",
    },
    light: {
      page: "#EAF2F1",
      under: "#E0EAE9",
      card: "#F8FCFC",
      block: "#EAF2F1",
      inset: "#DBE6E5",
      primary: "#1C6B6A",
      onPrimary: "#FFFFFF",
      primaryContainer: "#B2EFED",
      onPrimaryContainer: "#00201F",
    },
  },
  rose: {
    dark: {
      page: "#171214",
      under: "#1E171A",
      card: "#2A2225",
      block: "#372D31",
      inset: "#453A3F",
      primary: "#FFB1C2",
      onPrimary: "#5C1129",
      primaryContainer: "#792840",
      onPrimaryContainer: "#FFD9E0",
    },
    light: {
      page: "#F7ECEF",
      under: "#EFE1E5",
      card: "#FFF8FA",
      block: "#F7ECEF",
      inset: "#EBDFE3",
      primary: "#9C3F59",
      onPrimary: "#FFFFFF",
      primaryContainer: "#FFD9E0",
      onPrimaryContainer: "#3F0018",
    },
  },
  red: {
    dark: {
      page: "#171212",
      under: "#1E1717",
      card: "#2A2222",
      block: "#382E2E",
      inset: "#463A3A",
      primary: "#FFB3AD",
      onPrimary: "#571E1B",
      primaryContainer: "#73332F",
      onPrimaryContainer: "#FFDAD6",
    },
    light: {
      page: "#F7ECEB",
      under: "#EFE1DF",
      card: "#FFF8F7",
      block: "#F7ECEB",
      inset: "#EBE0DE",
      primary: "#904A45",
      onPrimary: "#FFFFFF",
      primaryContainer: "#FFDAD6",
      onPrimaryContainer: "#3B0908",
    },
  },
  orange: {
    dark: {
      page: "#171310",
      under: "#1F1915",
      card: "#2A231E",
      block: "#372F28",
      inset: "#453B33",
      primary: "#FFB784",
      onPrimary: "#502400",
      primaryContainer: "#70370B",
      onPrimaryContainer: "#FFDBC3",
    },
    light: {
      page: "#F7EFE9",
      under: "#EFE5DC",
      card: "#FFF9F5",
      block: "#F7EFE9",
      inset: "#EAE0D7",
      primary: "#934E1D",
      onPrimary: "#FFFFFF",
      primaryContainer: "#FFDBC3",
      onPrimaryContainer: "#321300",
    },
  },
  amber: {
    dark: {
      page: "#16140F",
      under: "#1E1B14",
      card: "#28241C",
      block: "#353026",
      inset: "#433C31",
      primary: "#EFC46E",
      onPrimary: "#422C00",
      primaryContainer: "#5F4200",
      onPrimaryContainer: "#FFE0A0",
    },
    light: {
      page: "#F5F0E5",
      under: "#ECE6D8",
      card: "#FFFBF2",
      block: "#F5F0E5",
      inset: "#E6E0D2",
      primary: "#7E5700",
      onPrimary: "#FFFFFF",
      primaryContainer: "#FFE0A0",
      onPrimaryContainer: "#281900",
    },
  },
};

export const tonal = computed<TonalPalette>(() => {
  const dark = colorScheme() === "dark";
  const preset = shadcnThemeStore.preset();
  const c = uiColors();
  const override = PRESET_TONES[preset] ?? PRESET_TONES.blue!;
  const surf = dark ? override.dark : override.light;

  return {
    isDark: dark,
    ...surf,
    onSurface: dark ? "#F4F6FC" : "#181B22",
    onSurfaceVariant: dark ? "#B8BCC9" : "#444752",
    muted: dark ? "#858A99" : "#6E7382",
    danger: dark ? "#FFB4AB" : "#BA1A1A",
    dangerContainer: dark ? "rgba(255, 84, 73, 0.18)" : "rgba(186, 26, 26, 0.10)",
    success: dark ? "#78DC77" : "#0F7A2C",
    successContainer: dark ? "rgba(62, 188, 86, 0.18)" : "rgba(15, 122, 44, 0.12)",
    warning: dark ? "#F3C36B" : "#9E6208",
    warningContainer: dark ? "rgba(243, 195, 107, 0.18)" : "rgba(158, 98, 8, 0.12)",
    hairline: dark ? "rgba(255, 255, 255, 0.08)" : "rgba(20, 28, 48, 0.08)",
    glassTint: dark ? "rgba(38, 42, 54, 0.56)" : "rgba(255, 255, 255, 0.58)",
    glassPillTint: dark ? "rgba(32, 36, 48, 0.52)" : "rgba(252, 253, 255, 0.62)",
    glassMenuTint: dark ? "rgba(28, 31, 42, 0.72)" : "rgba(250, 251, 255, 0.78)",
    glassLensTint: uiAlpha(surf.primary, dark ? 0.2 : 0.14),
    glassPlayerTint: "rgba(18, 20, 28, 0.62)",
    glassRimTop: dark ? "rgba(255, 255, 255, 0.32)" : "rgba(255, 255, 255, 0.92)",
    glassRimBottom: dark ? "rgba(255, 255, 255, 0.10)" : "rgba(255, 255, 255, 0.52)",
    glassRimSide: dark ? "rgba(255, 255, 255, 0.06)" : "rgba(255, 255, 255, 0.26)",
    glassOuterLine: dark ? "rgba(0, 0, 0, 0.42)" : "rgba(20, 28, 48, 0.09)",
    glassShadow: dark
      ? "0 12px 32px rgba(0, 0, 0, 0.44)"
      : "0 10px 28px rgba(20, 28, 52, 0.12)",
    glassLensShadow: dark
      ? "0 8px 20px rgba(0, 0, 0, 0.38)"
      : "0 6px 16px rgba(25, 38, 72, 0.12)",
    // Keep reference to c so any token update invalidates derived computeds
    ...(c.background ? {} : {}),
  };
});

// ============================================================================
// NSH Native Liquid Glass Style Builder
// Uses `glassEffect` + `glassTintColor` natively on iOS 26+ / macOS 26+ / Android 13+,
// with automatic NSH fallback to `backdropFilter` + continuous corners + specular rims
// on Windows desktop and earlier OS versions.
// ============================================================================

export type LiquidGlassVariant =
  | "pane"
  | "pill"
  | "menu"
  | "dock"
  | "lens"
  | "player"
  | "clear";

export interface LiquidGlassStyleOptions {
  variant?: LiquidGlassVariant;
  interactive?: boolean;
  tint?: string;
  radius?: number;
}

export function liquidGlassStyle(options: LiquidGlassStyleOptions = {}): ViewStyle {
  const t = tonal();
  const variant = options.variant ?? "pill";
  const interactive = options.interactive ?? false;
  const isClear = variant === "clear" || variant === "lens";

  const glassEffect: ViewStyle["glassEffect"] = isClear
    ? interactive
      ? "clear interactive"
      : "clear"
    : interactive
      ? "regular interactive"
      : "regular";

  const tint =
    options.tint ??
    (variant === "menu"
      ? t.glassMenuTint
      : variant === "player"
        ? t.glassPlayerTint
        : variant === "dock" || variant === "pill"
          ? t.glassPillTint
          : variant === "lens"
            ? t.glassLensTint
            : variant === "clear"
              ? "rgba(255, 255, 255, 0.14)"
              : t.glassTint);

  const blur =
    variant === "menu"
      ? "blur(28px) saturate(210%) brightness(1.06)"
      : variant === "dock" || variant === "pill"
        ? "blur(22px) saturate(200%) brightness(1.06)"
        : variant === "player"
          ? "blur(20px) saturate(180%) brightness(0.98)"
          : variant === "lens"
            ? "blur(10px) saturate(220%) brightness(1.14)"
            : variant === "clear"
              ? "blur(12px) saturate(180%) brightness(1.04)"
              : "blur(20px) saturate(195%) brightness(1.05)";

  const rimTop = variant === "player" ? "rgba(255, 255, 255, 0.24)" : t.glassRimTop;
  const rimBottom = variant === "player" ? "rgba(255, 255, 255, 0.08)" : t.glassRimBottom;
  const outer = variant === "player" ? "rgba(0, 0, 0, 0.45)" : t.glassOuterLine;
  const dropShadow =
    variant === "menu" || variant === "dock" || variant === "pill" || variant === "player"
      ? `, ${t.glassShadow}`
      : variant === "lens"
        ? `, ${t.glassLensShadow}`
        : "";

  return {
    backgroundColor: tint,
    borderCurve: "continuous",
    borderRadius: options.radius ?? (variant === "menu" ? GRadii.xl : GRadii.pill),
    glassEffect,
    glassTintColor: tint,
    backdropFilter: blur,
    boxShadow: `0 0 0 0.7px ${outer}, inset 0 1px 0.6px ${rimTop}, inset 0 -0.8px 0.6px ${rimBottom}${dropShadow}`,
  };
}
