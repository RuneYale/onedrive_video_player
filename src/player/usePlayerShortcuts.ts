/**
 * [INPUT]: depends on MediaSession, effect, cleanup, keymap from nsh
 * [OUTPUT]: exports bindPlayerShortcutsAndMediaSession helper wiring desktop player hotkeys and OS MediaSession transport controls
 * [POS]: keyboard and system media integration helper in src/player/, invoked once inside PlayerPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { MediaSession, cleanup, effect, keymap } from "nsh";

let mediaSessionOwnerSeq = 0;
let activeMediaSessionOwner = 0;

export interface PlayerInputHandlers {
  playing: () => boolean;
  isFocused?: () => boolean;
  isModalOpen?: () => boolean;
  onTogglePlay: () => void;
  onSeekBy: (deltaSeconds: number) => void;
  onStepVolume: (deltaPercent: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onCycleSubtitle: () => void;
  onToggleControls?: () => void;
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

  const guard = (fn: () => void) => () => {
    if (handlers.isFocused && !handlers.isFocused()) return;
    if (handlers.isModalOpen?.()) return;
    fn();
  };

  keymap.bind("space", guard(handlers.onTogglePlay), keyOpts);
  keymap.bind("k", guard(handlers.onTogglePlay), keyOpts);
  keymap.bind("left", guard(() => handlers.onSeekBy(-5)), keyOpts);
  keymap.bind("right", guard(() => handlers.onSeekBy(5)), keyOpts);
  keymap.bind("j", guard(() => handlers.onSeekBy(-10)), keyOpts);
  keymap.bind("l", guard(() => handlers.onSeekBy(10)), keyOpts);
  keymap.bind("up", guard(() => handlers.onStepVolume(5)), keyOpts);
  keymap.bind("down", guard(() => handlers.onStepVolume(-5)), keyOpts);
  keymap.bind("m", guard(handlers.onToggleMute), keyOpts);
  keymap.bind("f", guard(handlers.onToggleFullscreen), keyOpts);
  keymap.bind("c", guard(handlers.onCycleSubtitle), keyOpts);
  if (handlers.onToggleControls) {
    keymap.bind("h", guard(handlers.onToggleControls), keyOpts);
  }
  keymap.bind("[", guard(() => handlers.onStepRate(-1)), keyOpts);
  keymap.bind("]", guard(() => handlers.onStepRate(1)), keyOpts);
  keymap.bind(
    "escape",
    () => {
      if (handlers.isFocused && !handlers.isFocused()) return;
      handlers.onEscape();
    },
    { when: "always" },
  );

  const ownerId = ++mediaSessionOwnerSeq;

  const claimMediaSession = () => {
    activeMediaSessionOwner = ownerId;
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
  };

  claimMediaSession();

  effect(() => {
    const isPlaying = handlers.playing();
    const focused = handlers.isFocused ? handlers.isFocused() : true;
    if (focused) {
      claimMediaSession();
    }
    if (activeMediaSessionOwner !== ownerId) return;
    try {
      MediaSession.playbackState = isPlaying ? "playing" : "paused";
    } catch {
      // Ignore if MediaSession capability is not granted
    }
  });

  cleanup(() => {
    if (activeMediaSessionOwner !== ownerId) return;
    activeMediaSessionOwner = 0;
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
