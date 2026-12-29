/**
 * [INPUT]: depends on PlaybackProgressEntry, PLAYBACK_MIN_SAVE_SECONDS, and isPlaybackFinished from ../models/playback; depends on KeyValueStorage and nshStorageAdapter from ./storageAdapter
 * [OUTPUT]: exports PLAYBACK_PROGRESS_STORAGE_KEY, PLAYBACK_PROGRESS_SCHEMA_VERSION, PLAYBACK_PROGRESS_MAX_ENTRIES, PlaybackProgressMetadata, PlaybackProgressService class, and singleton playbackProgressService
 * [POS]: services/ serialized watch-progress store (`odvp_playback_progress`, v1 envelope, 200-entry LRU eviction, >=95% auto-clear, <=3s skip)
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import {
  isPlaybackFinished,
  PLAYBACK_MIN_SAVE_SECONDS,
  type PlaybackProgressEntry,
} from "../models/playback.ts";
import { type KeyValueStorage, nshStorageAdapter } from "./storageAdapter.ts";

// ============================================================================
// Constants & Types
// ============================================================================

export const PLAYBACK_PROGRESS_STORAGE_KEY = "odvp_playback_progress";
export const PLAYBACK_PROGRESS_SCHEMA_VERSION = 1;
export const PLAYBACK_PROGRESS_MAX_ENTRIES = 200;

export interface PlaybackProgressMetadata {
  name?: string;
  thumbnailUrl?: string;
  size?: number;
  parentId?: string;
}

interface ProgressEnvelope {
  v: number;
  entries: Record<string, PlaybackProgressEntry>;
}

function parseEntry(raw: unknown): PlaybackProgressEntry | null {
  if (!raw || typeof raw !== "object") return null;
  const rec = raw as Record<string, unknown>;
  const position = rec["position"];
  const updatedAt = rec["updatedAt"];
  if (
    typeof position !== "number" ||
    !Number.isFinite(position) ||
    typeof updatedAt !== "string" ||
    !Number.isFinite(Date.parse(updatedAt))
  ) {
    return null;
  }
  const rawDuration = rec["duration"];
  const duration =
    typeof rawDuration === "number" && Number.isFinite(rawDuration) && rawDuration >= 0
      ? rawDuration
      : 0;

  return {
    position,
    duration,
    updatedAt,
    ...(typeof rec["name"] === "string" ? { name: rec["name"] } : {}),
    ...(typeof rec["thumbnailUrl"] === "string"
      ? { thumbnailUrl: rec["thumbnailUrl"] }
      : {}),
    ...(typeof rec["size"] === "number" && Number.isFinite(rec["size"])
      ? { size: Math.trunc(rec["size"]) }
      : {}),
    ...(typeof rec["parentId"] === "string"
      ? { parentId: rec["parentId"] }
      : {}),
  };
}

// ============================================================================
// PlaybackProgressService
// ============================================================================

/**
 * Persists per-video resume positions under `odvp_playback_progress` using a
 * versioned `{ v: 1, entries }` envelope, serialized read-modify-write queue,
 * 200-entry `updatedAt` eviction cap, `<= 3s` ignore threshold, and `>= 95%`
 * completion auto-removal.
 */
export class PlaybackProgressService {
  private readonly storage: KeyValueStorage;
  private readonly nowFn: () => Date;
  private queue: Promise<void> | null = null;
  private cachedEntries: Record<string, PlaybackProgressEntry> | null = null;

  constructor(
    storage: KeyValueStorage = nshStorageAdapter,
    nowFn: () => Date = () => new Date(),
  ) {
    this.storage = storage;
    this.nowFn = nowFn;
  }

  /** Serializes mutating read-modify-write cycles so concurrent saves/clears cannot interleave. */
  private enqueue(mutation: () => Promise<void>): Promise<void> {
    const previous = this.queue;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.queue = gate;

    return (async () => {
      try {
        if (previous) await previous;
        await mutation();
      } finally {
        if (this.queue === gate) {
          this.queue = null;
        }
        release();
      }
    })();
  }

  private async ensureLoadedUnlocked(): Promise<
    Record<string, PlaybackProgressEntry>
  > {
    if (this.cachedEntries !== null) {
      return this.cachedEntries;
    }
    const loaded = await this.readAllUnlocked();
    this.cachedEntries = loaded;
    return loaded;
  }

  /** Returns all stored resume entries (from in-memory cache after first load). */
  async all(): Promise<Record<string, PlaybackProgressEntry>> {
    if (this.queue) await this.queue;
    const entries = await this.ensureLoadedUnlocked();
    return { ...entries };
  }

  /** Returns the stored progress entry for `itemId`, or `null` if absent. */
  async get(itemId: string): Promise<PlaybackProgressEntry | null> {
    if (this.queue) await this.queue;
    const entries = await this.ensureLoadedUnlocked();
    return entries[itemId] ?? null;
  }

  /**
   * Saves playback progress (in seconds) for `itemId`.
   * - No-op when `position <= 3` seconds (prevents accidental-open clutter).
   * - Automatically removes the entry when watched >= 95% of known duration.
   * - Preserves previously saved metadata fields when omitted in `metadata`.
   * - Evicts oldest entries by `updatedAt` when exceeding 200 entries.
   */
  async save(
    itemId: string,
    positionSeconds: number,
    durationSeconds: number,
    metadata?: PlaybackProgressMetadata,
  ): Promise<void> {
    if (!Number.isFinite(positionSeconds) || positionSeconds <= PLAYBACK_MIN_SAVE_SECONDS) {
      return;
    }
    const safeDuration =
      Number.isFinite(durationSeconds) && durationSeconds > 0
        ? durationSeconds
        : 0;

    return this.enqueue(async () => {
      const entries = await this.ensureLoadedUnlocked();
      const existing = entries[itemId];
      const size = metadata?.size ?? existing?.size;
      const next: PlaybackProgressEntry = {
        position: positionSeconds,
        duration: safeDuration,
        updatedAt: this.nowFn().toISOString(),
        ...(metadata?.name ?? existing?.name
          ? { name: metadata?.name ?? existing?.name }
          : {}),
        ...(metadata?.thumbnailUrl ?? existing?.thumbnailUrl
          ? { thumbnailUrl: metadata?.thumbnailUrl ?? existing?.thumbnailUrl }
          : {}),
        ...(size !== undefined ? { size } : {}),
        ...(metadata?.parentId ?? existing?.parentId
          ? { parentId: metadata?.parentId ?? existing?.parentId }
          : {}),
      };

      if (isPlaybackFinished(next)) {
        delete entries[itemId];
      } else {
        entries[itemId] = next;
      }

      this.evictOldest(entries);
      await this.writeAll(entries);
    });
  }

  /** Removes a single item's resume point if present. */
  async clear(itemId: string): Promise<void> {
    return this.enqueue(async () => {
      const entries = await this.ensureLoadedUnlocked();
      if (itemId in entries) {
        delete entries[itemId];
        await this.writeAll(entries);
      }
    });
  }

  /** Clears every persisted playback progress record. */
  async clearAll(): Promise<void> {
    return this.enqueue(async () => {
      this.cachedEntries = {};
      await this.storage.removeItem(PLAYBACK_PROGRESS_STORAGE_KEY);
    });
  }

  private async readAllUnlocked(): Promise<Record<string, PlaybackProgressEntry>> {
    const raw = await this.storage.getItem(PLAYBACK_PROGRESS_STORAGE_KEY);
    if (!raw) return {};

    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      return {};
    }
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
      return {};
    }

    const obj = decoded as Record<string, unknown>;
    const source =
      typeof obj["v"] === "number" &&
      obj["entries"] &&
      typeof obj["entries"] === "object" &&
      !Array.isArray(obj["entries"])
        ? (obj["entries"] as Record<string, unknown>)
        : obj;

    const result: Record<string, PlaybackProgressEntry> = {};
    for (const [id, value] of Object.entries(source)) {
      const parsed = parseEntry(value);
      if (parsed) {
        result[id] = parsed;
      }
    }
    return result;
  }

  private evictOldest(entries: Record<string, PlaybackProgressEntry>): void {
    const keys = Object.keys(entries);
    if (keys.length <= PLAYBACK_PROGRESS_MAX_ENTRIES) return;
    keys.sort(
      (a, b) =>
        Date.parse(entries[a].updatedAt) - Date.parse(entries[b].updatedAt),
    );
    const excess = keys.length - PLAYBACK_PROGRESS_MAX_ENTRIES;
    for (let i = 0; i < excess; i++) {
      delete entries[keys[i]];
    }
  }

  private async writeAll(
    entries: Record<string, PlaybackProgressEntry>,
  ): Promise<void> {
    const envelope: ProgressEnvelope = {
      v: PLAYBACK_PROGRESS_SCHEMA_VERSION,
      entries,
    };
    await this.storage.setItem(
      PLAYBACK_PROGRESS_STORAGE_KEY,
      JSON.stringify(envelope),
    );
  }
}

export const playbackProgressService = new PlaybackProgressService();
