/**
 * [INPUT]: depends on batch, computed, signal from "nsh"; depends on SortField and ViewMode from ../models/drive; depends on KeyValueStorage and nshStorageAdapter from ../services/storageAdapter
 * [OUTPUT]: exports DESKTOP_UI_STORAGE_KEY, DesktopUiState, DEFAULT_DESKTOP_UI_STATE, DesktopUiStore interface, createDesktopUiStore factory, and singleton desktopUiStore
 * [POS]: stores/ persistent desktop browser UI preferences (`odvp_desktop_ui`: viewMode, sortField, sortAscending, sidebarCollapsed)
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { type Accessor, batch, computed, signal } from "nsh";

import type { SortField, ViewMode } from "../models/drive.ts";
import {
  type KeyValueStorage,
  nshStorageAdapter,
} from "../services/storageAdapter.ts";

// ============================================================================
// Desktop UI Preference Model & Store
// ============================================================================

export const DESKTOP_UI_STORAGE_KEY = "odvp_desktop_ui";

export interface DesktopUiState {
  viewMode: ViewMode;
  sortField: SortField;
  sortAscending: boolean;
  sidebarCollapsed: boolean;
}

export const DEFAULT_DESKTOP_UI_STATE: Readonly<DesktopUiState> = {
  viewMode: "grid",
  sortField: "name",
  sortAscending: true,
  sidebarCollapsed: false,
};

function isViewMode(value: unknown): value is ViewMode {
  return value === "grid" || value === "list";
}

function isSortField(value: unknown): value is SortField {
  return value === "name" || value === "size" || value === "modified";
}

function normalizeDesktopUiState(raw: unknown): DesktopUiState {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_DESKTOP_UI_STATE };
  }
  const map = raw as Record<string, unknown>;
  return {
    viewMode: isViewMode(map["viewMode"])
      ? map["viewMode"]
      : DEFAULT_DESKTOP_UI_STATE.viewMode,
    sortField: isSortField(map["sortField"])
      ? map["sortField"]
      : DEFAULT_DESKTOP_UI_STATE.sortField,
    sortAscending:
      typeof map["sortAscending"] === "boolean"
        ? map["sortAscending"]
        : DEFAULT_DESKTOP_UI_STATE.sortAscending,
    sidebarCollapsed:
      typeof map["sidebarCollapsed"] === "boolean"
        ? map["sidebarCollapsed"]
        : DEFAULT_DESKTOP_UI_STATE.sidebarCollapsed,
  };
}

export interface DesktopUiStore {
  readonly state: Accessor<DesktopUiState>;
  readonly viewMode: Accessor<ViewMode>;
  readonly sortField: Accessor<SortField>;
  readonly sortAscending: Accessor<boolean>;
  readonly sidebarCollapsed: Accessor<boolean>;

  load(): Promise<DesktopUiState>;
  setViewMode(mode: ViewMode): Promise<void>;
  /** Switches sort field; clicking the active field flips ascending/descending. */
  setSort(field: SortField): Promise<void>;
  setSortAscending(ascending: boolean): Promise<void>;
  toggleSidebar(): Promise<void>;
  setSidebarCollapsed(collapsed: boolean): Promise<void>;
}

export function createDesktopUiStore(
  storage: KeyValueStorage = nshStorageAdapter,
): DesktopUiStore {
  const state = signal<DesktopUiState>({ ...DEFAULT_DESKTOP_UI_STATE });

  const viewMode = computed(() => state().viewMode);
  const sortField = computed(() => state().sortField);
  const sortAscending = computed(() => state().sortAscending);
  const sidebarCollapsed = computed(() => state().sidebarCollapsed);

  let mutationGen = 0;
  let writeQueue: Promise<void> = Promise.resolve();

  function persist(next: DesktopUiState): Promise<void> {
    const op = writeQueue.then(async () => {
      try {
        await storage.setItem(DESKTOP_UI_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Persistence failure never blocks in-memory preference toggles.
      }
    });
    writeQueue = op;
    return op;
  }

  async function load(): Promise<DesktopUiState> {
    const gen = mutationGen;
    try {
      const raw = await storage.getItem(DESKTOP_UI_STORAGE_KEY);
      if (gen !== mutationGen) return state();
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        const normalized = normalizeDesktopUiState(parsed);
        state.set(normalized);
        return normalized;
      }
    } catch {
      // Corrupt persisted JSON falls back cleanly to defaults.
    }
    return state();
  }

  async function setViewMode(mode: ViewMode): Promise<void> {
    if (state().viewMode === mode) return;
    mutationGen++;
    const next: DesktopUiState = { ...state(), viewMode: mode };
    state.set(next);
    await persist(next);
  }

  async function setSort(field: SortField): Promise<void> {
    mutationGen++;
    const current = state();
    const nextAscending =
      current.sortField === field ? !current.sortAscending : field === "name";
    const next: DesktopUiState = {
      ...current,
      sortField: field,
      sortAscending: nextAscending,
    };
    batch(() => {
      state.set(next);
    });
    await persist(next);
  }

  async function setSortAscending(ascending: boolean): Promise<void> {
    if (state().sortAscending === ascending) return;
    mutationGen++;
    const next: DesktopUiState = { ...state(), sortAscending: ascending };
    state.set(next);
    await persist(next);
  }

  async function toggleSidebar(): Promise<void> {
    mutationGen++;
    const current = state();
    const next: DesktopUiState = {
      ...current,
      sidebarCollapsed: !current.sidebarCollapsed,
    };
    state.set(next);
    await persist(next);
  }

  async function setSidebarCollapsed(collapsed: boolean): Promise<void> {
    if (state().sidebarCollapsed === collapsed) return;
    mutationGen++;
    const next: DesktopUiState = { ...state(), sidebarCollapsed: collapsed };
    state.set(next);
    await persist(next);
  }

  return {
    state,
    viewMode,
    sortField,
    sortAscending,
    sidebarCollapsed,
    load,
    setViewMode,
    setSort,
    setSortAscending,
    toggleSidebar,
    setSidebarCollapsed,
  };
}

export const desktopUiStore: DesktopUiStore = createDesktopUiStore();
