# src/services/
> L2 | Parent: ../GEMINI.md

Member list
authService.ts: OAuth 2.0 Device Code Grant polling (deadline + transient retry + cancel fence), single-flight token refresh (`sessionGen` fence, `onTokensRefreshed`, `SessionExpiredError` on `invalid_grant`/`interaction_required`), `/me` profile fetch, and session restoration
graphService.ts: Microsoft Graph `listChildren` (`$select`+`$expand` with 400 fallback, origin-verified `@odata.nextLink` pagination capped at 100 pages) and dual-insurance `getDownloadUrl` (`@microsoft.graph.downloadUrl` metadata primary + `/content` 302 `Location` fallback)
httpClient.ts: Authenticated `graphFetch` wrapper with 30s timeout, single-retry 401 token refresh, and bounded GET/HEAD 429 (`Retry-After`) / 503 backoff
index.ts: Barrel re-export for all service classes, helpers, and singletons
nativeBridge.ts: Lazy type-safe bridge to `odvp-native` (`SecretStore`, `MpvRuntime`) with retryable import and safe fallback when unavailable
playbackProgressService.ts: Serialized `odvp_playback_progress` (`{ v: 1, entries }`) persistence with 200-entry `updatedAt` eviction, `<= 3s` ignore, and `>= 95%` auto-clear
storageAdapter.ts: `KeyValueStorage` boundary wrapping NSH `Storage` plus in-memory test adapter
subtitlePreferenceService.ts: Serialized `odvp_subtitle_preferences` (`{ v: 1, entries }`) persistence with 500-entry `at` eviction
subtitleService.ts: Pure external subtitle matching, O(total name length) match counting, 37-language resolution (hyphen + underscore tags), auto-load tier/qualifier ranking, and player subtitle/audio choice builders
tokenStorage.ts: Serialized encrypted token persistence (`odvp_secret_odvp_*` via `SecretStore` with corrupt-blob purge) and plaintext user profile (`odvp_user_*`), falling back safely to memory when `SecretStore` is unavailable

[PROTOCOL]: Update this header on change, then check GEMINI.md
