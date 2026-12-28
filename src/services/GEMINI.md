# src/services/
> L2 | Parent: ../../GEMINI.md

Member list
authService.ts: OAuth 2.0 Device Code Grant polling, single-flight token refresh (`SessionExpiredError` on `invalid_grant`/`interaction_required`), `/me` profile fetch, and session restoration
graphService.ts: Microsoft Graph `listChildren` (`$select`+`$expand` with 400 fallback and `@odata.nextLink` pagination) and dual-insurance `getDownloadUrl` (302 `Location` + `@microsoft.graph.downloadUrl` fallback)
httpClient.ts: Authenticated `graphFetch` wrapper with 30s timeout and single-retry 401 refresh
index.ts: Barrel re-export for all service classes, helpers, and singletons
nativeBridge.ts: Lazy type-safe bridge to `odvp-native` (`SecretStore`, `MpvRuntime`) with safe fallback when unavailable
playbackProgressService.ts: Serialized `odvp_playback_progress` (`{ v: 1, entries }`) persistence with 200-entry `updatedAt` eviction, `<= 3s` ignore, and `>= 95%` auto-clear
storageAdapter.ts: `KeyValueStorage` boundary wrapping NSH `Storage` plus in-memory test adapter
subtitlePreferenceService.ts: Serialized `odvp_subtitle_preferences` (`{ v: 1, entries }`) persistence with 500-entry `at` eviction
subtitleService.ts: Pure external subtitle matching, O(total name length) match counting, 37-language resolution, auto-load tier ranking, and player subtitle/audio choice builders
tokenStorage.ts: Encrypted token persistence (`odvp_secret_odvp_*` via `SecretStore`) and plaintext user profile (`odvp_user_*`), falling back safely to memory when `SecretStore` is unavailable

[PROTOCOL]: Update this header on change, then check GEMINI.md
