# player/
> L2 | Parent: ../GEMINI.md

Member list
- `MpvVideoView.tsx`: Wraps native component `com.odvp.mpv_video` inside `#0B0B0F` anti-flash stage and exports `createMpvCommands` typed command helper plus event payload types.
- `PlayerSeekBar.tsx`: Interactive buffered seek timeline with pointer drag scrubbing and hover timestamp tooltip.
- `PlayerTrackPopovers.tsx`: Dark translucent (no `backdropFilter`) 8-step playback speed popover (`PLAYBACK_RATES`) and grouped audio/subtitle track picker popover.
- `PlayerPlaylistDrawer.tsx`: Right-docked 300px playlist side drawer showing active episode highlight and watched progress rails.
- `PlayerOverlays.tsx`: Gradient-only (no `backdropFilter`) top/bottom player chrome, volume slider, center HUD/error, composing `PlayerSeekBar`, `PlayerTrackPopovers`, and `PlayerPlaylistDrawer`.
- `playerStreamHelpers.ts`: Playback progress persistence, next-episode URL/subtitle pre-warming (`prefetchDownloadUrl` + `prewarmStreamUrl`), and OS `MediaSession` metadata helpers used by `PlayerPage`.
- `playerSubtitleController.ts`: Stateful subtitle selection, companion font synchronization (`syncCompanionFonts`), preference persistence, and async embedded/external track reconciliation controller consumed by `PlayerPage`.
- `usePlayerShortcuts.ts`: Binds desktop playback hotkeys (`Space/K/←/→/J/L/↑/↓/M/F/C/[/]/Esc`) with modal-open gating and synchronizes OS `MediaSession` transport handlers.

[PROTOCOL]: Update this header on change, then check GEMINI.md
