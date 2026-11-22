# lib/providers/
> L2 | Parent: ../GEMINI.md

Member list
auth_provider.dart: Riverpod auth state machine, device-code polling and session expiry listener, AuthNotifier/authProvider
desktop_ui_provider.dart: persistent desktop browser preferences (viewMode, sortField, sortAscending, sidebarCollapsed) in SharedPreferences key odvp_desktop_ui
drive_provider.dart: OneDrive folder navigation stack with LRU listing cache (max 30), openFolder/goBack/jumpTo/refresh, driveProvider
folder_provider.dart: selected library root folder persistence in SharedPreferences, FolderNotifier/folderProvider
playback_provider.dart: shared progress and subtitle preference services plus in-memory progress map, playbackProgressProvider
subtitle_style_provider.dart: live subtitle appearance state with 400ms debounced persistence, SubtitleStyleNotifier/subtitleStyleProvider

[PROTOCOL]: Update this header on change, then check GEMINI.md
