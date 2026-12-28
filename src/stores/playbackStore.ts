/**
 * [INPUT]: depends on computed and signal from "nsh"; depends on PlaybackProgressEntry and RecentPlayItem from ../models/playback; depends on playbackProgressService and subtitlePreferenceService from ../services
 * [OUTPUT]: exports PlaybackStore interface, createPlaybackStore factory, and singleton playbackStore
 * [POS]: stores/ reactive in-memory playback progress map, sorted recent-play feed, and per-video subtitle preference bridge
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { type Accessor, computed, signal } from "nsh";

import type {
  PlaybackProgressEntry,
  RecentPlayItem,
} from "../models/playback.ts";
import {
  type PlaybackProgressMetadata,
  PlaybackProgressService,
  playbackProgressService,
} from "../services/playbackProgressService.ts";
import {
  SubtitlePreferenceService,
  subtitlePreferenceService,
} from "../services/subtitlePreferenceService.ts";

// ============================================================================
// Playback Progress & Subtitle Preference Store
// ============================================================================

export interface PlaybackStore {
  readonly progressMap: Accessor<Record<string, PlaybackProgressEntry>>;
  /** Watch history sorted by `updatedAt` descending (most recent first). */
  readonly recentItems: Accessor<RecentPlayItem[]>;

  load(): Promise<void>;
  reload(): Promise<void>;
  getProgress(itemId: string): PlaybackProgressEntry | undefined;
  saveProgress(
    itemId: string,
    positionSeconds: number,
    durationSeconds: number,
    metadata?: PlaybackProgressMetadata,
  ): Promise<void>;
  clearProgress(itemId: string): Promise<void>;
  clearAllProgress(): Promise<void>;

  getSubtitlePreference(itemId: string): Promise<string | null>;
  saveSubtitlePreference(itemId: string, choiceId: string): Promise<void>;
  clearSubtitlePreference(itemId: string): Promise<void>;
  clearAllSubtitlePreferences(): Promise<void>;
}

export function createPlaybackStore(
  progressSvc: PlaybackProgressService = playbackProgressService,
  subtitlePrefSvc: SubtitlePreferenceService = subtitlePreferenceService,
): PlaybackStore {
  const progressMap = signal<Record<string, PlaybackProgressEntry>>({});
  let mutationGen = 0;

  const recentItems = computed<RecentPlayItem[]>(() => {
    const map = progressMap();
    const list: RecentPlayItem[] = Object.entries(map).map(([id, entry]) => ({
      id,
      ...entry,
    }));
    list.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
    return list;
  });

  async function load(): Promise<void> {
    const gen = mutationGen;
    try {
      const all = await progressSvc.all();
      if (gen !== mutationGen) return;
      progressMap.set(all);
    } catch {
      // Storage failure must not surface as an unhandled startup rejection.
    }
  }

  function getProgress(itemId: string): PlaybackProgressEntry | undefined {
    return progressMap()[itemId];
  }

  async function saveProgress(
    itemId: string,
    positionSeconds: number,
    durationSeconds: number,
    metadata?: PlaybackProgressMetadata,
  ): Promise<void> {
    const gen = ++mutationGen;
    try {
      await progressSvc.save(itemId, positionSeconds, durationSeconds, metadata);
      const all = await progressSvc.all();
      if (gen !== mutationGen) return;
      progressMap.set(all);
    } catch {
      // Persistence failure never breaks active playback ticks.
    }
  }

  async function clearProgress(itemId: string): Promise<void> {
    const gen = ++mutationGen;
    try {
      await progressSvc.clear(itemId);
      const all = await progressSvc.all();
      if (gen !== mutationGen) return;
      progressMap.set(all);
    } catch {
      // Storage failure does not leave unhandled rejections.
    }
  }

  async function clearAllProgress(): Promise<void> {
    mutationGen++;
    progressMap.set({});
    try {
      await progressSvc.clearAll();
    } catch {
      // Storage failure does not block in-memory clear.
    }
  }

  function getSubtitlePreference(itemId: string): Promise<string | null> {
    return subtitlePrefSvc.get(itemId);
  }

  function saveSubtitlePreference(
    itemId: string,
    choiceId: string,
  ): Promise<void> {
    return subtitlePrefSvc.save(itemId, choiceId);
  }

  function clearSubtitlePreference(itemId: string): Promise<void> {
    return subtitlePrefSvc.clear(itemId);
  }

  function clearAllSubtitlePreferences(): Promise<void> {
    return subtitlePrefSvc.clearAll();
  }

  return {
    progressMap,
    recentItems,
    load,
    reload: load,
    getProgress,
    saveProgress,
    clearProgress,
    clearAllProgress,
    getSubtitlePreference,
    saveSubtitlePreference,
    clearSubtitlePreference,
    clearAllSubtitlePreferences,
  };
}

export const playbackStore: PlaybackStore = createPlaybackStore();
