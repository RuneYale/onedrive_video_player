/**
 * [INPUT]: depends on batch and signal from "nsh"; depends on SelectedFolder from ../models/playback; depends on KeyValueStorage and nshStorageAdapter from ../services/storageAdapter
 * [OUTPUT]: exports SELECTED_FOLDER_STORAGE_KEY, FolderStore interface, createFolderStore factory, and singleton folderStore
 * [POS]: stores/ reactive persistence for the user-selected OneDrive library root folder (`odvp_selected_folder`)
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { type Accessor, batch, signal } from "nsh";

import type { SelectedFolder } from "../models/playback.ts";
import {
  type KeyValueStorage,
  nshStorageAdapter,
} from "../services/storageAdapter.ts";

// ============================================================================
// Selected Library Root Folder Store
// ============================================================================

export const SELECTED_FOLDER_STORAGE_KEY = "odvp_selected_folder";

export interface FolderStore {
  readonly selectedFolder: Accessor<SelectedFolder | null>;
  readonly loaded: Accessor<boolean>;
  load(): Promise<SelectedFolder | null>;
  select(folder: SelectedFolder): Promise<void>;
  clear(): Promise<void>;
}

export function createFolderStore(
  storage: KeyValueStorage = nshStorageAdapter,
): FolderStore {
  const selectedFolder = signal<SelectedFolder | null>(null);
  const loaded = signal<boolean>(false);
  let mutationGen = 0;
  let writeQueue: Promise<void> = Promise.resolve();

  function enqueueWrite(task: () => Promise<void>): Promise<void> {
    const op = writeQueue.then(async () => {
      try {
        await task();
      } catch {
        // Persistence failure does not leave unhandled rejections or break the queue.
      }
    });
    writeQueue = op;
    return op;
  }

  async function load(): Promise<SelectedFolder | null> {
    const gen = mutationGen;
    try {
      const raw = await storage.getItem(SELECTED_FOLDER_STORAGE_KEY);
      if (gen !== mutationGen) return selectedFolder();
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          const rec = parsed as Record<string, unknown>;
          if (
            typeof rec["id"] === "string" &&
            rec["id"].length > 0 &&
            typeof rec["name"] === "string"
          ) {
            const folder: SelectedFolder = { id: rec["id"], name: rec["name"] };
            batch(() => {
              selectedFolder.set(folder);
              loaded.set(true);
            });
            return folder;
          }
        }
      }
    } catch {
      // Corrupt persisted folder JSON falls back cleanly to unselected.
    }
    if (gen === mutationGen) {
      loaded.set(true);
    }
    return selectedFolder();
  }

  async function select(folder: SelectedFolder): Promise<void> {
    mutationGen++;
    const normalized: SelectedFolder = { id: folder.id, name: folder.name };
    batch(() => {
      selectedFolder.set(normalized);
      loaded.set(true);
    });
    await enqueueWrite(() =>
      storage.setItem(
        SELECTED_FOLDER_STORAGE_KEY,
        JSON.stringify(normalized),
      ),
    );
  }

  async function clear(): Promise<void> {
    mutationGen++;
    batch(() => {
      selectedFolder.set(null);
      loaded.set(true);
    });
    await enqueueWrite(() => storage.removeItem(SELECTED_FOLDER_STORAGE_KEY));
  }

  return {
    selectedFolder,
    loaded,
    load,
    select,
    clear,
  };
}

export const folderStore: FolderStore = createFolderStore();
