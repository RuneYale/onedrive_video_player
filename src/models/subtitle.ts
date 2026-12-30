/**
 * [INPUT]: self-contained subtitle appearance style and track-choice domain models
 * [OUTPUT]: exports SubtitleStyle, DEFAULT_SUBTITLE_STYLE, SUBTITLE_COLOR_PRESETS, MpvTrack, SubtitleChoiceKind, SubtitleChoice, AudioChoice, SubtitleChoiceGroup, SubtitleChoiceGroups, and normalizeSubtitleStyle
 * [POS]: models/ subtitle styling defaults and player track choice contracts shared by SubtitleService and SubtitleStyleStore
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

// ============================================================================
// Subtitle Appearance Model & Presets
// ============================================================================

/** User-customizable subtitle appearance persisted under `odvp_subtitle_style`. */
export interface SubtitleStyle {
  fontSize: number;
  fontWeight: number;
  /** Text color in `#AARRGGBB` hex notation. */
  color: string;
  /** Background box color in `#AARRGGBB` hex notation. */
  backgroundColor: string;
  showBackground: boolean;
  outlineEnabled: boolean;
  /** Stroke outline color in `#AARRGGBB` hex notation. */
  outlineColor: string;
  outlineWidth: number;
  lineHeight: number;
  /** Vertical position percentage matching libmpv `sub-pos` (`0` = top, `100` = bottom). */
  verticalPosition: number;
}

/**
 * Default subtitle style modeled after fansub `Dial-CHS` styling:
 * crisp DemiBold white text with a soft dark outline (`&H1D000000`), no opaque box,
 * and a 5% bottom lift (`MarginV: 36` on `720p`).
 */
export const DEFAULT_SUBTITLE_STYLE: Readonly<SubtitleStyle> = {
  fontSize: 48,
  fontWeight: 600,
  color: "#FFFFFFFF",
  backgroundColor: "#B3000000",
  showBackground: false,
  outlineEnabled: true,
  outlineColor: "#E2000000",
  outlineWidth: 2.0,
  lineHeight: 1.35,
  verticalPosition: 95,
};

/** 12 preset swatch colors in `#AARRGGBB` notation for SubtitleStyleStudio. */
export const SUBTITLE_COLOR_PRESETS = [
  "#FFFFFFFF",
  "#FF000000",
  "#E2000000",
  "#FFFFEB3B",
  "#FFFFC107",
  "#FFFF5722",
  "#FFE91E63",
  "#FF2196F3",
  "#FF4CAF50",
  "#00000000",
  "#B3000000",
  "#80000000",
] as const;

const STANDARD_FONT_WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];

function snapFontWeight(value: number): number {
  let best = 600;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const w of STANDARD_FONT_WEIGHTS) {
    const dist = Math.abs(w - value);
    if (dist < bestDist) {
      bestDist = dist;
      best = w;
    }
  }
  return best;
}

function normalizeColor(raw: unknown, fallback: string): string {
  if (typeof raw === "string" && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(raw)) {
    return raw.toUpperCase();
  }
  // Support legacy ARGB32 integer serialization from older persisted payloads.
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0 && raw <= 0xffffffff) {
    return `#${(raw >>> 0).toString(16).padStart(8, "0").toUpperCase()}`;
  }
  return fallback;
}

function normalizeNumber(raw: unknown, fallback: number, min: number, max: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback;
  if (raw < min) return min;
  if (raw > max) return max;
  return raw;
}

/** Sanitizes a persisted JSON object into a complete, valid `SubtitleStyle`. */
export function normalizeSubtitleStyle(raw: unknown): SubtitleStyle {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_SUBTITLE_STYLE };
  }
  const map = raw as Record<string, unknown>;
  const rawWeight =
    typeof map["fontWeight"] === "number" && Number.isFinite(map["fontWeight"])
      ? snapFontWeight(map["fontWeight"])
      : DEFAULT_SUBTITLE_STYLE.fontWeight;

  return {
    fontSize: normalizeNumber(map["fontSize"], DEFAULT_SUBTITLE_STYLE.fontSize, 8, 120),
    fontWeight: rawWeight,
    color: normalizeColor(map["color"], DEFAULT_SUBTITLE_STYLE.color),
    backgroundColor: normalizeColor(
      map["backgroundColor"],
      DEFAULT_SUBTITLE_STYLE.backgroundColor,
    ),
    showBackground:
      typeof map["showBackground"] === "boolean"
        ? map["showBackground"]
        : DEFAULT_SUBTITLE_STYLE.showBackground,
    outlineEnabled:
      typeof map["outlineEnabled"] === "boolean"
        ? map["outlineEnabled"]
        : DEFAULT_SUBTITLE_STYLE.outlineEnabled,
    outlineColor: normalizeColor(
      map["outlineColor"],
      DEFAULT_SUBTITLE_STYLE.outlineColor,
    ),
    outlineWidth: normalizeNumber(
      map["outlineWidth"],
      DEFAULT_SUBTITLE_STYLE.outlineWidth,
      0,
      12,
    ),
    lineHeight: normalizeNumber(
      map["lineHeight"],
      DEFAULT_SUBTITLE_STYLE.lineHeight,
      0.8,
      3.0,
    ),
    verticalPosition: Math.round(
      normalizeNumber(
        map["verticalPosition"],
        DEFAULT_SUBTITLE_STYLE.verticalPosition,
        0,
        100,
      ),
    ),
  };
}

// ============================================================================
// libmpv Track & Player Choice Models
// ============================================================================

/** Embedded subtitle or audio track reported by libmpv. */
export interface MpvTrack {
  id: string;
  title?: string;
  language?: string;
  selected?: boolean;
}

export type SubtitleChoiceKind = "off" | "auto" | "embedded" | "external";

/** One selectable subtitle entry with a stable persistence ID. */
export interface SubtitleChoice {
  /** Stable choice ID: `"off"`, `"auto"`, `"embedded:<id>"`, or `"external:<driveItemId>"`. */
  id: string;
  label: string;
  kind: SubtitleChoiceKind;
  /** Underlying track ID or OneDrive driveItem ID (omitted for `off`/`auto`). */
  targetId?: string;
  /** Optional secondary detail (e.g., original filename when `label` is a language name). */
  detail?: string;
}

/** One selectable audio track entry with stable ID `"audio:<id>"`. */
export interface AudioChoice {
  id: string;
  label: string;
  kind: "audio";
  targetId: string;
  detail?: string;
}

/** Named group of subtitle choices for sectioned picker rendering. */
export interface SubtitleChoiceGroup {
  label: string;
  choices: SubtitleChoice[];
}

/** Grouped subtitle choices with both sectioned display list and typed buckets. */
export interface SubtitleChoiceGroups {
  /** Ordered non-empty sections (`State`, optional `Embedded tracks`, optional `External subtitles`). */
  groups: SubtitleChoiceGroup[];
  state: SubtitleChoice[];
  embedded: SubtitleChoice[];
  external: SubtitleChoice[];
}
