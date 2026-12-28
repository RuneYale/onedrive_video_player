/**
 * [INPUT]: depends on batch, computed, signal from "nsh"; depends on DriveFolder, DriveItem, DriveSnapshot, AppError, toAppError from ../models; depends on GraphService and graphService from ../services/graphService
 * [OUTPUT]: exports DRIVE_CACHE_MAX_FOLDERS, DriveStore interface, createDriveStore factory, and singleton driveStore
 * [POS]: stores/ OneDrive directory navigation stack and 30-folder LRU cache for instant back/re-entry rendering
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

// ============================================================================
// Drive Navigation Stack & 30-Folder LRU Cache Store
// ============================================================================

export const DRIVE_CACHE_MAX_FOLDERS = 30;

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

  openRoot(folder: DriveFolder): Promise<void>;
  openFolder(folder: DriveItem | DriveFolder): Promise<void>;
  goBack(): Promise<void>;
  jumpTo(stackIndex: number): Promise<void>;
  refresh(): Promise<void>;
  listFolderOnce(folderId: string): Promise<DriveItem[]>;
  getCachedListing(folderId: string): DriveItem[] | undefined;
  reset(): void;
}

export function createDriveStore(graph: GraphService = graphService): DriveStore {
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

  /** Insertion-ordered Map serving as an O(1) 30-folder LRU cache. */
  const cache = new Map<string, DriveItem[]>();
  let loadGen = 0;

  function remember(folderId: string, listing: DriveItem[]): void {
    cache.delete(folderId);
    cache.set(folderId, listing);
    if (cache.size > DRIVE_CACHE_MAX_FOLDERS) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) {
        cache.delete(oldestKey);
      }
    }
  }

  function touchCache(folderId: string): DriveItem[] | undefined {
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

  async function enter(nextStack: DriveSnapshot[]): Promise<void> {
    if (nextStack.length === 0) return;
    const target = nextStack[nextStack.length - 1];
    const gen = ++loadGen;

    batch(() => {
      stack.set(nextStack);
      loading.set(true);
      error.set(null);
    });

    try {
      const fetched = await graph.listChildren(target.folder.id);
      if (gen !== loadGen) return;
      remember(target.folder.id, fetched);
      batch(() => {
        stack.set(replaceLast(nextStack, fetched));
        loading.set(false);
        error.set(null);
      });
    } catch (err) {
      if (gen !== loadGen) return;
      // Preserve previously painted items so a transient failure never blanks the screen.
      batch(() => {
        stack.set(nextStack);
        loading.set(false);
        error.set(toAppError(err));
      });
    }
  }

  async function openRoot(folder: DriveFolder): Promise<void> {
    cache.clear();
    await enter([{ folder: { id: folder.id, name: folder.name }, items: [] }]);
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
    const snapshot: DriveSnapshot = { folder, items: cached ?? [] };
    await enter([...stack(), snapshot]);
  }

  async function goBack(): Promise<void> {
    const current = stack();
    if (current.length <= 1) return;
    const nextStack = current.slice(0, current.length - 1);
    const target = nextStack[nextStack.length - 1];
    const cached = touchCache(target.folder.id);
    await enter(cached ? replaceLast(nextStack, cached) : nextStack);
  }

  async function jumpTo(stackIndex: number): Promise<void> {
    const current = stack();
    if (stackIndex < 0 || stackIndex >= current.length - 1) return;
    const nextStack = current.slice(0, stackIndex + 1);
    const target = nextStack[nextStack.length - 1];
    const cached = touchCache(target.folder.id);
    await enter(cached ? replaceLast(nextStack, cached) : nextStack);
  }

  async function refresh(): Promise<void> {
    const current = stack();
    if (current.length === 0) return;
    await enter(current);
  }

  /**
   * Lists a folder once without mutating the browser navigation stack
   * (used by folder picker dialogs and external subtitle discovery from Recent).
   */
  async function listFolderOnce(folderId: string): Promise<DriveItem[]> {
    const fetched = await graph.listChildren(folderId);
    remember(folderId, fetched);
    return fetched;
  }

  function getCachedListing(folderId: string): DriveItem[] | undefined {
    return cache.get(folderId);
  }

  function reset(): void {
    loadGen++;
    cache.clear();
    batch(() => {
      stack.set([]);
      loading.set(false);
      error.set(null);
    });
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
    openRoot,
    openFolder,
    goBack,
    jumpTo,
    refresh,
    listFolderOnce,
    getCachedListing,
    reset,
  };
}

export const driveStore: DriveStore = createDriveStore();
