/**
 * [INPUT]: depends on KeyValueStorage and nshStorageAdapter from ./storageAdapter
 * [OUTPUT]: exports SUBTITLE_PREFERENCE_STORAGE_KEY, SUBTITLE_PREFERENCE_SCHEMA_VERSION, SUBTITLE_PREFERENCE_MAX_ENTRIES, SubtitlePreferenceService class, and singleton subtitlePreferenceService
 * [POS]: services/ serialized per-video subtitle choice persistence (`odvp_subtitle_preferences`, v1 envelope, 500-entry `at` eviction)
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { type KeyValueStorage, nshStorageAdapter } from "./storageAdapter.ts";

// ============================================================================
// Constants & Helpers
// ============================================================================

export const SUBTITLE_PREFERENCE_STORAGE_KEY = "odvp_subtitle_preferences";
export const SUBTITLE_PREFERENCE_SCHEMA_VERSION = 1;
export const SUBTITLE_PREFERENCE_MAX_ENTRIES = 500;

interface SubtitlePreferenceRecord {
  id: string;
  at: string;
}

function extractChoiceId(value: unknown): string | null {
  if (typeof value === "string" && value.length > 0) return value;
  if (value && typeof value === "object") {
    const id = (value as Record<string, unknown>)["id"];
    if (typeof id === "string" && id.length > 0) return id;
  }
  return null;
}

function extractSavedAtMs(value: unknown): number {
  if (value && typeof value === "object") {
    const at = (value as Record<string, unknown>)["at"];
    if (typeof at === "string") {
      const parsed = Date.parse(at);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  // Legacy bare-string entries carry no timestamp and evict first.
  return 0;
}

// ============================================================================
// SubtitlePreferenceService
// ============================================================================

/**
 * Persists the last selected subtitle choice ID per video under
 * `odvp_subtitle_preferences` (`{ v: 1, entries }`), bounded to 500 entries
 * evicted oldest-first by `at` with a serialized write queue.
 */
export class SubtitlePreferenceService {
  private readonly storage: KeyValueStorage;
  private readonly nowFn: () => Date;
  private queue: Promise<void> | null = null;
  private cachedEntries: Record<string, unknown> | null = null;

  constructor(
    storage: KeyValueStorage = nshStorageAdapter,
    nowFn: () => Date = () => new Date(),
  ) {
    this.storage = storage;
    this.nowFn = nowFn;
  }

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

  private async ensureLoadedUnlocked(): Promise<Record<string, unknown>> {
    if (this.cachedEntries !== null) {
      return this.cachedEntries;
    }
    const loaded = await this.readAllUnlocked();
    this.cachedEntries = loaded;
    return loaded;
  }

  /** Returns the saved subtitle choice ID for `itemId`, or `null` when unset. */
  async get(itemId: string): Promise<string | null> {
    if (this.queue) await this.queue;
    const entries = await this.ensureLoadedUnlocked();
    return extractChoiceId(entries[itemId]);
  }

  /** Persists `choiceId` for `itemId`, pruning entries beyond 500 oldest by `at`. */
  async save(itemId: string, choiceId: string): Promise<void> {
    return this.enqueue(async () => {
      const entries = await this.ensureLoadedUnlocked();
      const record: SubtitlePreferenceRecord = {
        id: choiceId,
        at: this.nowFn().toISOString(),
      };
      entries[itemId] = record;
      this.prune(entries);
      await this.writeAll(entries);
    });
  }

  /** Clears the saved subtitle preference for a single video. */
  async clear(itemId: string): Promise<void> {
    return this.enqueue(async () => {
      const entries = await this.ensureLoadedUnlocked();
      if (itemId in entries) {
        delete entries[itemId];
        await this.writeAll(entries);
      }
    });
  }

  /** Clears every stored subtitle preference. */
  async clearAll(): Promise<void> {
    return this.enqueue(async () => {
      this.cachedEntries = {};
      await this.storage.removeItem(SUBTITLE_PREFERENCE_STORAGE_KEY);
    });
  }

  private async readAllUnlocked(): Promise<Record<string, unknown>> {
    const raw = await this.storage.getItem(SUBTITLE_PREFERENCE_STORAGE_KEY);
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
    if (
      typeof obj["v"] === "number" &&
      obj["entries"] &&
      typeof obj["entries"] === "object" &&
      !Array.isArray(obj["entries"])
    ) {
      return { ...(obj["entries"] as Record<string, unknown>) };
    }
    // Pre-versioning flat map fallback.
    return { ...obj };
  }

  private prune(entries: Record<string, unknown>): void {
    const keys = Object.keys(entries);
    if (keys.length <= SUBTITLE_PREFERENCE_MAX_ENTRIES) return;
    keys.sort((a, b) => extractSavedAtMs(entries[a]) - extractSavedAtMs(entries[b]));
    const excess = keys.length - SUBTITLE_PREFERENCE_MAX_ENTRIES;
    for (let i = 0; i < excess; i++) {
      delete entries[keys[i]];
    }
  }

  private async writeAll(entries: Record<string, unknown>): Promise<void> {
    await this.storage.setItem(
      SUBTITLE_PREFERENCE_STORAGE_KEY,
      JSON.stringify({
        v: SUBTITLE_PREFERENCE_SCHEMA_VERSION,
        entries,
      }),
    );
  }
}

export const subtitlePreferenceService = new SubtitlePreferenceService();
