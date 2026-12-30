/**
 * [INPUT]: self-contained OneDrive file-system types and pure classification/sorting helpers
 * [OUTPUT]: exports DriveItem, DriveFolder, DriveSnapshot, SortField, ViewMode, extension lists, and sorting/parsing functions
 * [POS]: models/ OneDrive directory item domain model shared by GraphService, SubtitleService, and browser stores
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

// ============================================================================
// OneDrive Drive Types
// ============================================================================

/** OneDrive folder or file entry mapped from Microsoft Graph driveItem. */
export interface DriveItem {
  id: string;
  name: string;
  isFolder: boolean;
  size?: number;
  parentId?: string;
  /** ISO-8601 lastModifiedDateTime from Microsoft Graph. */
  lastModified?: string;
  thumbnailUrl?: string;
  /** Short-lived pre-authenticated CDN download URL from Microsoft Graph. */
  downloadUrl?: string;
  /** Epoch ms when `downloadUrl` was captured, used for 45-min TTL checks. */
  downloadUrlCachedAt?: number;
}

/** Minimal folder descriptor pushed onto the directory navigation stack. */
export interface DriveFolder {
  id: string;
  name: string;
}

/** One level of the navigation stack: folder identity plus its cached listing. */
export interface DriveSnapshot {
  folder: DriveFolder;
  items: DriveItem[];
}

export type SortField = "name" | "size" | "modified";

export type ViewMode = "grid" | "list";

// ============================================================================
// Media & Subtitle Extension Tables
// ============================================================================

/** 16 playable video container extensions. */
export const VIDEO_EXTENSIONS = [
  ".mp4",
  ".mkv",
  ".mov",
  ".avi",
  ".webm",
  ".flv",
  ".ts",
  ".m4v",
  ".wmv",
  ".mpg",
  ".mpeg",
  ".m2ts",
  ".rmvb",
  ".rm",
  ".3gp",
  ".vob",
] as const;

/** 8 external subtitle file extensions. */
export const SUBTITLE_EXTENSIONS = [
  ".srt",
  ".vtt",
  ".webvtt",
  ".ass",
  ".ssa",
  ".sub",
  ".smi",
  ".sbv",
] as const;

/** 5 companion subtitle font file extensions (for ASS/SSA `sub-fonts-dir`). */
export const FONT_EXTENSIONS = [
  ".ttf",
  ".otf",
  ".ttc",
  ".woff",
  ".woff2",
] as const;

const VIDEO_EXT_SET: ReadonlySet<string> = new Set(VIDEO_EXTENSIONS);
const SUBTITLE_EXT_SET: ReadonlySet<string> = new Set(SUBTITLE_EXTENSIONS);
const FONT_EXT_SET: ReadonlySet<string> = new Set(FONT_EXTENSIONS);

// ============================================================================
// Classification & Name Helpers
// ============================================================================

/** Returns the lower-cased final extension (including `.`), or `""` if none. */
export function getFileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot).toLowerCase() : "";
}

/** True when `name` ends with a recognized playable video extension. */
export function isVideoFile(name: string): boolean {
  const ext = getFileExtension(name);
  return ext.length > 0 && VIDEO_EXT_SET.has(ext);
}

/** True when `name` ends with a recognized external subtitle extension. */
export function isSubtitleFile(name: string): boolean {
  const ext = getFileExtension(name);
  return ext.length > 0 && SUBTITLE_EXT_SET.has(ext);
}

/** True when `name` ends with a recognized companion subtitle font extension. */
export function isFontFile(name: string): boolean {
  const ext = getFileExtension(name);
  return ext.length > 0 && FONT_EXT_SET.has(ext);
}

/** True when `item` is a non-folder playable video file. */
export function isVideoItem(item: Pick<DriveItem, "isFolder" | "name">): boolean {
  return !item.isFolder && isVideoFile(item.name);
}

/** True when `item` is a non-folder external subtitle file. */
export function isSubtitleItem(
  item: Pick<DriveItem, "isFolder" | "name">,
): boolean {
  return !item.isFolder && isSubtitleFile(item.name);
}

/** True when `item` is a non-folder companion subtitle font file. */
export function isFontItem(
  item: Pick<DriveItem, "isFolder" | "name">,
): boolean {
  return !item.isFolder && isFontFile(item.name);
}

/**
 * File name without its final extension, lower-cased.
 * Example: `"Movie.en.srt"` -> `"movie.en"`, `"Movie.mp4"` -> `"movie"`.
 */
export function getBaseName(name: string): string {
  const lower = name.toLowerCase();
  const dot = lower.lastIndexOf(".");
  return dot >= 0 ? lower.slice(0, dot) : lower;
}

// ============================================================================
// Sorting & Graph JSON Mapping
// ============================================================================

function isAsciiDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

/**
 * Case-insensitive natural comparator operating on pre-lowercased strings so
 * episode filenames like `"ep2.mp4"` sort before `"ep10.mp4"`. Equal numeric
 * values break ties by shorter digit run (e.g. `"1"` before `"01"`).
 */
function compareLowerNatural(al: string, bl: string): number {
  let ia = 0;
  let ib = 0;

  while (ia < al.length && ib < bl.length) {
    const ca = al.charCodeAt(ia);
    const cb = bl.charCodeAt(ib);

    if (isAsciiDigit(ca) && isAsciiDigit(cb)) {
      let ea = ia;
      while (ea < al.length && isAsciiDigit(al.charCodeAt(ea))) ea++;
      let eb = ib;
      while (eb < bl.length && isAsciiDigit(bl.charCodeAt(eb))) eb++;

      // Trim leading zeros before comparing numeric magnitude (handles arbitrary lengths).
      let za = ia;
      while (za < ea - 1 && al.charCodeAt(za) === 48) za++;
      let zb = ib;
      while (zb < eb - 1 && bl.charCodeAt(zb) === 48) zb++;

      const lenA = ea - za;
      const lenB = eb - zb;
      if (lenA !== lenB) return lenA < lenB ? -1 : 1;

      for (let k = 0; k < lenA; k++) {
        const da = al.charCodeAt(za + k);
        const db = bl.charCodeAt(zb + k);
        if (da !== db) return da < db ? -1 : 1;
      }

      // Numerically equal (e.g. "01" vs "1"): shorter token first.
      const rawLenA = ea - ia;
      const rawLenB = eb - ib;
      if (rawLenA !== rawLenB) return rawLenA < rawLenB ? -1 : 1;

      ia = ea;
      ib = eb;
      continue;
    }

    if (ca !== cb) return ca < cb ? -1 : 1;
    ia++;
    ib++;
  }

  if (al.length !== bl.length) return al.length < bl.length ? -1 : 1;
  return 0;
}

function parseTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Returns a new array sorted with folders always before files.
 * Uses a Schwartzian transform to precompute lowercase names and timestamps
 * once per item (`N` allocations instead of `2 * N log N`).
 */
export function sortDriveItems(
  items: readonly DriveItem[],
  field: SortField,
  ascending: boolean,
): DriveItem[] {
  if (items.length <= 1) return items.slice();

  const decorated = items.map((item) => ({
    item,
    lower: item.name.toLowerCase(),
    ts: field === "modified" ? parseTimestampMs(item.lastModified) : 0,
    size: item.size ?? 0,
  }));

  decorated.sort((a, b) => {
    if (a.item.isFolder !== b.item.isFolder) {
      return a.item.isFolder ? -1 : 1;
    }
    let raw: number;
    if (field === "name") {
      raw = compareLowerNatural(a.lower, b.lower);
    } else if (field === "size") {
      const diff = a.size - b.size;
      raw =
        diff !== 0 ? (diff < 0 ? -1 : 1) : compareLowerNatural(a.lower, b.lower);
    } else {
      const diff = a.ts - b.ts;
      raw =
        diff !== 0 ? (diff < 0 ? -1 : 1) : compareLowerNatural(a.lower, b.lower);
    }
    return ascending ? raw : -raw;
  });

  return decorated.map((entry) => entry.item);
}

/** Filters `items` by case-insensitive substring match on `name`, then sorts. */
export function filterAndSortDriveItems(
  items: readonly DriveItem[],
  query: string,
  field: SortField,
  ascending: boolean,
): DriveItem[] {
  const q = query.trim().toLowerCase();
  const filtered =
    q.length === 0
      ? items
      : items.filter((item) => item.name.toLowerCase().includes(q));
  return sortDriveItems(filtered, field, ascending);
}

/** Maps a raw Microsoft Graph driveItem JSON object into a `DriveItem`. */
export function parseDriveItem(
  json: Record<string, unknown>,
  nowMs: number = Date.now(),
): DriveItem {
  const isFolder = json["folder"] != null;
  const parent = json["parentReference"];
  const parentId =
    parent && typeof parent === "object"
      ? typeof (parent as Record<string, unknown>)["id"] === "string"
        ? ((parent as Record<string, unknown>)["id"] as string)
        : undefined
      : undefined;

  let thumbnailUrl: string | undefined;
  const thumbnails = json["thumbnails"];
  if (Array.isArray(thumbnails) && thumbnails.length > 0) {
    const first = thumbnails[0];
    if (first && typeof first === "object") {
      const rec = first as Record<string, unknown>;
      const medium = rec["medium"] as Record<string, unknown> | undefined;
      const small = rec["small"] as Record<string, unknown> | undefined;
      const medUrl = medium?.["url"];
      const smallUrl = small?.["url"];
      if (typeof medUrl === "string" && medUrl.length > 0) {
        thumbnailUrl = medUrl;
      } else if (typeof smallUrl === "string" && smallUrl.length > 0) {
        thumbnailUrl = smallUrl;
      }
    }
  }

  const rawSize = json["size"];
  const size =
    typeof rawSize === "number" && Number.isFinite(rawSize)
      ? Math.trunc(rawSize)
      : undefined;
  const rawModified = json["lastModifiedDateTime"];
  const lastModified =
    typeof rawModified === "string" && rawModified.length > 0
      ? rawModified
      : undefined;
  const rawDownloadUrl = json["@microsoft.graph.downloadUrl"];
  const downloadUrl =
    !isFolder && typeof rawDownloadUrl === "string" && rawDownloadUrl.length > 0
      ? rawDownloadUrl
      : undefined;

  return {
    id: String(json["id"] ?? ""),
    name: String(json["name"] ?? ""),
    isFolder,
    ...(size !== undefined ? { size } : {}),
    ...(parentId !== undefined ? { parentId } : {}),
    ...(lastModified !== undefined ? { lastModified } : {}),
    ...(thumbnailUrl !== undefined ? { thumbnailUrl } : {}),
    ...(downloadUrl !== undefined
      ? { downloadUrl, downloadUrlCachedAt: nowMs }
      : {}),
  };
}
