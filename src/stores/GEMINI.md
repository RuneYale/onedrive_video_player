# src/stores/
> L2 | Parent: ../GEMINI.md

Member list
authStore.ts: NSH signal-backed OAuth lifecycle store (`phase`, `tokens`, `profile`, `deviceCode`, `error`) with generation-guarded device-code polling, silent refresh sync, session-expiry drop handling, and cross-store reset hook
desktopUiStore.ts: Persistent desktop browser UI preferences (`odvp_desktop_ui`: `viewMode`, `sortField`, `sortAscending`, `sidebarCollapsed`)
driveStore.ts: OneDrive directory navigation stack (`DriveSnapshot[]`) with 30-folder LRU cache, persistent disk SWR cache (`odvp_drive_cache_v1`), 30s freshness skip, in-flight coalescing, and `prefetchFolder`
folderStore.ts: Persistent selected library root folder (`odvp_selected_folder`)
index.ts: Barrel re-export for all store factories and singletons
localeStore.ts: Persistent UI display language store (`odvp_locale`: `"zh-CN" | "en"`) with system locale default and serialized writes
playbackStore.ts: Reactive in-memory progress map, `updatedAt`-descending `recentItems` feed, and per-video subtitle preference bridge
subtitleStyleStore.ts: Live-preview subtitle style store (`odvp_subtitle_style`) with 400ms debounced writes

[PROTOCOL]: Update this header on change, then check GEMINI.md
