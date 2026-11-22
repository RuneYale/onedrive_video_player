# lib/core/services/
> L2 | Parent: ../../GEMINI.md

Member list
auth_interceptor.dart: Dio HTTP interceptor attaching Bearer tokens and single-flight refreshing on 401 responses
auth_service.dart: Azure Entra ID OAuth device-code sign-in, token refresh, and cached session restoration
desktop_window_service.dart: MethodChannel bridge (odvp/window) syncing Win32 custom titlebar actions, fullscreen transitions, and window focus/maximize state
graph_service.dart: Microsoft Graph API client for directory listing pagination and streaming download URL resolution
playback_progress_service.dart: serialized SharedPreferences playback resume store awaiting pending writes on read and persisting recent-play metadata
secret_store.dart: cross-platform SecretStore interface selecting Android Keystore or Windows DPAPI implementation
secret_store_android.dart: Android hardware Keystore AES-GCM secret persistence via platform channel
secret_store_windows.dart: Windows DPAPI CryptProtectData/CryptUnprotectData secret persistence over SharedPreferences
subtitle_preference_service.dart: SharedPreferences per-video selected subtitle track identifier persistence
subtitle_service.dart: pure filename-matching helper resolving external subtitle files alongside a video
token_storage.dart: composite auth token and profile store separating encrypted secrets from plaintext user metadata

[PROTOCOL]: Update this header on change, then check GEMINI.md
