/**
 * [INPUT]: depends on colorScheme, signal, token from nsh; depends on Themes from ely/shadcn; depends on nshStorageAdapter from ../services/storageAdapter
 * [OUTPUT]: exports ThemePresetId, ThemePresetMeta, THEME_PRESETS, shadcnThemeStore, initShadcnTheme, uiColors, uiAlpha, and uiRounded
 * [POS]: theme/ runtime theme controller powering ELY NSH Shadcn (ely-nsh-shadcn) components with persistent user theme switching and reactive NSH design tokens
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { colorScheme, setColorScheme, signal, token } from "nsh";
import { Themes } from "ely/shadcn";
import { nshStorageAdapter } from "../services/storageAdapter";

const THEME_STORAGE_KEY = "odvp_ely_theme_v1";
const APPEARANCE_STORAGE_KEY = "odvp_ely_appearance_v1";

export type AppearanceMode = "system" | "light" | "dark";

export type ThemePresetId =
  | "blue"
  | "indigo"
  | "violet"
  | "emerald"
  | "teal"
  | "rose"
  | "orange"
  | "amber"
  | "red";

export interface ThemePresetMeta {
  readonly id: ThemePresetId;
  readonly labelZh: string;
  readonly labelEn: string;
}

export const THEME_PRESETS: readonly ThemePresetMeta[] = [
  { id: "blue", labelZh: "经典蓝", labelEn: "Blue" },
  { id: "indigo", labelZh: "靛蓝", labelEn: "Indigo" },
  { id: "violet", labelZh: "紫罗兰", labelEn: "Violet" },
  { id: "emerald", labelZh: "翡翠绿", labelEn: "Emerald" },
  { id: "teal", labelZh: "青碧", labelEn: "Teal" },
  { id: "rose", labelZh: "玫瑰红", labelEn: "Rose" },
  { id: "orange", labelZh: "活力橙", labelEn: "Orange" },
  { id: "amber", labelZh: "琥珀黄", labelEn: "Amber" },
  { id: "red", labelZh: "绯红", labelEn: "Red" },
];

const VALID_THEME_IDS = new Set<string>(THEME_PRESETS.map((p) => p.id));

function isThemePresetId(value: string | null): value is ThemePresetId {
  return value !== null && VALID_THEME_IDS.has(value);
}

function isAppearanceMode(value: string | null): value is AppearanceMode {
  return value === "system" || value === "light" || value === "dark";
}

const DEFAULT_THEME_PRESET: ThemePresetId = "blue";
const activePreset = signal<ThemePresetId>(DEFAULT_THEME_PRESET);
const activeAppearance = signal<AppearanceMode>("system");
let initialized = false;

function applyAppearance(mode: AppearanceMode): void {
  try {
    setColorScheme(mode);
  } catch {
    // Ignore in headless test environments.
  }
}

async function applyElyTheme(id: ThemePresetId): Promise<void> {
  try {
    await Themes.set(id);
  } catch {
    // Ignore when running outside the native ELY host (e.g. unit tests).
  }
}

/** Applies the default ELY NSH Shadcn theme (nsh.json "theme" already provides frame-0 tokens). */
export function initShadcnTheme(): Promise<void> {
  if (initialized) return Promise.resolve();
  initialized = true;
  return applyElyTheme(activePreset());
}

export const shadcnThemeStore = {
  preset: activePreset,
  appearance: activeAppearance,

  async load(): Promise<void> {
    await initShadcnTheme();
    try {
      const [savedTheme, savedAppearance] = await Promise.all([
        nshStorageAdapter.getItem(THEME_STORAGE_KEY),
        nshStorageAdapter.getItem(APPEARANCE_STORAGE_KEY),
      ]);
      if (isAppearanceMode(savedAppearance)) {
        activeAppearance.set(savedAppearance);
        applyAppearance(savedAppearance);
      }
      if (isThemePresetId(savedTheme)) {
        activePreset.set(savedTheme);
        await applyElyTheme(savedTheme);
      }
    } catch {
      // Fall back silently to defaults.
    }
  },

  async setPreset(next: ThemePresetId): Promise<void> {
    activePreset.set(next);
    await applyElyTheme(next);
    try {
      await nshStorageAdapter.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors.
    }
  },

  async setAppearance(next: AppearanceMode): Promise<void> {
    activeAppearance.set(next);
    applyAppearance(next);
    try {
      await nshStorageAdapter.setItem(APPEARANCE_STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors.
    }
  },
};

export interface UiColorTokens {
  readonly background: string;
  readonly foreground: string;
  readonly card: string;
  readonly cardForeground: string;
  readonly popover: string;
  readonly popoverForeground: string;
  readonly primary: string;
  readonly primaryForeground: string;
  readonly secondary: string;
  readonly secondaryForeground: string;
  readonly muted: string;
  readonly mutedForeground: string;
  readonly accent: string;
  readonly accentForeground: string;
  readonly destructive: string;
  readonly destructiveForeground: string;
  readonly success: string;
  readonly warning: string;
  readonly info: string;
  readonly border: string;
  readonly input: string;
  readonly ring: string;
  readonly overlay: string;
}

function readColorToken(name: string, fallbackLight: string, fallbackDark: string): string {
  const dark = colorScheme() === "dark";
  try {
    const val = (token as (k: string) => unknown)(name);
    if (typeof val === "string" && val.length > 0) return val;
  } catch {
    // Fall back when running in headless test environments without a loaded theme.
  }
  return dark ? fallbackDark : fallbackLight;
}

export function uiColors(): UiColorTokens {
  // Subscribe to active preset so derived computeds re-evaluate after Themes.set().
  void activePreset();
  return {
    background: readColorToken("background", "#ffffff", "#0a0a0a"),
    foreground: readColorToken("foreground", "#0a0a0a", "#fafafa"),
    card: readColorToken("card", "#ffffff", "#171717"),
    cardForeground: readColorToken("card-foreground", "#0a0a0a", "#fafafa"),
    popover: readColorToken("popover", "#ffffff", "#171717"),
    popoverForeground: readColorToken("popover-foreground", "#0a0a0a", "#fafafa"),
    primary: readColorToken("primary", "#171717", "#e5e5e5"),
    primaryForeground: readColorToken("primary-foreground", "#fafafa", "#171717"),
    secondary: readColorToken("secondary", "#f5f5f5", "#262626"),
    secondaryForeground: readColorToken("secondary-foreground", "#171717", "#fafafa"),
    muted: readColorToken("muted", "#f5f5f5", "#262626"),
    mutedForeground: readColorToken("muted-foreground", "#707070", "#a1a1a1"),
    accent: readColorToken("accent", "#f5f5f5", "#262626"),
    accentForeground: readColorToken("accent-foreground", "#171717", "#fafafa"),
    destructive: readColorToken("destructive", "#e7000b", "#ff6467"),
    destructiveForeground: readColorToken("destructive-foreground", "#ffffff", "#ffffff"),
    success: readColorToken("success", "#15803d", "#4ade80"),
    warning: readColorToken("warning", "#b45309", "#fbbf24"),
    info: readColorToken("info", "#1d4ed8", "#60a5fa"),
    border: readColorToken("border", "#e5e5e5", "#ffffff1a"),
    input: readColorToken("input", "#e5e5e5", "#ffffff26"),
    ring: readColorToken("ring", "#2a2a2a", "#b0b0b0"),
    overlay: readColorToken("overlay", "#00000080", "#00000080"),
  };
}

export function uiAlpha(color: string, opacity: number): string {
  const clamped = Math.max(0, Math.min(1, opacity));
  const hex = color.trim();
  if (hex.startsWith("#")) {
    const raw = hex.slice(1);
    let r = 0;
    let g = 0;
    let b = 0;
    if (raw.length === 3 || raw.length === 4) {
      r = parseInt(raw[0] + raw[0], 16);
      g = parseInt(raw[1] + raw[1], 16);
      b = parseInt(raw[2] + raw[2], 16);
    } else if (raw.length === 6 || raw.length === 8) {
      r = parseInt(raw.slice(0, 2), 16);
      g = parseInt(raw.slice(2, 4), 16);
      b = parseInt(raw.slice(4, 6), 16);
    } else {
      return color;
    }
    const a = Math.round(clamped * 255)
      .toString(16)
      .padStart(2, "0");
    return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}${a}`;
  }
  return color;
}

export const uiRounded = {
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  full: 999,
} as const;
