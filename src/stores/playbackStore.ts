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
    const all = await progressSvc.all();
    progressMap.set(all);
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
    await progressSvc.save(itemId, positionSeconds, durationSeconds, metadata);
    await load();
  }

  async function clearProgress(itemId: string): Promise<void> {
    await progressSvc.clear(itemId);
    await load();
  }

  async function clearAllProgress(): Promise<void> {
    await progressSvc.clearAll();
    progressMap.set({});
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
