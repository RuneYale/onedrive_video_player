# lib/pages/player/
> L2 | Parent: ../GEMINI.md

Member list
choice_dialog.dart: Smartisan modal choice picker for mobile subtitle and audio selection
desktop_player_popovers.dart: desktop player shared state container (DesktopPlayerUiState, requestControlsFocus) and dark translucent speed, track, and playlist overlays
player_chrome.dart: mobile player top bar, speed badge pill, pointer-safe lock overlay, buffered seek bar, time label, and volume card
player_gesture_helpers.dart: Android MethodChannel adapters (AndroidBrightnessHelper, AndroidVolumeHelper, createPlatformGestureHelpers) wiring MainActivity brightness/volume channels
player_mpv_helpers.dart: low-level libmpv property/HDR/ASS defaults, SubtitleStyle mapper, and Flutter SubtitleViewConfiguration builder
player_playback_utils.dart: pure seek clamping, speed stepping, shortcut key mapper, subtitle choice/track resolvers, and shared seekAndPlayWithTimeout helper
subtitle_choices.dart: pure subtitle and audio choice grouping model (off, auto, embedded, external, audio)

[PROTOCOL]: Update this header on change, then check GEMINI.md
