/**
 * [INPUT]: depends on MediaSession, effect, cleanup, keymap from nsh
 * [OUTPUT]: exports bindPlayerShortcutsAndMediaSession helper wiring desktop player hotkeys and OS MediaSession transport controls
 * [POS]: keyboard and system media integration helper in src/player/, invoked once inside PlayerPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { MediaSession, cleanup, effect, keymap } from "nsh";

export interface PlayerInputHandlers {
  playing: () => boolean;
  onTogglePlay: () => void;
  onSeekBy: (deltaSeconds: number) => void;
  onStepVolume: (deltaPercent: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onCycleSubtitle: () => void;
  onStepRate: (delta: -1 | 1) => void;
  onEscape: () => void;
  onStop: () => void;
}

export function bindPlayerShortcutsAndMediaSession(
  handlers: PlayerInputHandlers,
): void {
  const keyOpts = {
    when: "notEditing" as const,
    overFocused: "pointer" as const,
  };

  keymap.bind("space", handlers.onTogglePlay, keyOpts);
  keymap.bind("k", handlers.onTogglePlay, keyOpts);
  keymap.bind("left", () => handlers.onSeekBy(-5), keyOpts);
  keymap.bind("right", () => handlers.onSeekBy(5), keyOpts);
  keymap.bind("j", () => handlers.onSeekBy(-10), keyOpts);
  keymap.bind("l", () => handlers.onSeekBy(10), keyOpts);
  keymap.bind("up", () => handlers.onStepVolume(5), keyOpts);
  keymap.bind("down", () => handlers.onStepVolume(-5), keyOpts);
  keymap.bind("m", handlers.onToggleMute, keyOpts);
  keymap.bind("f", handlers.onToggleFullscreen, keyOpts);
  keymap.bind("c", handlers.onCycleSubtitle, keyOpts);
  keymap.bind("[", () => handlers.onStepRate(-1), keyOpts);
  keymap.bind("]", () => handlers.onStepRate(1), keyOpts);
  keymap.bind("escape", handlers.onEscape, { when: "always" });

  effect(() => {
    try {
      MediaSession.playbackState = handlers.playing() ? "playing" : "paused";
    } catch {
      // Ignore if MediaSession capability is not granted
    }
  });

  try {
    MediaSession.setActionHandler("play", () => {
      if (!handlers.playing()) handlers.onTogglePlay();
    });
    MediaSession.setActionHandler("pause", () => {
      if (handlers.playing()) handlers.onTogglePlay();
    });
    MediaSession.setActionHandler("stop", handlers.onStop);
  } catch {
    // Ignore if MediaSession capability is not granted
  }

  cleanup(() => {
    try {
      MediaSession.playbackState = "none";
      MediaSession.metadata = null;
      MediaSession.setActionHandler("play", null);
      MediaSession.setActionHandler("pause", null);
      MediaSession.setActionHandler("stop", null);
    } catch {
      // Ignore
    }
  });
}
