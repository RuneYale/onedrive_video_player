/**
 * [INPUT]: self-contained playback resume, recent-play, and library root folder types
 * [OUTPUT]: exports PlaybackProgressEntry, RecentPlayItem, SelectedFolder, PLAYBACK_FINISHED_THRESHOLD, PLAYBACK_MIN_SAVE_SECONDS, getProgressFraction, and isPlaybackFinished
 * [POS]: models/ watch-progress and selected library root domain primitives shared by persistence services and stores
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

// ============================================================================
// Playback Progress & Recent Play Models
// ============================================================================

/** One recorded resume point for a OneDrive video item. */
export interface PlaybackProgressEntry {
  /** Playback position in seconds. */
  position: number;
  /** Total media duration in seconds (`0` when unknown). */
  duration: number;
  /** ISO-8601 UTC timestamp of the last recorded update. */
  updatedAt: string;
  name?: string;
  thumbnailUrl?: string;
  size?: number;
  /** Containing OneDrive folder ID so Recent playback can re-list external subtitles. */
  parentId?: string;
}

/** Flattened entry combining drive item ID with its progress record for Recent lists. */
export interface RecentPlayItem extends PlaybackProgressEntry {
  id: string;
}

/** User-chosen OneDrive video library root folder. */
export interface SelectedFolder {
  id: string;
  name: string;
}

// ============================================================================
// Pure Progress Helpers
// ============================================================================

/** Completion threshold at or above which a video counts as finished (95%). */
export const PLAYBACK_FINISHED_THRESHOLD = 0.95;

/** Minimum playback position (seconds) required before persisting a resume point. */
export const PLAYBACK_MIN_SAVE_SECONDS = 3;

/** Fraction watched clamped to `[0, 1]`, or `0` when duration is unknown. */
export function getProgressFraction(
  entry: Pick<PlaybackProgressEntry, "position" | "duration">,
): number {
  if (!Number.isFinite(entry.duration) || entry.duration <= 0) return 0;
  if (!Number.isFinite(entry.position) || entry.position <= 0) return 0;
  const f = entry.position / entry.duration;
  return f > 1 ? 1 : f;
}

/** True when duration is known and at least 95% of the video has been watched. */
export function isPlaybackFinished(
  entry: Pick<PlaybackProgressEntry, "position" | "duration">,
): boolean {
  return (
    Number.isFinite(entry.duration) &&
    entry.duration > 0 &&
    getProgressFraction(entry) >= PLAYBACK_FINISHED_THRESHOLD
  );
}
