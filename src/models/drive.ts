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

const VIDEO_EXT_SET: ReadonlySet<string> = new Set(VIDEO_EXTENSIONS);
const SUBTITLE_EXT_SET: ReadonlySet<string> = new Set(SUBTITLE_EXTENSIONS);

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

function compareStringsCaseInsensitive(a: string, b: string): number {
  const al = a.toLowerCase();
  const bl = b.toLowerCase();
  if (al < bl) return -1;
  if (al > bl) return 1;
  return 0;
}

function parseTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Returns a new array sorted with folders always before files.
 * Within each group, ties on `size` or `modified` fall back to lower-case name.
 */
export function sortDriveItems(
  items: readonly DriveItem[],
  field: SortField,
  ascending: boolean,
): DriveItem[] {
  const copy = items.slice();
  copy.sort((a, b) => {
    if (a.isFolder !== b.isFolder) {
      return a.isFolder ? -1 : 1;
    }
    const nameCmp = compareStringsCaseInsensitive(a.name, b.name);
    let raw: number;
    if (field === "name") {
      raw = nameCmp;
    } else if (field === "size") {
      const diff = (a.size ?? 0) - (b.size ?? 0);
      raw = diff !== 0 ? (diff < 0 ? -1 : 1) : nameCmp;
    } else {
      const diff =
        parseTimestampMs(a.lastModified) - parseTimestampMs(b.lastModified);
      raw = diff !== 0 ? (diff < 0 ? -1 : 1) : nameCmp;
    }
    return ascending ? raw : -raw;
  });
  return copy;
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
export function parseDriveItem(json: Record<string, unknown>): DriveItem {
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

  return {
    id: String(json["id"] ?? ""),
    name: String(json["name"] ?? ""),
    isFolder,
    ...(size !== undefined ? { size } : {}),
    ...(parentId !== undefined ? { parentId } : {}),
    ...(lastModified !== undefined ? { lastModified } : {}),
    ...(thumbnailUrl !== undefined ? { thumbnailUrl } : {}),
  };
}
