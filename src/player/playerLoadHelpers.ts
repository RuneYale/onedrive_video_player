/**
 * [INPUT]: depends on isVideoFile, DriveItem from ../models/drive; depends on PLAYBACK_MIN_SAVE_SECONDS, isPlaybackFinished from ../models/playback; depends on playbackStore from ../stores/playbackStore; depends on PLAYBACK_RATES from ./PlayerOverlays
 * [OUTPUT]: exports resolveResumeSeconds, pickSteppedRate, and extractSiblingVideos
 * [POS]: pure playback calculation helpers in src/player/, extracted from PlayerPage.tsx to keep the page below 800 lines and improve cohesion
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { isVideoFile, type DriveItem } from "../models/drive";
import {
  PLAYBACK_MIN_SAVE_SECONDS,
  isPlaybackFinished,
} from "../models/playback";
import { playbackStore } from "../stores/playbackStore";
import { PLAYBACK_RATES } from "./PlayerOverlays";

/** Computes the initial resume timestamp in seconds for a video launch. */
export function resolveResumeSeconds(
  videoId: string,
  fromBeginning: boolean,
  explicitResumeSeconds?: number,
): number {
  if (explicitResumeSeconds !== undefined) {
    return Math.max(0, explicitResumeSeconds);
  }
  if (fromBeginning) return 0;
  const saved = playbackStore.getProgress(videoId);
  if (
    saved &&
    saved.position >= PLAYBACK_MIN_SAVE_SECONDS &&
    !isPlaybackFinished(saved)
  ) {
    return saved.position;
  }
  return 0;
}

/** Returns the adjacent playback speed preset from PLAYBACK_RATES. */
export function pickSteppedRate(current: number, delta: -1 | 1): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  PLAYBACK_RATES.forEach((r, idx) => {
    const d = Math.abs(r - current);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = idx;
    }
  });
  const nextIdx = Math.max(
    0,
    Math.min(PLAYBACK_RATES.length - 1, bestIdx + delta),
  );
  return PLAYBACK_RATES[nextIdx];
}

/** Filters sibling drive items down to playable video entries. */
export function extractSiblingVideos(items: readonly DriveItem[]): DriveItem[] {
  return items.filter((item) => !item.isFolder && isVideoFile(item.name));
}
