/**
 * [INPUT]: depends on cleanup from nsh; depends on WindowPlacement and WindowRef from nsh/desktop; depends on nshStorageAdapter from ../services/storageAdapter
 * [OUTPUT]: exports bindWindowPlacement() to restore and persist desktop window bounds via native KvStore
 * [POS]: utils/ shared desktop window placement helper used by DesktopShell and PlayerPage; replaces NSH <Window restoreBounds> to avoid Windows storage.json os error 5
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { cleanup } from "nsh";
import type { WindowPlacement, WindowRef } from "nsh/desktop";
import { nshStorageAdapter } from "../services/storageAdapter";

const BOUNDS_DEBOUNCE_MS = 350;

/**
 * Restores a desktop window's saved placement on mount and persists subsequent
 * bounds/mode/close changes through `nshStorageAdapter` (native `KvStore`),
 * avoiding NSH's built-in `restoreBounds` writes to `storage.json`.
 */
export function bindWindowPlacement(win: WindowRef | null, storageKey: string): void {
  if (!win || !storageKey) return;
  const activeWin = win;

  void nshStorageAdapter
    .getItem(storageKey)
    .then((raw) => {
      if (!raw) return;
      const parsed = JSON.parse(raw) as WindowPlacement;
      if (parsed && parsed.bounds && parsed.bounds.size) {
        activeWin.setPlacement(parsed);
      }
    })
    .catch(() => {});

  let saveTimer: number | undefined;
  const persistPlacement = () => {
    const state = activeWin.state();
    if (!state?.placement) return;
    void nshStorageAdapter
      .setItem(storageKey, JSON.stringify(state.placement))
      .catch(() => {});
  };

  const schedulePersist = () => {
    if (saveTimer !== undefined) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = undefined;
      persistPlacement();
    }, BOUNDS_DEBOUNCE_MS);
  };

  const offBounds = activeWin.on("boundsChange", schedulePersist);
  const offMode = activeWin.on("modeChange", persistPlacement);
  const offClose = activeWin.on("closePress", persistPlacement);

  cleanup(() => {
    if (saveTimer !== undefined) clearTimeout(saveTimer);
    offBounds();
    offMode();
    offClose();
  });
}
