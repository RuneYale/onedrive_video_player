/**
 * [INPUT]: depends on DriveItem, getBaseName, isFontItem, isSubtitleItem, isVideoItem from ../models/drive; depends on MpvTrack, SubtitleChoice, AudioChoice, SubtitleChoiceGroups from ../models/subtitle
 * [OUTPUT]: exports matchExternalSubtitles, collectFontItems, findFontsSubfolder, computeSubtitleMatchCounts, resolveSubtitleLanguageTag, resolveSubtitleLanguage, resolveLanguageCodeName, pickSubtitleForAutoLoad, buildSubtitleChoices, buildAudioChoices, and choice ID helpers
 * [POS]: services/ pure external-subtitle matching, companion font discovery, 37-language code resolution, auto-load ranking, and player track choice builder
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import {
  type DriveItem,
  getBaseName,
  isFontItem,
  isSubtitleItem,
  isVideoItem,
} from "../models/drive.ts";
import type {
  AudioChoice,
  MpvTrack,
  SubtitleChoice,
  SubtitleChoiceGroup,
  SubtitleChoiceGroups,
} from "../models/subtitle.ts";

// ============================================================================
// ISO 639-1 / 639-2 + Regional Subtitle Language Table (37 Languages)
// ============================================================================

const LANGUAGE_LABELS: Readonly<Record<string, string>> = {
  en: "English",
  eng: "English",
  zh: "Chinese",
  zho: "Chinese",
  chi: "Chinese",
  "zh-hans": "Chinese (Simplified)",
  "zh-cn": "Chinese (Simplified)",
  chs: "Chinese (Simplified)",
  "zh-hant": "Chinese (Traditional)",
  "zh-tw": "Chinese (Traditional)",
  cht: "Chinese (Traditional)",
  ja: "Japanese",
  jpn: "Japanese",
  ko: "Korean",
  kor: "Korean",
  fr: "French",
  fra: "French",
  fre: "French",
  de: "German",
  deu: "German",
  ger: "German",
  es: "Spanish",
  spa: "Spanish",
  ru: "Russian",
  rus: "Russian",
  pt: "Portuguese",
  por: "Portuguese",
  "pt-br": "Portuguese (Brazil)",
  it: "Italian",
  ita: "Italian",
  ar: "Arabic",
  ara: "Arabic",
  hi: "Hindi",
  hin: "Hindi",
  th: "Thai",
  tha: "Thai",
  vi: "Vietnamese",
  vie: "Vietnamese",
  pl: "Polish",
  pol: "Polish",
  nl: "Dutch",
  nld: "Dutch",
  dut: "Dutch",
  sv: "Swedish",
  swe: "Swedish",
  tr: "Turkish",
  tur: "Turkish",
  id: "Indonesian",
  ind: "Indonesian",
  uk: "Ukrainian",
  ukr: "Ukrainian",
  cs: "Czech",
  ces: "Czech",
  cze: "Czech",
  da: "Danish",
  dan: "Danish",
  fi: "Finnish",
  fin: "Finnish",
  hu: "Hungarian",
  hun: "Hungarian",
  no: "Norwegian",
  nor: "Norwegian",
  ro: "Romanian",
  ron: "Romanian",
  rum: "Romanian",
  el: "Greek",
  ell: "Greek",
  gre: "Greek",
  he: "Hebrew",
  heb: "Hebrew",
  bn: "Bengali",
  ben: "Bengali",
  fa: "Persian",
  fas: "Persian",
  per: "Persian",
  ms: "Malay",
  msa: "Malay",
  may: "Malay",
  ta: "Tamil",
  tam: "Tamil",
  te: "Telugu",
  tel: "Telugu",
};

const SIMPLIFIED_TAGS: ReadonlySet<string> = new Set([
  "zh",
  "zho",
  "chi",
  "zh-hans",
  "zh-cn",
  "chs",
]);

const TRADITIONAL_TAGS: ReadonlySet<string> = new Set([
  "zh-hant",
  "zh-tw",
  "cht",
]);

// ============================================================================
// External Subtitle Matching & Prefix Counting
// ============================================================================

function compareNameLower(a: string, b: string): number {
  const al = a.toLowerCase();
  const bl = b.toLowerCase();
  if (al < bl) return -1;
  if (al > bl) return 1;
  return 0;
}

/**
 * Returns external subtitle `DriveItem`s in `siblings` matching `video`
 * (exact base name or `<videoBase>.<tag>`), sorted case-insensitively.
 */
export function matchExternalSubtitles(
  video: DriveItem,
  siblings: readonly DriveItem[],
): DriveItem[] {
  if (video.isFolder) return [];
  const videoBase = getBaseName(video.name);
  const prefix = `${videoBase}.`;
  const matched = siblings.filter((item) => {
    if (!isSubtitleItem(item)) return false;
    const subBase = getBaseName(item.name);
    return subBase === videoBase || subBase.startsWith(prefix);
  });
  matched.sort((a, b) => compareNameLower(a.name, b.name));
  return matched;
}

/**
 * Returns companion font `DriveItem`s (`.ttf`/`.otf`/`.ttc`/`.woff`/`.woff2`) in `items`,
 * sorted case-insensitively by filename.
 */
export function collectFontItems(items: readonly DriveItem[]): DriveItem[] {
  const fonts = items.filter((item) => isFontItem(item));
  fonts.sort((a, b) => compareNameLower(a.name, b.name));
  return fonts;
}

/**
 * Returns a sibling `"Fonts"` or `"Font"` subfolder (case-insensitive) in `items`,
 * or `null` if none exists.
 */
export function findFontsSubfolder(items: readonly DriveItem[]): DriveItem | null {
  for (const item of items) {
    if (!item.isFolder) continue;
    const lower = item.name.trim().toLowerCase();
    if (lower === "fonts" || lower === "font") {
      return item;
    }
  }
  return null;
}

/**
 * Computes matching external subtitle counts for every video in `items`
 * in a single O(total name length) pass using a dot-prefix frequency map.
 */
export function computeSubtitleMatchCounts(
  items: readonly DriveItem[],
): Record<string, number> {
  const byBaseName = new Map<string, number>();

  for (const item of items) {
    if (!isSubtitleItem(item)) continue;
    const base = getBaseName(item.name);
    byBaseName.set(base, (byBaseName.get(base) ?? 0) + 1);
    for (let i = 0; i < base.length; i++) {
      if (base.charCodeAt(i) === 46 /* '.' */) {
        const prefix = base.slice(0, i);
        byBaseName.set(prefix, (byBaseName.get(prefix) ?? 0) + 1);
      }
    }
  }

  const counts: Record<string, number> = {};
  for (const item of items) {
    if (isVideoItem(item)) {
      counts[item.id] = byBaseName.get(getBaseName(item.name)) ?? 0;
    }
  }
  return counts;
}

// ============================================================================
// Language Tag Resolution & Auto-Load Ranking
// ============================================================================

function getTagSegments(videoBaseName: string, subtitleName: string): string[] | null {
  const vBase = videoBaseName.toLowerCase();
  const sBase = getBaseName(subtitleName);
  if (sBase === vBase) return null;
  const prefix = `${vBase}.`;
  if (!sBase.startsWith(prefix)) return null;
  return sBase.slice(prefix.length).split(".");
}

function normalizeLangSegment(seg: string): string {
  return seg.toLowerCase().replace(/_/g, "-");
}

function matchLanguageTag(seg: string): string | null {
  const key = normalizeLangSegment(seg);
  if (key in LANGUAGE_LABELS) return key;
  const dash = key.indexOf("-");
  if (dash > 0) {
    const primary = key.slice(0, dash);
    if (primary in LANGUAGE_LABELS) return primary;
  }
  return null;
}

/**
 * Extracts the normalized language tag of `subtitleName` relative to
 * `videoBaseName` (e.g. `"zh-hans"` for `"Movie.zh-Hans.ass"` or
 * `"Movie.zh_Hans.ass"`), or `null` when no recognized tag is present.
 *
 * When `"hi"` appears alongside another recognized language tag (e.g.
 * `"Movie.hi.en.srt"`), the other language wins so `"hi"` is treated as the
 * hearing-impaired (SDH) qualifier rather than Hindi.
 */
export function resolveSubtitleLanguageTag(
  videoBaseName: string,
  subtitleName: string,
): string | null {
  const segments = getTagSegments(videoBaseName, subtitleName);
  if (!segments) return null;

  let sawHi = false;
  for (const seg of segments) {
    const matched = matchLanguageTag(seg);
    if (!matched) continue;
    if (matched === "hi") {
      sawHi = true;
      continue;
    }
    return matched;
  }
  return sawHi ? "hi" : null;
}

/**
 * Resolves a human-readable language label (including `(forced)` / `(SDH)`
 * qualifiers when in a separate dot segment) from `subtitleName` relative to
 * `videoBaseName`, or `null` when untagged/unrecognized.
 */
export function resolveSubtitleLanguage(
  videoBaseName: string,
  subtitleName: string,
): string | null {
  const tag = resolveSubtitleLanguageTag(videoBaseName, subtitleName);
  if (!tag) return null;
  const label = LANGUAGE_LABELS[tag];
  if (!label) return null;

  const segments = getTagSegments(videoBaseName, subtitleName);
  if (!segments) return label;

  for (const seg of segments) {
    const key = seg.toLowerCase();
    if (key === "forced") return `${label} (forced)`;
    if (key === "sdh") return `${label} (SDH)`;
  }
  if (label.toLowerCase() !== "hindi") {
    for (const seg of segments) {
      if (seg.toLowerCase() === "hi") return `${label} (SDH)`;
    }
  }
  return label;
}

/** Maps a raw ISO 639-1 / 639-2 / regional code (e.g. `"eng"`, `"zh-Hans"`, `"zh_CN"`) to a display name. */
export function resolveLanguageCodeName(
  code: string | null | undefined,
): string | null {
  if (!code) return null;
  const matched = matchLanguageTag(code);
  return matched ? LANGUAGE_LABELS[matched] : null;
}

/**
 * Picks the best matching external subtitle to auto-load for `video`, or `null`
 * if none match.
 *
 * Priority tiers:
 * - Tier 0: Simplified Chinese (`zh`, `zho`, `chi`, `zh-hans`, `zh-cn`, `chs`)
 * - Tier 1: Traditional Chinese (`zh-hant`, `zh-tw`, `cht`)
 * - Tier 2: Untagged exact/tagless match (`tag === null`)
 * - Tier 3: Any other recognized language
 *
 * Within a tier: non-forced beats forced (`forcedPenalty`), then non-SDH beats
 * SDH (`sdhPenalty`), then case-insensitive alphabetical filename order.
 */
export function pickSubtitleForAutoLoad(
  video: DriveItem,
  externalSubs: readonly DriveItem[],
): DriveItem | null {
  const candidates = matchExternalSubtitles(video, externalSubs);
  if (candidates.length === 0) return null;

  const videoBase = getBaseName(video.name);

  let best: DriveItem | null = null;
  let bestTier = 4;
  let bestForced = 1;
  let bestSdh = 1;

  for (const sub of candidates) {
    const tag = resolveSubtitleLanguageTag(videoBase, sub.name);
    let tier: number;
    if (tag !== null && SIMPLIFIED_TAGS.has(tag)) {
      tier = 0;
    } else if (tag !== null && TRADITIONAL_TAGS.has(tag)) {
      tier = 1;
    } else if (tag === null) {
      tier = 2;
    } else {
      tier = 3;
    }

    const segments = getTagSegments(videoBase, sub.name);
    let forcedPenalty = 0;
    let sdhPenalty = 0;
    if (segments) {
      const isHindi = tag === "hi" || tag === "hin";
      for (const seg of segments) {
        const key = seg.toLowerCase();
        if (key === "forced") forcedPenalty = 1;
        if (key === "sdh" || (!isHindi && key === "hi")) sdhPenalty = 1;
      }
    }

    const isBetter =
      best === null ||
      tier < bestTier ||
      (tier === bestTier &&
        (forcedPenalty < bestForced ||
          (forcedPenalty === bestForced &&
            (sdhPenalty < bestSdh ||
              (sdhPenalty === bestSdh &&
                compareNameLower(sub.name, best.name) < 0)))));

    if (isBetter) {
      best = sub;
      bestTier = tier;
      bestForced = forcedPenalty;
      bestSdh = sdhPenalty;
    }
  }

  return best;
}

// ============================================================================
// Stable Player Choice Builders (Subtitle & Audio)
// ============================================================================

export const SUBTITLE_OFF_ID = "off";
export const SUBTITLE_AUTO_ID = "auto";

const EMBEDDED_PREFIX = "embedded:";
const EXTERNAL_PREFIX = "external:";
const AUDIO_PREFIX = "audio:";

export function embeddedChoiceId(trackId: string): string {
  return `${EMBEDDED_PREFIX}${trackId}`;
}

export function externalChoiceId(driveItemId: string): string {
  return `${EXTERNAL_PREFIX}${driveItemId}`;
}

export function audioChoiceId(trackId: string): string {
  return `${AUDIO_PREFIX}${trackId}`;
}

export function isSubtitleChoiceId(id: string): boolean {
  return (
    id === SUBTITLE_OFF_ID ||
    id === SUBTITLE_AUTO_ID ||
    id.startsWith(EMBEDDED_PREFIX) ||
    id.startsWith(EXTERNAL_PREFIX)
  );
}

function isMpvPlaceholderTrack(id: string): boolean {
  return id === "auto" || id === "no";
}

function formatTrackLabel(track: MpvTrack): { label: string; detail?: string } {
  const langName = resolveLanguageCodeName(track.language);
  const title = track.title?.trim();
  const rawLang = track.language?.trim();

  if (title && title.length > 0) {
    return {
      label: title,
      ...(langName && langName.toLowerCase() !== title.toLowerCase()
        ? { detail: langName }
        : {}),
    };
  }
  if (langName) {
    return { label: langName };
  }
  if (rawLang && rawLang.length > 0) {
    return { label: rawLang };
  }
  return { label: `Track ${track.id}` };
}

/**
 * Builds grouped subtitle choices with stable IDs:
 * `off`, `auto`, `embedded:<id>`, and `external:<driveItemId>`.
 * Skips libmpv placeholder tracks (`auto`/`no`) and omits empty sections.
 */
export function buildSubtitleChoices(
  embeddedTracks: readonly MpvTrack[],
  externalSubs: readonly DriveItem[],
  video?: DriveItem,
): SubtitleChoiceGroups {
  const state: SubtitleChoice[] = [
    { id: SUBTITLE_OFF_ID, label: "Off", kind: "off" },
    { id: SUBTITLE_AUTO_ID, label: "Auto", kind: "auto" },
  ];

  const embedded: SubtitleChoice[] = [];
  for (const track of embeddedTracks) {
    if (isMpvPlaceholderTrack(track.id)) continue;
    const formatted = formatTrackLabel(track);
    embedded.push({
      id: embeddedChoiceId(track.id),
      label: formatted.label,
      kind: "embedded",
      targetId: track.id,
      ...(formatted.detail ? { detail: formatted.detail } : {}),
    });
  }

  const videoBase = video ? getBaseName(video.name) : null;
  const external: SubtitleChoice[] = externalSubs.map((item) => {
    const lang = videoBase
      ? resolveSubtitleLanguage(videoBase, item.name)
      : null;
    return {
      id: externalChoiceId(item.id),
      label: lang ?? item.name,
      kind: "external",
      targetId: item.id,
      ...(lang ? { detail: item.name } : {}),
    };
  });

  const groups: SubtitleChoiceGroup[] = [{ label: "State", choices: state }];
  if (embedded.length > 0) {
    groups.push({ label: "Embedded tracks", choices: embedded });
  }
  if (external.length > 0) {
    groups.push({ label: "External subtitles", choices: external });
  }

  return { groups, state, embedded, external };
}

/**
 * Builds audio track choices with stable IDs (`audio:<id>`), skipping libmpv
 * placeholder tracks (`auto`/`no`).
 */
export function buildAudioChoices(
  audioTracks: readonly MpvTrack[],
): AudioChoice[] {
  const choices: AudioChoice[] = [];
  for (const track of audioTracks) {
    if (isMpvPlaceholderTrack(track.id)) continue;
    const formatted = formatTrackLabel(track);
    choices.push({
      id: audioChoiceId(track.id),
      label: formatted.label,
      kind: "audio",
      targetId: track.id,
      ...(formatted.detail ? { detail: formatted.detail } : {}),
    });
  }
  return choices;
}
