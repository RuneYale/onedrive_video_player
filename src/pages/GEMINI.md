# pages/
> L2 | Parent: ../GEMINI.md

Member list
- `LoginPage.tsx`: Two-column Smartisan desktop Microsoft Device Code sign-in screen with language switcher, copy code, open verification URL, polling state, and error recovery.
- `BrowserPage.tsx`: OneDrive video library browser with breadcrumb bar, `Ctrl+F` inline filter, sort controls, adaptive 2-6 column 16:9 thumbnail grid, sortable list table, subtitle badges, resume bars, and context menus.
- `RecentPage.tsx`: Recently played video grid with inline filter, resume progress indicators, single-item delete, and Clear all confirmation dialog.
- `SettingsPage.tsx`: Segmented Smartisan desktop settings workspace (`常规 / 字幕样式 / 关于`) with compact account card, consolidated library & language controls, two-column shortcut grid, dedicated side-by-side `SubtitleStyleStudio`, and `MpvRuntime.probe()` diagnostics.
- `PlayerPage.tsx`: Full playback state machine integrating `MpvVideoView`, `PlayerOverlays`, expired-URL recovery, 30s/exit/95% progress persistence, subtitle auto-load & preferences, 3s HUD auto-hide, desktop shortcuts, mouse gestures, and `MediaSession`.
- `DesktopShell.tsx`: Authenticated desktop frame with collapsible 228px/68px sidebar, `Ctrl+1/2/3` tab routing, library root selector, account footer, and `WindowPlacement` persistence.

[PROTOCOL]: Update this header on change, then check GEMINI.md
