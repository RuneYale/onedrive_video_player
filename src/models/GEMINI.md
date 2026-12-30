# src/models/
> L2 | Parent: ../GEMINI.md

Member list
auth.ts: OAuth 2.0 token, user profile, device code response, and auth phase types plus 5-minute expiry check and JSON parsers
drive.ts: OneDrive `DriveItem`, `DriveFolder`, `DriveSnapshot`, sort/view enums, 16 video / 8 subtitle / 5 font extensions, classification helpers, folder-first natural numeric sorting, and Graph JSON mapper
errors.ts: Unified `AppError` hierarchy (`NetworkError`, `AuthError`, `SessionExpiredError`, `NotAuthenticatedError`, `NotFoundError`, `RateLimitError`, `ServerError`, `PlaybackError`, `DeviceCode*Error`) and HTTP error mapper
index.ts: Barrel re-export for all domain models and pure helpers
playback.ts: `PlaybackProgressEntry`, `RecentPlayItem`, `SelectedFolder`, 95% completion check, and progress fraction helper
subtitle.ts: `SubtitleStyle` defaults (fansub `Dial-CHS` baseline + `verticalPosition`), 12 color presets, style normalizer, `MpvTrack`, `SubtitleChoice`, `AudioChoice`, and `SubtitleChoiceGroups`

[PROTOCOL]: Update this header on change, then check GEMINI.md
