/**
 * [INPUT]: depends on describe, test, expect from "nsh/test"; depends on core config, models, services, stores, and utils under ../src
 * [OUTPUT]: executable NSH headless unit test suite for OneDrive Video Player core business logic
 * [POS]: tests/ pure business-logic verification for subtitles, sorting, formatting, persistence, auth, Graph, and reactive stores
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { describe, expect, test } from "nsh/test";

import { AppInfo } from "../src/config/app.ts";
import { AuthConfig } from "../src/config/auth.ts";
import { isTokenExpired } from "../src/models/auth.ts";
import {
  type DriveItem,
  FONT_EXTENSIONS,
  getBaseName,
  isFontFile,
  isSubtitleFile,
  isVideoFile,
  sortDriveItems,
  SUBTITLE_EXTENSIONS,
  VIDEO_EXTENSIONS,
} from "../src/models/drive.ts";
import { SessionExpiredError } from "../src/models/errors.ts";
import {
  DEFAULT_SUBTITLE_STYLE,
  normalizeSubtitleStyle,
  SUBTITLE_COLOR_PRESETS,
} from "../src/models/subtitle.ts";
import { AuthService } from "../src/services/authService.ts";
import { GraphService } from "../src/services/graphService.ts";
import { createGraphFetcher } from "../src/services/httpClient.ts";
import {
  PLAYBACK_PROGRESS_STORAGE_KEY,
  PlaybackProgressService,
} from "../src/services/playbackProgressService.ts";
import { createMemoryStorage } from "../src/services/storageAdapter.ts";
import {
  SUBTITLE_PREFERENCE_STORAGE_KEY,
  SubtitlePreferenceService,
} from "../src/services/subtitlePreferenceService.ts";
import {
  buildAudioChoices,
  buildSubtitleChoices,
  collectFontItems,
  computeSubtitleMatchCounts,
  findFontsSubfolder,
  matchExternalSubtitles,
  pickSubtitleForAutoLoad,
  resolveSubtitleLanguage,
} from "../src/services/subtitleService.ts";
import {
  TOKEN_STORAGE_KEYS,
  TokenStorage,
} from "../src/services/tokenStorage.ts";
import { createDesktopUiStore } from "../src/stores/desktopUiStore.ts";
import {
  createDriveStore,
  DRIVE_CACHE_MAX_FOLDERS,
} from "../src/stores/driveStore.ts";
import { createPlaybackStore } from "../src/stores/playbackStore.ts";
import {
  formatDuration,
  formatFileSize,
  formatRelativeTime,
} from "../src/utils/format.ts";

// ============================================================================
// Test Fixtures
// ============================================================================

function makeFile(
  id: string,
  name: string,
  extra?: Partial<DriveItem>,
): DriveItem {
  return { id, name, isFolder: false, ...extra };
}

function makeFolder(
  id: string,
  name: string,
  extra?: Partial<DriveItem>,
): DriveItem {
  return { id, name, isFolder: true, ...extra };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

// ============================================================================
// 1. Config & Defaults
// ============================================================================

describe("Config & Subtitle Defaults", () => {
  test("AuthConfig and AppInfo expose expected constants", () => {
    expect(AuthConfig.clientId).toBe("8054f641-bd95-4328-b97a-be428b2708d2");
    expect(AuthConfig.tenant).toBe("common");
    expect(AuthConfig.scopesString).toBe("Files.Read offline_access User.Read");
    expect(AuthConfig.deviceCodeEndpoint).toBe(
      "https://login.microsoftonline.com/common/oauth2/v2.0/devicecode",
    );
    expect(AuthConfig.tokenEndpoint).toBe(
      "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    );
    expect(AuthConfig.graphBase).toBe("https://graph.microsoft.com/v1.0");
    expect(AppInfo.name).toBe("OneDrive Video Player");
    expect(AppInfo.version).toBe("2.0.0");
  });

  test("SubtitleStyle defaults and 12 color presets match Dial-CHS baseline", () => {
    expect(DEFAULT_SUBTITLE_STYLE).toEqual({
      fontSize: 48,
      fontWeight: 600,
      color: "#FFFFFFFF",
      backgroundColor: "#B3000000",
      showBackground: false,
      outlineEnabled: true,
      outlineColor: "#E2000000",
      outlineWidth: 2.0,
      lineHeight: 1.35,
      verticalPosition: 95,
    });
    expect(SUBTITLE_COLOR_PRESETS).toHaveLength(12);
    expect(normalizeSubtitleStyle({ fontWeight: 580 }).fontWeight).toBe(600);
    expect(normalizeSubtitleStyle({ verticalPosition: 85.4 }).verticalPosition).toBe(85);
    expect(normalizeSubtitleStyle({ verticalPosition: -10 }).verticalPosition).toBe(0);
    expect(normalizeSubtitleStyle({ verticalPosition: 150 }).verticalPosition).toBe(100);
  });
});

// ============================================================================
// 2. Drive Classification & Folder-First Sorting
// ============================================================================

describe("Drive models & sorting", () => {
  test("recognizes 16 video extensions and 8 subtitle extensions", () => {
    expect(VIDEO_EXTENSIONS).toHaveLength(16);
    expect(SUBTITLE_EXTENSIONS).toHaveLength(8);
    expect(isVideoFile("Episode.01.MKV")).toBe(true);
    expect(isVideoFile("clip.m2ts")).toBe(true);
    expect(isVideoFile("notes.txt")).toBe(false);
    expect(isSubtitleFile("Movie.zh-Hans.ASS")).toBe(true);
    expect(isSubtitleFile("Movie.webvtt")).toBe(true);
    expect(isSubtitleFile("Movie.mp4")).toBe(false);
    expect(getBaseName("Movie.zh-Hans.SRT")).toBe("movie.zh-hans");
  });

  test("sortDriveItems keeps folders first and breaks size/modified ties by lowercase name", () => {
    const items: DriveItem[] = [
      makeFile("f1", "zeta.mp4", {
        size: 100,
        lastModified: "2026-05-01T10:00:00Z",
      }),
      makeFolder("d1", "ZFolder", {
        size: 50,
        lastModified: "2026-01-01T00:00:00Z",
      }),
      makeFile("f2", "Alpha.mp4", {
        size: 100,
        lastModified: "2026-05-01T10:00:00Z",
      }),
      makeFile("f3", "big.mp4", {
        size: 500,
        lastModified: "2026-06-01T10:00:00Z",
      }),
      makeFolder("d2", "aFolder", {
        size: 200,
        lastModified: "2026-07-01T00:00:00Z",
      }),
    ];

    const byNameAsc = sortDriveItems(items, "name", true);
    expect(byNameAsc.map((i) => i.id)).toEqual(["d2", "d1", "f2", "f3", "f1"]);

    // Folders remain first even when sorting descending.
    const bySizeDesc = sortDriveItems(items, "size", false);
    expect(bySizeDesc.slice(0, 2).every((i) => i.isFolder)).toBe(true);
    expect(bySizeDesc.map((i) => i.id)).toEqual(["d2", "d1", "f3", "f1", "f2"]);

    // Size tie breaks by lowercase name ascending when ascending=true.
    const bySizeAsc = sortDriveItems(items, "size", true);
    expect(bySizeAsc.map((i) => i.id)).toEqual(["d1", "d2", "f2", "f1", "f3"]);

    // Modified tie breaks by lowercase name.
    const byModAsc = sortDriveItems(items, "modified", true);
    expect(byModAsc.map((i) => i.id)).toEqual(["d1", "d2", "f2", "f1", "f3"]);
  });
});

// ============================================================================
// 3. Subtitle Matching, Counting, Language Resolution & Auto-Load Ranking
// ============================================================================

describe("SubtitleService", () => {
  test("matchExternalSubtitles matches exact and tagged files without prefix leaks", () => {
    const video = makeFile("v1", "A.mp4");
    const siblings: DriveItem[] = [
      video,
      makeFile("s1", "A.srt"),
      makeFile("s2", "a.en.srt"),
      makeFile("s3", "A.zh-Hans.ass"),
      makeFile("s4", "Ab.srt"),
      makeFolder("dir1", "A.srt"),
    ];

    const matched = matchExternalSubtitles(video, siblings);
    expect(matched.map((i) => i.id)).toEqual(["s2", "s1", "s3"]);
  });

  test("collectFontItems and findFontsSubfolder detect companion ASS fonts", () => {
    expect(FONT_EXTENSIONS).toEqual([".ttf", ".otf", ".ttc", ".woff", ".woff2"]);
    expect(isFontFile("SourceHanSans.OTF")).toBe(true);
    expect(isFontFile("FangZheng.ttf")).toBe(true);
    expect(isFontFile("Movie.ass")).toBe(false);

    const items: DriveItem[] = [
      makeFolder("d1", "Extras"),
      makeFolder("d2", "Fonts"),
      makeFile("f1", "Zebra.otf"),
      makeFile("f2", "alpha.ttf"),
      makeFile("f3", "Movie.ass"),
      makeFolder("d3", "Fake.ttf"),
    ];

    expect(findFontsSubfolder(items)?.id).toBe("d2");
    expect(collectFontItems(items).map((i) => i.id)).toEqual(["f2", "f1"]);
  });

  test("computeSubtitleMatchCounts matches matchExternalSubtitles in O(total name length)", () => {
    const v1 = makeFile("v1", "Show.S01E01.mp4");
    const v2 = makeFile("v2", "Show.S01E02.mkv");
    const v3 = makeFile("v3", "Show.mp4");
    const items: DriveItem[] = [
      v1,
      v2,
      v3,
      makeFile("s1", "Show.S01E01.srt"),
      makeFile("s2", "Show.S01E01.zh-Hans.ass"),
      makeFile("s3", "Show.S01E01.en.forced.srt"),
      makeFile("s4", "Show.en.srt"),
    ];

    const counts = computeSubtitleMatchCounts(items);
    expect(counts["v1"]).toBe(3);
    expect(counts["v2"]).toBe(0);
    // "Show.S01E01.*" shares dot prefix "show", matching Show.mp4 just like matchExternalSubtitles.
    expect(counts["v3"]).toBe(matchExternalSubtitles(v3, items).length);
  });

  test("resolveSubtitleLanguage resolves ISO 639-1/639-2, Chinese variants, and qualifiers", () => {
    expect(resolveSubtitleLanguage("movie", "Movie.srt")).toBeNull();
    expect(resolveSubtitleLanguage("movie", "Movie.zh-Hans.ass")).toBe(
      "Chinese (Simplified)",
    );
    expect(resolveSubtitleLanguage("movie", "Movie.chs.srt")).toBe(
      "Chinese (Simplified)",
    );
    expect(resolveSubtitleLanguage("movie", "Movie.zh-TW.srt")).toBe(
      "Chinese (Traditional)",
    );
    expect(resolveSubtitleLanguage("movie", "Movie.cht.srt")).toBe(
      "Chinese (Traditional)",
    );
    expect(resolveSubtitleLanguage("movie", "Movie.pt-BR.vtt")).toBe(
      "Portuguese (Brazil)",
    );
    expect(resolveSubtitleLanguage("movie", "Movie.jpn.srt")).toBe("Japanese");
    expect(resolveSubtitleLanguage("movie", "Movie.en.forced.srt")).toBe(
      "English (forced)",
    );
    expect(resolveSubtitleLanguage("movie", "Movie.en.sdh.srt")).toBe(
      "English (SDH)",
    );
    // 'hi' alone is Hindi; 'en.hi' is English (SDH).
    expect(resolveSubtitleLanguage("movie", "Movie.hi.srt")).toBe("Hindi");
    expect(resolveSubtitleLanguage("movie", "Movie.en.hi.srt")).toBe(
      "English (SDH)",
    );
    // Hyphenated primary subtag fallback: fr-CA -> French.
    expect(resolveSubtitleLanguage("movie", "Movie.fr-CA.srt")).toBe("French");
  });

  test("pickSubtitleForAutoLoad enforces Tier 0..3 and forced < SDH < alpha tie-breaking", () => {
    const video = makeFile("v1", "Film.mp4");

    // Tier 0 (Simplified Chinese) beats Tier 1 (Traditional) beats Tier 2 (untagged) beats Tier 3 (English)
    const allTiers = [
      makeFile("en", "Film.en.srt"),
      makeFile("raw", "Film.srt"),
      makeFile("tw", "Film.zh-TW.srt"),
      makeFile("cn", "Film.zh-Hans.srt"),
    ];
    expect(pickSubtitleForAutoLoad(video, allTiers)?.id).toBe("cn");

    // Without Tier 0, Tier 1 (Traditional Chinese) wins
    expect(pickSubtitleForAutoLoad(video, allTiers.slice(0, 3))?.id).toBe("tw");

    // Without Chinese, Tier 2 (untagged exact) beats Tier 3 (English)
    expect(pickSubtitleForAutoLoad(video, allTiers.slice(0, 2))?.id).toBe("raw");

    // Within same tier: normal beats SDH beats forced
    const sameTier = [
      makeFile("forced", "Film.en.forced.srt"),
      makeFile("sdh", "Film.en.sdh.srt"),
      makeFile("normal", "Film.en.srt"),
    ];
    expect(pickSubtitleForAutoLoad(video, sameTier)?.id).toBe("normal");
    expect(pickSubtitleForAutoLoad(video, sameTier.slice(0, 2))?.id).toBe("sdh");
  });

  test("buildSubtitleChoices & buildAudioChoices produce stable IDs and skip mpv placeholders", () => {
    const video = makeFile("v1", "Demo.mp4");
    const subChoices = buildSubtitleChoices(
      [
        { id: "auto" },
        { id: "no" },
        { id: "1", title: "Directors Commentary", language: "eng" },
        { id: "2", language: "jpn" },
        { id: "7" },
      ],
      [makeFile("ext-1", "Demo.zh-Hans.ass")],
      video,
    );

    expect(subChoices.groups.map((g) => g.label)).toEqual([
      "State",
      "Embedded tracks",
      "External subtitles",
    ]);
    expect(subChoices.state.map((c) => c.id)).toEqual(["off", "auto"]);
    expect(subChoices.embedded.map((c) => c.id)).toEqual([
      "embedded:1",
      "embedded:2",
      "embedded:7",
    ]);
    expect(subChoices.embedded[1].label).toBe("Japanese");
    expect(subChoices.embedded[2].label).toBe("Track 7");
    expect(subChoices.external[0]).toMatchObject({
      id: "external:ext-1",
      label: "Chinese (Simplified)",
      detail: "Demo.zh-Hans.ass",
      targetId: "ext-1",
    });

    const audio = buildAudioChoices([
      { id: "auto" },
      { id: "no" },
      { id: "1", title: "Japanese 5.1", language: "jpn" },
    ]);
    expect(audio).toHaveLength(1);
    expect(audio[0]).toMatchObject({
      id: "audio:1",
      targetId: "1",
      label: "Japanese 5.1",
      kind: "audio",
    });
  });
});

// ============================================================================
// 4. Formatting Helpers
// ============================================================================

describe("Formatters", () => {
  test("formatDuration formats M:SS and H:MM:SS cleanly", () => {
    expect(formatDuration(-5)).toBe("0:00");
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(5)).toBe("0:05");
    expect(formatDuration(23 * 60 + 45)).toBe("23:45");
    expect(formatDuration(3600)).toBe("1:00:00");
    expect(formatDuration(3600 + 23 * 60 + 45)).toBe("1:23:45");
  });

  test("formatFileSize formats B..TB and handles nullish inputs", () => {
    expect(formatFileSize(null)).toBe("");
    expect(formatFileSize(undefined)).toBe("");
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(12 * 1024)).toBe("12.0 KB");
    expect(formatFileSize(840 * 1024 * 1024)).toBe("840.0 MB");
    expect(formatFileSize(Math.round(1.5 * 1024 * 1024 * 1024))).toBe("1.5 GB");
  });

  test("formatRelativeTime formats just now, minutes, hours, days, and dates", () => {
    const now = Date.parse("2026-07-15T12:00:00.000Z");
    expect(formatRelativeTime("2026-07-15T11:59:30.000Z", now)).toBe("just now");
    expect(formatRelativeTime("2026-07-15T11:48:00.000Z", now)).toBe("12m ago");
    expect(formatRelativeTime("2026-07-15T09:00:00.000Z", now)).toBe("3h ago");
    expect(formatRelativeTime("2026-07-10T12:00:00.000Z", now)).toBe("5d ago");
    expect(formatRelativeTime("2026-05-03T12:00:00.000Z", now)).toBe("5/3");
  });
});

// ============================================================================
// 5. Playback Progress & Subtitle Preference Persistence
// ============================================================================

describe("PlaybackProgressService", () => {
  test("ignores position <= 3s, auto-removes >= 95%, and preserves metadata", async () => {
    const mem = createMemoryStorage();
    const svc = new PlaybackProgressService(mem);

    // position <= 3 must NOT be saved
    await svc.save("v1", 3, 120, { name: "Ep1.mp4", parentId: "p1" });
    expect(await svc.get("v1")).toBeNull();

    // position > 3 is saved under v1 envelope
    await svc.save("v1", 45, 120, { name: "Ep1.mp4", parentId: "p1" });
    const raw = JSON.parse(mem.snapshot()[PLAYBACK_PROGRESS_STORAGE_KEY]) as {
      v: number;
      entries: Record<string, unknown>;
    };
    expect(raw.v).toBe(1);
    expect(Object.keys(raw.entries)).toEqual(["v1"]);

    // Subsequent save without metadata preserves name & parentId
    await svc.save("v1", 60, 120);
    const updated = await svc.get("v1");
    expect(updated?.position).toBe(60);
    expect(updated?.name).toBe("Ep1.mp4");
    expect(updated?.parentId).toBe("p1");

    // Reaching >= 95% automatically removes entry
    await svc.save("v1", 114, 120);
    expect(await svc.get("v1")).toBeNull();
  });

  test("evicts oldest entries beyond 200 cap and serializes concurrent writes", async () => {
    const seeded: Record<string, unknown> = {};
    const baseMs = Date.parse("2026-01-01T00:00:00.000Z");
    for (let i = 0; i < 205; i++) {
      seeded[`v${String(i).padStart(3, "0")}`] = {
        position: 20,
        duration: 100,
        updatedAt: new Date(baseMs + i * 1000).toISOString(),
      };
    }
    const mem = createMemoryStorage({
      [PLAYBACK_PROGRESS_STORAGE_KEY]: JSON.stringify({ v: 1, entries: seeded }),
    });
    const svc = new PlaybackProgressService(
      mem,
      () => new Date(baseMs + 999_000),
    );

    await svc.save("newest", 25, 100);
    const all = await svc.all();
    expect(Object.keys(all)).toHaveLength(200);
    expect(all["newest"]).toBeDefined();
    expect(all["v204"]).toBeDefined();
    expect(all["v000"]).toBeUndefined();
    expect(all["v005"]).toBeUndefined();

    // Concurrent save + clear must not resurrect cleared entry
    const pSave = svc.save("another", 15, 100);
    const pClear = svc.clear("newest");
    await Promise.all([pSave, pClear]);
    expect(await svc.get("newest")).toBeNull();
    expect(await svc.get("another")).not.toBeNull();
  });
});

describe("SubtitlePreferenceService", () => {
  test("saves v1 records, supports legacy string rows, and prunes beyond 500", async () => {
    const seeded: Record<string, unknown> = {
      legacy: "external:old-sub",
    };
    const baseMs = Date.parse("2026-01-01T00:00:00.000Z");
    for (let i = 0; i < 502; i++) {
      seeded[`item-${i}`] = {
        id: `external:s-${i}`,
        at: new Date(baseMs + i * 1000).toISOString(),
      };
    }
    const mem = createMemoryStorage({
      [SUBTITLE_PREFERENCE_STORAGE_KEY]: JSON.stringify({
        v: 1,
        entries: seeded,
      }),
    });
    const svc = new SubtitlePreferenceService(
      mem,
      () => new Date(baseMs + 999_999),
    );

    expect(await svc.get("legacy")).toBe("external:old-sub");
    await svc.save("fresh", "off");
    expect(await svc.get("fresh")).toBe("off");
    // Legacy row (timestamp 0) and oldest timestamped entries are pruned to keep 500.
    expect(await svc.get("legacy")).toBeNull();
    const raw = JSON.parse(
      mem.snapshot()[SUBTITLE_PREFERENCE_STORAGE_KEY],
    ) as { v: number; entries: Record<string, unknown> };
    expect(raw.v).toBe(1);
    expect(Object.keys(raw.entries)).toHaveLength(500);
  });
});

// ============================================================================
// 6. TokenStorage, AuthService (Single-Flight), HTTP 401 Retry & GraphService
// ============================================================================

describe("TokenStorage & AuthService & GraphService", () => {
  test("TokenStorage encrypts via SecretStore and safely falls back to memory when unavailable", async () => {
    const mem = createMemoryStorage();
    const fakeSecretStore = {
      protect: (plain: string) => `enc:${plain}`,
      unprotect: (cipher: string) =>
        cipher.startsWith("enc:") ? cipher.slice(4) : null,
    };
    const ts = new TokenStorage({
      storage: mem,
      resolveSecretStore: async () => fakeSecretStore,
    });

    const tokens = {
      accessToken: "acc-1",
      refreshToken: "ref-1",
      expiresAt: "2099-01-01T00:00:00.000Z",
    };
    await ts.save(tokens, { displayName: "Alice", email: "alice@example.com" });

    expect(mem.snapshot()[TOKEN_STORAGE_KEYS.bundle]).toBe(
      `enc:${JSON.stringify(tokens)}`,
    );
    expect(mem.snapshot()[TOKEN_STORAGE_KEYS.accessToken]).toBeUndefined();
    expect(mem.snapshot()[TOKEN_STORAGE_KEYS.userName]).toBe("Alice");
    expect(await ts.load()).toEqual(tokens);

    // When SecretStore is unavailable, tokens stay in memory only (never plaintext in Storage)
    const mem2 = createMemoryStorage();
    const fallbackTs = new TokenStorage({
      storage: mem2,
      resolveSecretStore: async () => null,
    });
    await fallbackTs.save(tokens, { displayName: "Bob" });
    expect(mem2.snapshot()[TOKEN_STORAGE_KEYS.bundle]).toBeUndefined();
    expect(mem2.snapshot()[TOKEN_STORAGE_KEYS.accessToken]).toBeUndefined();
    expect(mem2.snapshot()[TOKEN_STORAGE_KEYS.userName]).toBe("Bob");
    expect(await fallbackTs.load()).toEqual(tokens);
  });

  test("isTokenExpired applies 5-minute buffer", () => {
    const now = Date.parse("2026-07-01T12:00:00.000Z");
    expect(isTokenExpired({ expiresAt: "2026-07-01T12:04:59.000Z" }, now)).toBe(
      true,
    );
    expect(isTokenExpired({ expiresAt: "2026-07-01T12:05:01.000Z" }, now)).toBe(
      false,
    );
  });

  test("AuthService refreshTokens enforces single-flight, RFC 6749 refresh_token preservation, and invalid_grant drop", async () => {
    const mem = createMemoryStorage();
    const ts = new TokenStorage({
      storage: mem,
      resolveSecretStore: async () => ({
        protect: (p) => `e:${p}`,
        unprotect: (c) => c.slice(2),
      }),
    });
    await ts.save({
      accessToken: "old-acc",
      refreshToken: "keep-ref",
      expiresAt: "2020-01-01T00:00:00.000Z",
    });

    let refreshCalls = 0;
    const auth = new AuthService({
      storage: ts,
      fetchFn: async () => {
        refreshCalls++;
        // Omit refresh_token per RFC 6749
        return jsonResponse({ access_token: "new-acc", expires_in: 3600 });
      },
    });

    // Two concurrent refreshes share a single HTTP call
    const [r1, r2] = await Promise.all([
      auth.ensureTokens(),
      auth.ensureTokens(),
    ]);
    expect(refreshCalls).toBe(1);
    expect(r1.accessToken).toBe("new-acc");
    expect(r2.accessToken).toBe("new-acc");
    expect(r1.refreshToken).toBe("keep-ref");

    // 500 server error must NOT clear stored session
    const serverErrAuth = new AuthService({
      storage: ts,
      fetchFn: async () => jsonResponse({ error: "server_error" }, 500),
    });
    await expect(
      serverErrAuth.ensureTokens({ forceRefresh: true }),
    ).rejects.toThrow();
    expect(await ts.load()).not.toBeNull();

    // invalid_grant MUST drop session, clear storage, and notify listeners
    let expiredNotified = false;
    const expiredAuth = new AuthService({
      storage: ts,
      fetchFn: async () =>
        jsonResponse(
          { error: "invalid_grant", error_description: "Token revoked" },
          400,
        ),
    });
    expiredAuth.onSessionExpired(() => {
      expiredNotified = true;
    });
    await expect(
      expiredAuth.ensureTokens({ forceRefresh: true }),
    ).rejects.toThrow(SessionExpiredError);
    expect(expiredNotified).toBe(true);
    expect(await ts.load()).toBeNull();
  });

  test("graphFetch retries once on 401 and GraphService handles 400 fallback + pagination + downloadUrl fallback", async () => {
    const mem = createMemoryStorage();
    const ts = new TokenStorage({
      storage: mem,
      resolveSecretStore: async () => null,
    });
    await ts.save({
      accessToken: "tok-1",
      refreshToken: "ref-1",
      expiresAt: "2099-01-01T00:00:00.000Z",
    });

    const auth = new AuthService({
      storage: ts,
      fetchFn: async () =>
        jsonResponse({
          access_token: "tok-2",
          refresh_token: "ref-2",
          expires_in: 3600,
        }),
    });

    const seenUrls: string[] = [];
    const seenAuthHeaders: string[] = [];
    const gFetch = createGraphFetcher(auth, async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      const headers = new Headers(init?.headers);
      const authHeader = headers.get("Authorization") ?? "";
      seenUrls.push(url);
      seenAuthHeaders.push(authHeader);

      // Force 401 on first call with tok-1
      if (authHeader === "Bearer tok-1") {
        return jsonResponse({ error: { message: "expired" } }, 401);
      }
      // Simulate 400 when $select is present on children listing
      if (url.includes("/children") && url.includes("$select=")) {
        return jsonResponse({ error: { message: "bad select" } }, 400);
      }
      // First fallback page returns nextLink
      if (url.includes("/children?$expand=thumbnails")) {
        return jsonResponse({
          value: [{ id: "file-b", name: "B.mp4", size: 20 }],
          "@odata.nextLink": "https://graph.microsoft.com/v1.0/page2",
        });
      }
      if (url.endsWith("/page2")) {
        return jsonResponse({
          value: [{ id: "dir-a", name: "FolderA", folder: {} }],
        });
      }
      // Primary metadata path returns @microsoft.graph.downloadUrl directly
      if (url.includes("/items/vid-1?$select=")) {
        return jsonResponse({
          id: "vid-1",
          "@microsoft.graph.downloadUrl": "https://cdn.example.com/stream.mp4",
        });
      }
      // Metadata omits downloadUrl -> falls back to /content manual 302 Location
      if (url.includes("/items/vid-2?$select=")) {
        return jsonResponse({ id: "vid-2" });
      }
      if (url.endsWith("/items/vid-2/content")) {
        return new Response(null, {
          status: 302,
          headers: { location: "https://cdn.example.com/direct-302.mp4" },
        });
      }
      return jsonResponse({}, 404);
    });

    const graph = new GraphService(gFetch);
    const children = await graph.listChildren("root");
    expect(children.map((c) => c.id)).toEqual(["dir-a", "file-b"]);
    expect(seenAuthHeaders[0]).toBe("Bearer tok-1");
    expect(seenAuthHeaders[1]).toBe("Bearer tok-2");

    // Primary metadata downloadUrl path
    expect(await graph.getDownloadUrl("vid-1")).toBe(
      "https://cdn.example.com/stream.mp4",
    );
    // Fallback /content 302 Location path when metadata omits downloadUrl
    expect(await graph.getDownloadUrl("vid-2")).toBe(
      "https://cdn.example.com/direct-302.mp4",
    );
    expect(seenUrls.some((u) => u.includes("page2"))).toBe(true);
  });
});

// ============================================================================
// 7. Reactive Stores (DriveStore LRU, DesktopUiStore, PlaybackStore)
// ============================================================================

describe("Reactive Stores", () => {
  test("driveStore manages navigation stack and 30-folder LRU eviction", async () => {
    const fakeGraph = new GraphService(async (url) => {
      const m = url.match(/\/items\/([^/]+)\/children/);
      const folderId = m ? decodeURIComponent(m[1]) : "root";
      return jsonResponse({
        value: [{ id: `${folderId}-child`, name: `${folderId}.mp4` }],
      });
    });
    const store = createDriveStore(fakeGraph);

    await store.openRoot({ id: "root", name: "Library" });
    expect(store.stack()).toHaveLength(1);
    expect(store.items()[0].id).toBe("root-child");

    await store.openFolder({ id: "sub1", name: "Sub 1" });
    await store.openFolder({ id: "sub2", name: "Sub 2" });
    expect(store.canGoBack()).toBe(true);
    expect(store.stack()).toHaveLength(3);

    await store.jumpTo(0);
    expect(store.stack()).toHaveLength(1);
    expect(store.currentFolder()?.id).toBe("root");

    // Populate > 30 folders to verify LRU cap
    for (let i = 0; i < DRIVE_CACHE_MAX_FOLDERS + 5; i++) {
      await store.listFolderOnce(`lru-${i}`);
    }
    expect(store.getCachedListing("lru-0")).toBeUndefined();
    expect(store.getCachedListing(`lru-${DRIVE_CACHE_MAX_FOLDERS + 4}`)).toBeDefined();
  });

  test("desktopUiStore flips sort direction on active field and persists", async () => {
    const mem = createMemoryStorage();
    const store = createDesktopUiStore(mem);
    expect(store.sortField()).toBe("name");
    expect(store.sortAscending()).toBe(true);

    await store.setSort("name");
    expect(store.sortAscending()).toBe(false);

    await store.setSort("size");
    expect(store.sortField()).toBe("size");
    expect(store.sortAscending()).toBe(false);

    await store.toggleSidebar();
    expect(store.sidebarCollapsed()).toBe(true);

    const reloaded = createDesktopUiStore(mem);
    await reloaded.load();
    expect(reloaded.sortField()).toBe("size");
    expect(reloaded.sidebarCollapsed()).toBe(true);
  });

  test("playbackStore orders recentItems by updatedAt descending", async () => {
    const mem = createMemoryStorage();
    let clockMs = Date.parse("2026-07-01T10:00:00.000Z");
    const progressSvc = new PlaybackProgressService(mem, () => new Date(clockMs));
    const prefSvc = new SubtitlePreferenceService(mem, () => new Date(clockMs));
    const store = createPlaybackStore(progressSvc, prefSvc);

    await store.saveProgress("older", 30, 300, { name: "Older.mp4" });
    clockMs += 60_000;
    await store.saveProgress("newer", 45, 300, { name: "Newer.mp4" });

    expect(store.recentItems().map((r) => r.id)).toEqual(["newer", "older"]);
    await store.saveSubtitlePreference("newer", "external:sub-1");
    expect(await store.getSubtitlePreference("newer")).toBe("external:sub-1");
  });
});
