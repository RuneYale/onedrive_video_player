/**
 * [INPUT]: depends on Storage from "nsh"
 * [OUTPUT]: exports KeyValueStorage interface, nshStorageAdapter (serialized with Windows transient-lock retry), and createMemoryStorage test helper
 * [POS]: services/ single persistence boundary decoupling storage-backed services and stores from NSH Storage; serializes all writes to prevent Windows storage.json rename races (os error 5)
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Storage } from "nsh";

// ============================================================================
// Key-Value Storage Boundary
// ============================================================================

/** Minimal async string key-value interface matching NSH `Storage`. */
export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const WRITE_RETRY_DELAYS_MS = [40, 120, 250] as const;

let writeChain: Promise<void> = Promise.resolve();

function isTransientLockError(err: unknown): boolean {
  const msg = String(err ?? "").toLowerCase();
  return (
    msg.includes("os error 5") ||
    msg.includes("os error 32") ||
    msg.includes("access is denied") ||
    msg.includes("拒绝访问") ||
    msg.includes("being used by another process")
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runWithRetry(op: () => Promise<void>): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      await op();
      return;
    } catch (err) {
      if (attempt >= WRITE_RETRY_DELAYS_MS.length || !isTransientLockError(err)) {
        throw err;
      }
      await delay(WRITE_RETRY_DELAYS_MS[attempt]);
    }
  }
}

/**
 * Serializes all Storage mutations globally so concurrent stores (drive cache,
 * playback progress, OAuth tokens, window placement) never race on Windows
 * `storage.json` atomic rename (`MoveFileExW` -> os error 5).
 */
function enqueueStorageWrite(op: () => Promise<void>): Promise<void> {
  const next = writeChain.then(
    () => runWithRetry(op),
    () => runWithRetry(op),
  );
  writeChain = next.catch(() => {});
  return next;
}

/** Production adapter backed by NSH persistent `Storage` with serialized writes. */
export const nshStorageAdapter: KeyValueStorage = {
  getItem: (key) => Storage.getItem(key),
  setItem: (key, value) => enqueueStorageWrite(() => Storage.setItem(key, value)),
  removeItem: (key) => enqueueStorageWrite(() => Storage.removeItem(key)),
};

/** In-memory `KeyValueStorage` implementation for deterministic unit tests. */
export function createMemoryStorage(
  initial?: Record<string, string>,
): KeyValueStorage & { snapshot(): Record<string, string> } {
  const map = new Map<string, string>(
    initial ? Object.entries(initial) : undefined,
  );
  return {
    async getItem(key: string): Promise<string | null> {
      return map.has(key) ? (map.get(key) ?? null) : null;
    },
    async setItem(key: string, value: string): Promise<void> {
      map.set(key, value);
    },
    async removeItem(key: string): Promise<void> {
      map.delete(key);
    },
    snapshot(): Record<string, string> {
      return Object.fromEntries(map.entries());
    },
  };
}
