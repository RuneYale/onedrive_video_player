/**
 * [INPUT]: depends on cleanup, effect, signal from nsh
 * [OUTPUT]: exports createControlsAutoHide controller managing auto-hide timer, manual hide cooldown, and pin state
 * [POS]: shared overlay visibility state machine in src/player/, used by PlayerPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { cleanup, effect, signal } from "nsh";

export interface ControlsAutoHideOptions {
  autoHideMs: number;
  isPinned: () => boolean;
  onWakeSync?: () => void;
  cooldownMs?: number;
}

export function createControlsAutoHide(options: ControlsAutoHideOptions) {
  const visible = signal(true);
  const cooldownMs = options.cooldownMs ?? 400;

  let alive = true;
  let lastWakeAt = 0;
  let suppressWakeUntil = 0;
  let hideTimer: number | undefined;

  function clearHideTimer() {
    if (hideTimer !== undefined) {
      clearTimeout(hideTimer);
      hideTimer = undefined;
    }
  }

  function scheduleHide() {
    clearHideTimer();
    if (options.isPinned()) return;
    hideTimer = setTimeout(() => {
      hideTimer = undefined;
      if (!options.isPinned()) visible.set(false);
    }, options.autoHideMs);
  }

  function wake() {
    if (Date.now() < suppressWakeUntil) return;
    options.onWakeSync?.();
    if (!visible()) visible.set(true);
    scheduleHide();
  }

  function hideNow(resetTransient?: () => void) {
    clearHideTimer();
    resetTransient?.();
    suppressWakeUntil = Date.now() + cooldownMs;
    visible.set(false);
  }

  function toggle(resetTransient?: () => void) {
    if (visible()) {
      hideNow(resetTransient);
    } else {
      suppressWakeUntil = 0;
      wake();
    }
  }

  function onMouseMove() {
    const now = Date.now();
    if (now < suppressWakeUntil) return;
    if (visible() && now - lastWakeAt < 200) return;
    lastWakeAt = now;
    wake();
  }

  function onMouseLeave(resetHover?: () => void) {
    resetHover?.();
    if (options.isPinned()) return;
    clearHideTimer();
    visible.set(false);
  }

  effect(() => {
    const pinned = options.isPinned();
    // Defer visible signal write past the effect flush.
    void Promise.resolve().then(() => {
      if (!alive) return;
      if (pinned) {
        if (Date.now() < suppressWakeUntil) return;
        if (!visible()) visible.set(true);
        clearHideTimer();
      } else if (visible()) {
        scheduleHide();
      }
    });
  });

  cleanup(() => {
    alive = false;
    clearHideTimer();
  });

  return {
    visible,
    wake,
    hideNow,
    toggle,
    onMouseMove,
    onMouseLeave,
  };
}
