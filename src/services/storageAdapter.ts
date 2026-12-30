/**
 * [INPUT]: depends on Storage from "nsh" and getNativeKvStore from ./nativeBridge
 * [OUTPUT]: exports KeyValueStorage interface, nshStorageAdapter (backed by native KvStore on Windows with Storage fallback), and createMemoryStorage test helper
 * [POS]: services/ single persistence boundary decoupling storage-backed services and stores from NSH Storage; routes writes to odvp-native KvStore to avoid nsh-engine 0.11.1 Windows rename-while-open os error 5
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Storage } from "nsh";
import { getNativeKvStore } from "./nativeBridge";

export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

let writeChain: Promise<void> = Promise.resolve();

function enqueueStorageWrite(op: () => Promise<void>): Promise<void> {
  const next = writeChain.then(op, op);
  writeChain = next.catch(() => {});
  return next;
}

/**
 * Production storage adapter preferring `odvp-native` `KvStore` (which closes
 * the temp file handle before renaming on Windows) and falling back to NSH
 * `Storage` when the native module is unavailable.
 */
export const nshStorageAdapter: KeyValueStorage = {
  async getItem(key: string): Promise<string | null> {
    const kv = await getNativeKvStore();
    if (kv) return kv.getItem(key);
    return Storage.getItem(key);
  },
  setItem(key: string, value: string): Promise<void> {
    return enqueueStorageWrite(async () => {
      const kv = await getNativeKvStore();
      if (kv) {
        if (!kv.setItem(key, value)) {
          throw new Error(`KvStore.setItem failed for key "${key}"`);
        }
        return;
      }
      await Storage.setItem(key, value);
    });
  },
  removeItem(key: string): Promise<void> {
    return enqueueStorageWrite(async () => {
      const kv = await getNativeKvStore();
      if (kv) {
        if (!kv.removeItem(key)) {
          throw new Error(`KvStore.removeItem failed for key "${key}"`);
        }
        return;
      }
      await Storage.removeItem(key);
    });
  },
};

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
