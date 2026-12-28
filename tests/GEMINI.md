# tests/
> L2 | Parent: ../GEMINI.md

Member list
core.test.ts: NSH headless unit test suite covering config constants, subtitle matching/ranking/choices, folder-first sorting, formatters, playback progress and subtitle preference persistence, encrypted TokenStorage fallback, single-flight AuthService, 401 retry + GraphService dual download URL resolution, and reactive stores
core_edge_cases.test.ts: NSH headless unit test suite covering auth races, device-code polling, HTTP 429/503 retries, Graph pagination guards, natural numeric sorting, subtitle qualifier/underscore handling, error mappers, and authStore/folderStore/subtitleStyleStore/driveStore/playbackStore edge cases
i18n.test.ts: NSH headless unit test suite verifying `en`/`zh-CN` key and placeholder parity, `translate()`/`t()` reactivity, `localizeAppError()`, localized `formatRelativeTime()`, and `localeStore` persistence

[PROTOCOL]: Update this header on change, then check GEMINI.md
