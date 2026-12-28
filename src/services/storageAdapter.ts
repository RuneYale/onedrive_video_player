/**
 * [INPUT]: depends on Storage from "nsh"
 * [OUTPUT]: exports KeyValueStorage interface, nshStorageAdapter, and createMemoryStorage test helper
 * [POS]: services/ thin persistence boundary decoupling storage-backed services and stores from NSH Storage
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

/** Production adapter backed directly by NSH persistent `Storage`. */
export const nshStorageAdapter: KeyValueStorage = {
  getItem: (key) => Storage.getItem(key),
  setItem: (key, value) => Storage.setItem(key, value),
  removeItem: (key) => Storage.removeItem(key),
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
