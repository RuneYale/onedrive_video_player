/**
 * [INPUT]: depends on MediaSession from nsh; depends on DriveItem from ../models/drive; depends on PLAYBACK_MIN_SAVE_SECONDS, isPlaybackFinished from ../models/playback; depends on graphService from ../services/graphService; depends on prewarmStreamUrl from ../services/nativeBridge; depends on matchExternalSubtitles, pickSubtitleForAutoLoad from ../services/subtitleService; depends on playbackStore from ../stores/playbackStore
 * [OUTPUT]: exports persistPlaybackProgress, prefetchEpisodeResources, and updateMediaSessionMetadata helpers
 * [POS]: playback persistence, next-episode URL/subtitle pre-warming, and MediaSession metadata helper in src/player/, used by PlayerPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { MediaSession } from "nsh";
import type { DriveItem } from "../models/drive";
import { PLAYBACK_MIN_SAVE_SECONDS, isPlaybackFinished } from "../models/playback";
import { graphService } from "../services/graphService";
import { prewarmStreamUrl } from "../services/nativeBridge";
import {
  matchExternalSubtitles,
  pickSubtitleForAutoLoad,
} from "../services/subtitleService";
import { playbackStore } from "../stores/playbackStore";

/** Persists resume position or clears it when playback crosses the 95% finished threshold. */
export function persistPlaybackProgress(
  vid: DriveItem,
  pos: number,
  dur: number,
): void {
  if (dur > 0 && isPlaybackFinished({ position: pos, duration: dur })) {
    void playbackStore.clearProgress(vid.id);
    return;
  }
  if (pos < PLAYBACK_MIN_SAVE_SECONDS) return;
  void playbackStore.saveProgress(vid.id, pos, dur, {
    name: vid.name,
    thumbnailUrl: vid.thumbnailUrl,
    size: vid.size,
    parentId: vid.parentId,
  });
}

/** Silently prefetches the next episode's download URL (+ native proxy pre-warm) and matched external subtitle URL. */
export function prefetchEpisodeResources(
  nextVid: DriveItem,
  folderItems: readonly DriveItem[],
  isAlive: () => boolean,
): void {
  void graphService.prefetchDownloadUrl(nextVid.id).then((url) => {
    if (url && isAlive()) prewarmStreamUrl(url);
  });
  const nextSub = pickSubtitleForAutoLoad(
    nextVid,
    matchExternalSubtitles(nextVid, folderItems),
  );
  if (nextSub) {
    void graphService.prefetchDownloadUrl(nextSub.id);
  }
}

/** Updates OS MediaSession now-playing metadata safely. */
export function updateMediaSessionMetadata(
  vid: DriveItem,
  artist: string,
): void {
  try {
    MediaSession.metadata = {
      title: vid.name,
      artist,
    };
  } catch {
    // Ignore if MediaSession capability is unavailable
  }
}
