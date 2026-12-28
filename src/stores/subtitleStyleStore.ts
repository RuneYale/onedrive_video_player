/**
 * [INPUT]: depends on signal from "nsh"; depends on SubtitleStyle, DEFAULT_SUBTITLE_STYLE, and normalizeSubtitleStyle from ../models/subtitle; depends on KeyValueStorage and nshStorageAdapter from ../services/storageAdapter
 * [OUTPUT]: exports SUBTITLE_STYLE_STORAGE_KEY, SUBTITLE_STYLE_SAVE_DEBOUNCE_MS, SubtitleStyleStore interface, createSubtitleStyleStore factory, and singleton subtitleStyleStore
 * [POS]: stores/ live-preview reactive subtitle appearance store with 400ms debounced persistence (`odvp_subtitle_style`)
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { type Accessor, signal } from "nsh";

import {
  DEFAULT_SUBTITLE_STYLE,
  normalizeSubtitleStyle,
  type SubtitleStyle,
} from "../models/subtitle.ts";
import {
  type KeyValueStorage,
  nshStorageAdapter,
} from "../services/storageAdapter.ts";

// ============================================================================
// Subtitle Appearance Store (400ms Debounced Persistence)
// ============================================================================

export const SUBTITLE_STYLE_STORAGE_KEY = "odvp_subtitle_style";
export const SUBTITLE_STYLE_SAVE_DEBOUNCE_MS = 400;

export interface SubtitleStyleStore {
  readonly style: Accessor<SubtitleStyle>;
  load(): Promise<SubtitleStyle>;
  update(patch: Partial<SubtitleStyle>): void;
  reset(): Promise<void>;
  flush(): Promise<void>;
  dispose(): void;
}

export function createSubtitleStyleStore(
  storage: KeyValueStorage = nshStorageAdapter,
  debounceMs: number = SUBTITLE_STYLE_SAVE_DEBOUNCE_MS,
): SubtitleStyleStore {
  const style = signal<SubtitleStyle>({ ...DEFAULT_SUBTITLE_STYLE });
  let mutationGen = 0;
  let saveTimer: number | undefined;
  let pendingStyle: SubtitleStyle | null = null;

  function cancelPendingSave(): void {
    if (saveTimer !== undefined) {
      clearTimeout(saveTimer);
      saveTimer = undefined;
    }
    pendingStyle = null;
  }

  async function persist(next: SubtitleStyle): Promise<void> {
    try {
      await storage.setItem(SUBTITLE_STYLE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage failure does not roll back in-memory preview.
    }
  }

  async function load(): Promise<SubtitleStyle> {
    const gen = mutationGen;
    try {
      const raw = await storage.getItem(SUBTITLE_STYLE_STORAGE_KEY);
      if (gen !== mutationGen) return style();
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        const normalized = normalizeSubtitleStyle(parsed);
        style.set(normalized);
        return normalized;
      }
    } catch {
      // Corrupt style JSON falls back to DEFAULT_SUBTITLE_STYLE.
    }
    return style();
  }

  /**
   * Updates `style` synchronously for immediate 60fps preview while debouncing
   * storage writes by 400ms so slider drags do not hammer disk I/O.
   */
  function update(patch: Partial<SubtitleStyle>): void {
    mutationGen++;
    const next = normalizeSubtitleStyle({ ...style(), ...patch });
    style.set(next);
    pendingStyle = next;
    if (saveTimer !== undefined) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(() => {
      saveTimer = undefined;
      const toSave = pendingStyle;
      pendingStyle = null;
      if (toSave) {
        void persist(toSave);
      }
    }, debounceMs);
  }

  async function reset(): Promise<void> {
    mutationGen++;
    cancelPendingSave();
    const defaults: SubtitleStyle = { ...DEFAULT_SUBTITLE_STYLE };
    style.set(defaults);
    await persist(defaults);
  }

  async function flush(): Promise<void> {
    const toSave = pendingStyle;
    cancelPendingSave();
    if (toSave) {
      await persist(toSave);
    }
  }

  function dispose(): void {
    cancelPendingSave();
  }

  return {
    style,
    load,
    update,
    reset,
    flush,
    dispose,
  };
}

export const subtitleStyleStore: SubtitleStyleStore = createSubtitleStyleStore();
