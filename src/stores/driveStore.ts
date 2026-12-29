/**
 * [INPUT]: depends on batch, computed, signal from "nsh"; depends on DriveFolder, DriveItem, DriveSnapshot, AppError, toAppError from ../models; depends on GraphService and graphService from ../services/graphService; depends on KeyValueStorage and nshStorageAdapter from ../services/storageAdapter
 * [OUTPUT]: exports DRIVE_CACHE_MAX_FOLDERS, DRIVE_CACHE_STORAGE_KEY, DRIVE_DISK_CACHE_MAX_FOLDERS, DRIVE_FRESH_TTL_MS, DriveStore interface, createDriveStore factory, and singleton driveStore
 * [POS]: stores/ OneDrive directory navigation stack with 30-folder LRU cache, persistent disk SWR cache (`odvp_drive_cache_v1`), 30s freshness skip, in-flight request coalescing, and hover prefetch
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { type Accessor, batch, computed, signal } from "nsh";

import type {
  DriveFolder,
  DriveItem,
  DriveSnapshot,
} from "../models/drive.ts";
import { type AppError, toAppError } from "../models/errors.ts";
import { GraphService, graphService } from "../services/graphService.ts";
import {
  type KeyValueStorage,
  nshStorageAdapter,
} from "../services/storageAdapter.ts";

// ============================================================================
// Drive Navigation Stack, 30-Folder LRU & Persistent SWR Cache Store
// ============================================================================

export const DRIVE_CACHE_MAX_FOLDERS = 30;
export const DRIVE_CACHE_STORAGE_KEY = "odvp_drive_cache_v1";
export const DRIVE_DISK_CACHE_MAX_FOLDERS = 10;
export const DRIVE_FRESH_TTL_MS = 30_000;

interface CacheEntry {
  items: DriveItem[];
  /** Epoch ms when fetched from network (`0` for disk-hydrated SWR entries). */
  fetchedAt: number;
}

interface PersistedDriveCache {
  v: 1;
  folders: Record<string, DriveItem[]>;
}

/** Strips ephemeral pre-signed URLs before persisting folder metadata to disk. */
function stripEphemeralFields(items: readonly DriveItem[]): DriveItem[] {
  return items.map((item) => ({
    id: item.id,
    name: item.name,
    isFolder: item.isFolder,
    ...(item.size !== undefined ? { size: item.size } : {}),
    ...(item.parentId !== undefined ? { parentId: item.parentId } : {}),
    ...(item.lastModified !== undefined
      ? { lastModified: item.lastModified }
      : {}),
  }));
}

export interface DriveStore {
  readonly stack: Accessor<DriveSnapshot[]>;
  readonly loading: Accessor<boolean>;
  readonly error: Accessor<AppError | null>;
  readonly currentSnapshot: Accessor<DriveSnapshot | null>;
  readonly currentFolder: Accessor<DriveFolder | null>;
  readonly items: Accessor<DriveItem[]>;
  readonly canGoBack: Accessor<boolean>;
  readonly isReady: Accessor<boolean>;
  readonly refreshing: Accessor<boolean>;
  readonly coldLoading: Accessor<boolean>;

  hydrateCache(): Promise<void>;
  openRoot(folder: DriveFolder): Promise<void>;
  openFolder(folder: DriveItem | DriveFolder): Promise<void>;
  goBack(): Promise<void>;
  jumpTo(stackIndex: number): Promise<void>;
  refresh(): Promise<void>;
  listFolderOnce(folderId: string): Promise<DriveItem[]>;
  prefetchFolder(folderId: string): void;
  getCachedListing(folderId: string): DriveItem[] | undefined;
  reset(): void;
}

export function createDriveStore(
  graph: GraphService = graphService,
  storage?: KeyValueStorage,
  nowFn: () => number = () => Date.now(),
): DriveStore {
  const stack = signal<DriveSnapshot[]>([]);
  const loading = signal<boolean>(false);
  const error = signal<AppError | null>(null);

  const currentSnapshot = computed<DriveSnapshot | null>(() => {
    const s = stack();
    return s.length > 0 ? s[s.length - 1] : null;
  });
  const currentFolder = computed<DriveFolder | null>(
    () => currentSnapshot()?.folder ?? null,
  );
  const items = computed<DriveItem[]>(() => currentSnapshot()?.items ?? []);
  const canGoBack = computed<boolean>(() => stack().length > 1);
  const isReady = computed<boolean>(() => stack().length > 0);
  const refreshing = computed<boolean>(() => loading() && items().length > 0);
  const coldLoading = computed<boolean>(() => loading() && items().length === 0);

  /** Insertion-ordered Map serving as an O(1) 30-folder LRU cache with freshness timestamps. */
  const cache = new Map<string, CacheEntry>();
  /** Coalesces concurrent `listChildren` requests for the same folder ID. */
  const inflightListings = new Map<string, Promise<DriveItem[]>>();
  let loadGen = 0;
  let diskWriteQueue: Promise<void> = Promise.resolve();

  function isFresh(entry: CacheEntry): boolean {
    return entry.fetchedAt > 0 && nowFn() - entry.fetchedAt < DRIVE_FRESH_TTL_MS;
  }

  function scheduleDiskPersist(): void {
    if (!storage) return;
    const keys = Array.from(cache.keys());
    const recentKeys = keys.slice(
      Math.max(0, keys.length - DRIVE_DISK_CACHE_MAX_FOLDERS),
    );
    const folders: Record<string, DriveItem[]> = {};
    for (const k of recentKeys) {
      const entry = cache.get(k);
      if (entry) {
        folders[k] = stripEphemeralFields(entry.items);
      }
    }
    const payload: PersistedDriveCache = { v: 1, folders };
    diskWriteQueue = diskWriteQueue.then(async () => {
      try {
        await storage.setItem(DRIVE_CACHE_STORAGE_KEY, JSON.stringify(payload));
      } catch {
        // Disk cache write failure never blocks folder browsing.
      }
    });
  }

  function remember(
    folderId: string,
    listing: DriveItem[],
    fetchedAt: number = nowFn(),
    persistToDisk = true,
  ): void {
    cache.delete(folderId);
    cache.set(folderId, { items: listing, fetchedAt });
    if (cache.size > DRIVE_CACHE_MAX_FOLDERS) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
      }
    }
    if (persistToDisk) {
      scheduleDiskPersist();
    }
  }

  function touchCache(folderId: string): CacheEntry | undefined {
    const hit = cache.get(folderId);
    if (!hit) return undefined;
    cache.delete(folderId);
    cache.set(folderId, hit);
    return hit;
  }

  function replaceLast(
    snapshots: DriveSnapshot[],
    nextItems: DriveItem[],
  ): DriveSnapshot[] {
    if (snapshots.length === 0) return snapshots;
    const last = snapshots[snapshots.length - 1];
    return [
      ...snapshots.slice(0, snapshots.length - 1),
      { folder: last.folder, items: nextItems },
    ];
  }

  function fetchFolderCoalesced(folderId: string): Promise<DriveItem[]> {
    const existing = inflightListings.get(folderId);
    if (existing) return existing;

    const promise = graph
      .listChildren(folderId)
      .then((fetched) => {
        remember(folderId, fetched, nowFn(), true);
        return fetched;
      })
      .finally(() => {
        if (inflightListings.get(folderId) === promise) {
          inflightListings.delete(folderId);
        }
      });

    inflightListings.set(folderId, promise);
    return promise;
  }

  async function hydrateCache(): Promise<void> {
    if (!storage) return;
    try {
      const raw = await storage.getItem(DRIVE_CACHE_STORAGE_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return;
      const obj = parsed as Record<string, unknown>;
      if (
        obj["v"] !== 1 ||
        !obj["folders"] ||
        typeof obj["folders"] !== "object" ||
        Array.isArray(obj["folders"])
      ) {
        return;
      }
      const folders = obj["folders"] as Record<string, unknown>;
      for (const [folderId, rawList] of Object.entries(folders)) {
        if (!Array.isArray(rawList)) continue;
        // Never overwrite a fresh network listing already in memory.
        const existing = cache.get(folderId);
        if (existing && existing.fetchedAt > 0) continue;
        const validItems: DriveItem[] = [];
        for (const entry of rawList) {
          if (entry && typeof entry === "object") {
            const rec = entry as Record<string, unknown>;
            if (
              typeof rec["id"] === "string" &&
              typeof rec["name"] === "string" &&
              typeof rec["isFolder"] === "boolean"
            ) {
              validItems.push({
                id: rec["id"],
                name: rec["name"],
                isFolder: rec["isFolder"],
                ...(typeof rec["size"] === "number" ? { size: rec["size"] } : {}),
                ...(typeof rec["parentId"] === "string"
                  ? { parentId: rec["parentId"] }
                  : {}),
                ...(typeof rec["lastModified"] === "string"
                  ? { lastModified: rec["lastModified"] }
                  : {}),
              });
            }
          }
        }
        remember(folderId, validItems, 0, false);
      }
    } catch {
      // Corrupt disk cache falls back cleanly to cold network load.
    }
  }

  async function enter(
    nextStack: DriveSnapshot[],
    forceRefresh: boolean,
  ): Promise<void> {
    if (nextStack.length === 0) return;
    const target = nextStack[nextStack.length - 1];
    const hit = touchCache(target.folder.id);

    if (!forceRefresh && hit && isFresh(hit)) {
      loadGen++;
      batch(() => {
        stack.set(replaceLast(nextStack, hit.items));
        loading.set(false);
        error.set(null);
      });
      return;
    }

    const seededStack = hit ? replaceLast(nextStack, hit.items) : nextStack;
    const gen = ++loadGen;

    batch(() => {
      stack.set(seededStack);
      loading.set(true);
      error.set(null);
    });

    try {
      const fetched = await fetchFolderCoalesced(target.folder.id);
      if (gen !== loadGen) return;
      batch(() => {
        stack.set(replaceLast(seededStack, fetched));
        loading.set(false);
        error.set(null);
      });
    } catch (err) {
      if (gen !== loadGen) return;
      // Preserve previously painted items so a transient failure never blanks the screen.
      batch(() => {
        stack.set(seededStack);
        loading.set(false);
        error.set(toAppError(err));
      });
    }
  }

  async function openRoot(folder: DriveFolder): Promise<void> {
    const cached = touchCache(folder.id);
    await enter(
      [
        {
          folder: { id: folder.id, name: folder.name },
          items: cached?.items ?? [],
        },
      ],
      false,
    );
  }

  async function openFolder(target: DriveItem | DriveFolder): Promise<void> {
    const currentTop = currentFolder();
    if (currentTop && currentTop.id === target.id) {
      if (!loading()) {
        await refresh();
      }
      return;
    }
    const folder: DriveFolder = { id: target.id, name: target.name };
    const cached = touchCache(folder.id);
    const snapshot: DriveSnapshot = { folder, items: cached?.items ?? [] };
    await enter([...stack(), snapshot], false);
  }

  async function goBack(): Promise<void> {
    const current = stack();
    if (current.length <= 1) return;
    const nextStack = current.slice(0, current.length - 1);
    const target = nextStack[nextStack.length - 1];
    const cached = touchCache(target.folder.id);
    await enter(cached ? replaceLast(nextStack, cached.items) : nextStack, false);
  }

  async function jumpTo(stackIndex: number): Promise<void> {
    const current = stack();
    if (stackIndex < 0 || stackIndex >= current.length - 1) return;
    const nextStack = current.slice(0, stackIndex + 1);
    const target = nextStack[nextStack.length - 1];
    const cached = touchCache(target.folder.id);
    await enter(cached ? replaceLast(nextStack, cached.items) : nextStack, false);
  }

  async function refresh(): Promise<void> {
    const current = stack();
    if (current.length === 0) return;
    await enter(current, true);
  }

  /**
   * Lists a folder once without mutating the browser navigation stack
   * (used by folder picker dialogs and external subtitle discovery from Recent).
   * Returns immediately from cache when fresh (<30s), or coalesces in-flight calls.
   */
  async function listFolderOnce(folderId: string): Promise<DriveItem[]> {
    const hit = touchCache(folderId);
    if (hit && isFresh(hit)) {
      return hit.items;
    }
    return fetchFolderCoalesced(folderId);
  }

  /** Silently warms a subfolder listing in the background (e.g. on card hover). */
  function prefetchFolder(folderId: string): void {
    if (!folderId) return;
    const hit = cache.get(folderId);
    if (hit && isFresh(hit)) return;
    if (inflightListings.has(folderId)) return;
    void fetchFolderCoalesced(folderId).catch(() => {});
  }

  function getCachedListing(folderId: string): DriveItem[] | undefined {
    return cache.get(folderId)?.items;
  }

  function reset(): void {
    loadGen++;
    cache.clear();
    inflightListings.clear();
    batch(() => {
      stack.set([]);
      loading.set(false);
      error.set(null);
    });
    if (storage) {
      diskWriteQueue = diskWriteQueue.then(async () => {
        try {
          await storage.removeItem(DRIVE_CACHE_STORAGE_KEY);
        } catch {
          // Ignore disk cleanup failures on reset.
        }
      });
    }
  }

  return {
    stack,
    loading,
    error,
    currentSnapshot,
    currentFolder,
    items,
    canGoBack,
    isReady,
    refreshing,
    coldLoading,
    hydrateCache,
    openRoot,
    openFolder,
    goBack,
    jumpTo,
    refresh,
    listFolderOnce,
    prefetchFolder,
    getCachedListing,
    reset,
  };
}

export const driveStore: DriveStore = createDriveStore(
  graphService,
  nshStorageAdapter,
);
