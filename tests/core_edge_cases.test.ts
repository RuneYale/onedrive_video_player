/**
 * [INPUT]: depends on describe, test, expect from "nsh/test"; depends on core models, services, and stores under ../src
 * [OUTPUT]: executable NSH headless unit test suite for auth races, device-code polling, HTTP retries, natural sorting, subtitle edge cases, error mappers, and reactive store lifecycles
 * [POS]: tests/ regression and edge-case verification complementing tests/core.test.ts
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { describe, expect, test } from "nsh/test";

import {
  type DriveItem,
  filterAndSortDriveItems,
  parseDriveItem,
  sortDriveItems,
} from "../src/models/drive.ts";
import {
  appErrorFromHttpStatus,
  AuthError,
  DeviceCodeDeniedError,
  DeviceCodeExpiredError,
  NetworkError,
  NotAuthenticatedError,
  NotFoundError,
  RateLimitError,
  ServerError,
  SessionExpiredError,
  toAppError,
} from "../src/models/errors.ts";
import {
  getProgressFraction,
  isPlaybackFinished,
} from "../src/models/playback.ts";
import { normalizeSubtitleStyle } from "../src/models/subtitle.ts";
import { AuthService } from "../src/services/authService.ts";
import { GraphService } from "../src/services/graphService.ts";
import {
  createGraphFetcher,
  fetchWithTimeout,
} from "../src/services/httpClient.ts";
import { PlaybackProgressService } from "../src/services/playbackProgressService.ts";
import { createMemoryStorage } from "../src/services/storageAdapter.ts";
import {
  pickSubtitleForAutoLoad,
  resolveLanguageCodeName,
  resolveSubtitleLanguage,
  resolveSubtitleLanguageTag,
} from "../src/services/subtitleService.ts";
import {
  TOKEN_STORAGE_KEYS,
  TokenStorage,
} from "../src/services/tokenStorage.ts";
import { createAuthStore } from "../src/stores/authStore.ts";
import { createDriveStore } from "../src/stores/driveStore.ts";
import {
  createFolderStore,
  SELECTED_FOLDER_STORAGE_KEY,
} from "../src/stores/folderStore.ts";
import { createPlaybackStore } from "../src/stores/playbackStore.ts";
import {
  createSubtitleStyleStore,
  SUBTITLE_STYLE_STORAGE_KEY,
} from "../src/stores/subtitleStyleStore.ts";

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

function jsonResponse(
  body: unknown,
  status = 200,
  headers?: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function makeFakeSecretStore() {
  return {
    protect: (p: string) => `enc:${p}`,
    unprotect: (c: string) => (c.startsWith("enc:") ? c.slice(4) : null),
  };
}

// ============================================================================
// 1. Natural Numeric Sorting, Drive Parsing & Error Taxonomy
// ============================================================================

describe("Drive natural sort, parsing & error mappers", () => {
  test("sortDriveItems sorts numeric episode filenames naturally (Ep2 before Ep10)", () => {
    const items: DriveItem[] = [
      makeFile("10", "Show.Ep10.mp4"),
      makeFile("2", "Show.Ep2.mp4"),
      makeFile("1", "Show.Ep1.mp4"),
      makeFile("01", "Show.Ep01.mp4"),
      makeFile("20", "Show.Ep20.mp4"),
    ];
    const sorted = sortDriveItems(items, "name", true);
    expect(sorted.map((i) => i.id)).toEqual(["1", "01", "2", "10", "20"]);
  });

  test("filterAndSortDriveItems filters case-insensitively and parseDriveItem handles thumbnails", () => {
    const parsed = parseDriveItem({
      id: "i1",
      name: "Clip.mp4",
      size: 1024,
      parentReference: { id: "parent-1" },
      thumbnails: [{ small: { url: "https://cdn.example.com/small.jpg" } }],
    });
    expect(parsed.thumbnailUrl).toBe("https://cdn.example.com/small.jpg");
    expect(parsed.parentId).toBe("parent-1");

    const filtered = filterAndSortDriveItems(
      [parsed, makeFile("i2", "Other.mkv")],
      "  clip ",
      "name",
      true,
    );
    expect(filtered.map((i) => i.id)).toEqual(["i1"]);
  });

  test("appErrorFromHttpStatus and toAppError classify HTTP codes and Rust/llrt network messages", () => {
    expect(appErrorFromHttpStatus(401) instanceof AuthError).toBe(true);
    expect(appErrorFromHttpStatus(403) instanceof AuthError).toBe(true);
    expect(appErrorFromHttpStatus(404) instanceof NotFoundError).toBe(true);
    expect(appErrorFromHttpStatus(429) instanceof RateLimitError).toBe(true);
    expect(appErrorFromHttpStatus(503) instanceof ServerError).toBe(true);

    expect(
      toAppError(new Error("error sending request for url")) instanceof
        NetworkError,
    ).toBe(true);
    expect(
      toAppError(new Error("operation timed out")) instanceof NetworkError,
    ).toBe(true);
    expect(
      toAppError(new Error("connection refused")) instanceof NetworkError,
    ).toBe(true);
  });

  test("playback & subtitle model helpers clamp and normalize legacy formats", () => {
    expect(getProgressFraction({ position: 50, duration: 0 })).toBe(0);
    expect(getProgressFraction({ position: 150, duration: 100 })).toBe(1);
    expect(isPlaybackFinished({ position: 95, duration: 100 })).toBe(true);
    expect(isPlaybackFinished({ position: 94.9, duration: 100 })).toBe(false);

    const normalized = normalizeSubtitleStyle({
      fontSize: 999,
      fontWeight: 620,
      color: 0xffffeb3b,
      outlineWidth: -5,
    });
    expect(normalized.fontSize).toBe(120);
    expect(normalized.fontWeight).toBe(600);
    expect(normalized.color).toBe("#FFFFEB3B");
    expect(normalized.outlineWidth).toBe(0);
  });
});

// ============================================================================
// 2. Subtitle Service Edge Cases (Underscores, Non-final Qualifiers, hi.en)
// ============================================================================

describe("SubtitleService edge cases", () => {
  test("recognizes underscore language tags and prefers non-hi language in Movie.hi.en.srt", () => {
    expect(resolveSubtitleLanguageTag("movie", "Movie.zh_Hans.ass")).toBe(
      "zh-hans",
    );
    expect(resolveSubtitleLanguage("movie", "Movie.zh_CN.srt")).toBe(
      "Chinese (Simplified)",
    );
    expect(resolveSubtitleLanguage("movie", "Movie.pt_BR.vtt")).toBe(
      "Portuguese (Brazil)",
    );
    expect(resolveLanguageCodeName("zh_TW")).toBe("Chinese (Traditional)");

    // Movie.hi.en.srt is English (SDH), not Hindi
    expect(resolveSubtitleLanguageTag("movie", "Movie.hi.en.srt")).toBe("en");
    expect(resolveSubtitleLanguage("movie", "Movie.hi.en.srt")).toBe(
      "English (SDH)",
    );
    // Movie.hi.srt alone remains Hindi
    expect(resolveSubtitleLanguage("movie", "Movie.hi.srt")).toBe("Hindi");
  });

  test("pickSubtitleForAutoLoad penalizes non-final forced/sdh/hi segments consistently", () => {
    const video = makeFile("v1", "Film.mp4");

    // Non-final forced & sdh & hi must all lose to clean English track
    const subs = [
      makeFile("forced-mid", "Film.forced.en.srt"),
      makeFile("sdh-mid", "Film.sdh.en.srt"),
      makeFile("hi-en", "Film.en.hi.srt"),
      makeFile("clean", "Film.en.srt"),
    ];
    expect(pickSubtitleForAutoLoad(video, subs)?.id).toBe("clean");

    // SDH beats forced regardless of segment position
    expect(
      pickSubtitleForAutoLoad(video, [subs[0], subs[2]])?.id,
    ).toBe("hi-en");

    // Untagged forced subtitle gets forcedPenalty so clean untagged wins
    const untagged = [
      makeFile("u-forced", "Film.forced.srt"),
      makeFile("u-clean", "Film.srt"),
    ];
    expect(pickSubtitleForAutoLoad(video, untagged)?.id).toBe("u-clean");
  });
});

// ============================================================================
// 3. PlaybackProgressService size: 0 & TokenStorage Corrupt Cleanup
// ============================================================================

describe("Persistence edge cases", () => {
  test("PlaybackProgressService preserves size: 0 metadata", async () => {
    const mem = createMemoryStorage();
    const svc = new PlaybackProgressService(mem);
    await svc.save("v0", 20, 120, { name: "Zero.mp4", size: 0 });
    const loaded = await svc.get("v0");
    expect(loaded?.size).toBe(0);
  });

  test("TokenStorage purges corrupt DPAPI blobs on load and serializes save/clear", async () => {
    const mem = createMemoryStorage({
      [TOKEN_STORAGE_KEYS.accessToken]: "corrupt-blob",
      [TOKEN_STORAGE_KEYS.refreshToken]: "corrupt-blob",
      [TOKEN_STORAGE_KEYS.expiresAt]: "corrupt-blob",
    });
    const ts = new TokenStorage({
      storage: mem,
      resolveSecretStore: async () => makeFakeSecretStore(),
    });

    expect(await ts.load()).toBeNull();
    expect(mem.snapshot()[TOKEN_STORAGE_KEYS.accessToken]).toBeUndefined();

    // Concurrent save + clear must end cleanly cleared
    const tokens = {
      accessToken: "a",
      refreshToken: "r",
      expiresAt: "2099-01-01T00:00:00.000Z",
    };
    await Promise.all([ts.save(tokens, { displayName: "A" }), ts.clear()]);
    expect(await ts.load()).toBeNull();
    expect(await ts.userName()).toBeNull();
  });
});

// ============================================================================
// 4. AuthService Races, Device-Code Polling & AuthStore Lifecycle
// ============================================================================

describe("AuthService races & device-code flow", () => {
  test("signOut during in-flight doRefresh prevents resurrecting tokens", async () => {
    const mem = createMemoryStorage();
    const ts = new TokenStorage({
      storage: mem,
      resolveSecretStore: async () => makeFakeSecretStore(),
    });
    await ts.save({
      accessToken: "old",
      refreshToken: "ref",
      expiresAt: "2020-01-01T00:00:00.000Z",
    });

    let markFetchStarted!: () => void;
    const fetchStarted = new Promise<void>((resolve) => {
      markFetchStarted = resolve;
    });
    let releaseFetch!: (res: Response) => void;
    const auth = new AuthService({
      storage: ts,
      fetchFn: () => {
        markFetchStarted();
        return new Promise<Response>((resolve) => {
          releaseFetch = resolve;
        });
      },
    });

    const refreshError = auth.ensureTokens().then(
      () => null,
      (err: unknown) => err,
    );
    await fetchStarted;
    await auth.signOut();

    releaseFetch(jsonResponse({ access_token: "zombie", expires_in: 3600 }));
    const err = await refreshError;
    expect(err instanceof NotAuthenticatedError).toBe(true);
    expect(auth.currentTokens).toBeNull();
    expect(await ts.load()).toBeNull();
  });

  test("cancelled device-code poll never mutates currentTokens or persists to storage", async () => {
    const mem = createMemoryStorage();
    const ts = new TokenStorage({
      storage: mem,
      resolveSecretStore: async () => makeFakeSecretStore(),
    });
    let cancelled = false;

    const auth = new AuthService({
      storage: ts,
      sleepFn: async () => {},
      fetchFn: async (input) => {
        const url = String(input);
        if (url.includes("/token")) {
          // Simulate user clicking Cancel while token exchange resolves
          cancelled = true;
          return jsonResponse({
            access_token: "acc-cancelled",
            refresh_token: "ref-cancelled",
            expires_in: 3600,
          });
        }
        return jsonResponse({ displayName: "ShouldNotSave" });
      },
    });

    const result = await auth.pollDeviceCodeToken("dc-1", 1, () => cancelled);
    expect(result).toBeNull();
    expect(auth.currentTokens).toBeNull();
    expect(await ts.load()).toBeNull();
  });

  test("pollDeviceCodeToken handles slow_down, transient 503 retry, expiry deadline, and access_denied", async () => {
    const mem = createMemoryStorage();
    const ts = new TokenStorage({
      storage: mem,
      resolveSecretStore: async () => null,
    });
    const sleeps: number[] = [];
    let attempt = 0;

    const auth = new AuthService({
      storage: ts,
      sleepFn: async (ms) => {
        sleeps.push(ms);
      },
      fetchFn: async (input) => {
        const url = String(input);
        if (url.includes("/me")) {
          return jsonResponse({ displayName: "Tester", mail: "t@example.com" });
        }
        attempt++;
        if (attempt === 1) return jsonResponse({ error: "slow_down" }, 400);
        if (attempt === 2) return jsonResponse({ error: "server_error" }, 503);
        return jsonResponse({
          access_token: "ok-acc",
          refresh_token: "ok-ref",
          expires_in: 3600,
        });
      },
    });

    const res = await auth.pollDeviceCodeToken("dc-2", 2, () => false, 60);
    expect(res?.tokens.accessToken).toBe("ok-acc");
    expect(res?.profile.displayName).toBe("Tester");
    // Initial interval 2s -> slow_down (+5s = 7s) -> transient 503 (7s)
    expect(sleeps).toEqual([7000, 7000]);

    // Local expiresIn deadline triggers DeviceCodeExpiredError
    let clock = 1000;
    const expiringAuth = new AuthService({
      storage: ts,
      nowFn: () => clock,
      sleepFn: async (ms) => {
        clock += ms;
      },
      fetchFn: async () => jsonResponse({ error: "authorization_pending" }, 400),
    });
    await expect(
      expiringAuth.pollDeviceCodeToken("dc-3", 5, () => false, 10),
    ).rejects.toThrow(DeviceCodeExpiredError);

    // access_denied triggers DeviceCodeDeniedError
    const deniedAuth = new AuthService({
      storage: ts,
      fetchFn: async () => jsonResponse({ error: "access_denied" }, 400),
    });
    await expect(
      deniedAuth.pollDeviceCodeToken("dc-4", 1, () => false),
    ).rejects.toThrow(DeviceCodeDeniedError);
  });

  test("authStore syncs refreshed tokens and runs onResetSession on signOut & session expiry", async () => {
    const mem = createMemoryStorage();
    const ts = new TokenStorage({
      storage: mem,
      resolveSecretStore: async () => null,
    });
    await ts.save(
      {
        accessToken: "tok-initial",
        refreshToken: "ref-1",
        expiresAt: "2099-01-01T00:00:00.000Z",
      },
      { displayName: "Alice" },
    );

    let mode: "refresh" | "expire" = "refresh";
    const service = new AuthService({
      storage: ts,
      fetchFn: async () => {
        if (mode === "refresh") {
          return jsonResponse({ access_token: "tok-rotated", expires_in: 3600 });
        }
        return jsonResponse({ error: "invalid_grant" }, 400);
      },
    });

    let resetCount = 0;
    const store = createAuthStore(service, {
      onResetSession: () => {
        resetCount++;
      },
    });

    await store.restore();
    expect(store.phase()).toBe("signedIn");
    expect(store.tokens()?.accessToken).toBe("tok-initial");

    // Silent mid-session token refresh updates authStore.tokens()
    await service.ensureTokens({ forceRefresh: true });
    expect(store.tokens()?.accessToken).toBe("tok-rotated");

    // Session expiry drops authStore to signedOut and invokes onResetSession
    mode = "expire";
    await expect(
      service.ensureTokens({ forceRefresh: true }),
    ).rejects.toThrow(SessionExpiredError);
    expect(store.phase()).toBe("signedOut");
    expect(resetCount).toBe(1);

    // Voluntary signOut also invokes onResetSession
    await store.signOut();
    expect(resetCount).toBe(2);
    store.dispose();
  });
});

// ============================================================================
// 5. HTTP 429/503 Retry, GraphService nextLink Guard & Reactive Store Edge Cases
// ============================================================================

describe("HttpClient retries, GraphService guards & Stores", () => {
  test("createGraphFetcher retries GET on 429 (Retry-After) and 503, and respects timeout", async () => {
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
    const auth = new AuthService({ storage: ts });

    const sleeps: number[] = [];
    let calls = 0;
    const fetcher = createGraphFetcher(
      auth,
      async () => {
        calls++;
        if (calls === 1) {
          return jsonResponse({}, 429, { "Retry-After": "2" });
        }
        if (calls === 2) {
          return jsonResponse({}, 503);
        }
        return jsonResponse({ ok: true }, 200);
      },
      5000,
      {
        maxRetries: 2,
        sleepFn: async (ms) => {
          sleeps.push(ms);
        },
      },
    );

    const res = await fetcher("https://graph.microsoft.com/v1.0/me");
    expect(res.status).toBe(200);
    expect(calls).toBe(3);
    expect(sleeps).toEqual([2000, 1000]);

    // External AbortSignal immediately aborts fetchWithTimeout
    const ac = new AbortController();
    ac.abort(new Error("cancelled"));
    await expect(
      fetchWithTimeout(
        "https://graph.microsoft.com/v1.0/me",
        { signal: ac.signal },
        5000,
        async (_url, init) => {
          if (init?.signal?.aborted) throw new Error("AbortError");
          return jsonResponse({});
        },
      ),
    ).rejects.toThrow();
  });

  test("GraphService rejects non-Graph @odata.nextLink origins", async () => {
    const graph = new GraphService(async () =>
      jsonResponse({
        value: [{ id: "f1", name: "A.mp4" }],
        "@odata.nextLink": "https://evil.example.com/steal-token",
      }),
    );
    await expect(graph.listChildren("root")).rejects.toThrow(
      "OneDrive returned an invalid pagination link.",
    );
  });

  test("driveStore guards duplicate folder push on double-click and uses cache on goBack", async () => {
    let listCalls = 0;
    const graph = new GraphService(async (url) => {
      listCalls++;
      const m = url.match(/\/items\/([^/]+)\/children/);
      const id = m ? decodeURIComponent(m[1]) : "root";
      return jsonResponse({
        value: [{ id: `${id}-v1`, name: `${id}.mp4` }],
      });
    });

    const store = createDriveStore(graph);
    await store.openRoot({ id: "root", name: "Root" });
    await store.openFolder({ id: "sub1", name: "Sub 1" });
    // Duplicate push of current top folder must NOT grow stack
    await store.openFolder({ id: "sub1", name: "Sub 1" });
    expect(store.stack()).toHaveLength(2);
    expect(store.currentFolder()?.id).toBe("sub1");

    await store.goBack();
    expect(store.stack()).toHaveLength(1);
    expect(store.currentFolder()?.id).toBe("root");
    expect(listCalls).toBeGreaterThanOrEqual(3);
  });

  test("folderStore, subtitleStyleStore, and playbackStore handle persistence, debounce & errors", async () => {
    // folderStore: corrupt JSON recovery + select + clear
    const folderMem = createMemoryStorage({
      [SELECTED_FOLDER_STORAGE_KEY]: "{not-json",
    });
    const fStore = createFolderStore(folderMem);
    expect(await fStore.load()).toBeNull();
    expect(fStore.loaded()).toBe(true);
    await fStore.select({ id: "dir-1", name: "Movies" });
    expect(fStore.selectedFolder()).toEqual({ id: "dir-1", name: "Movies" });
    await fStore.clear();
    expect(fStore.selectedFolder()).toBeNull();

    // subtitleStyleStore: live preview + flush + reset
    const styleMem = createMemoryStorage();
    const sStore = createSubtitleStyleStore(styleMem, 50);
    sStore.update({ fontSize: 42, outlineEnabled: true });
    expect(sStore.style().fontSize).toBe(42);
    await sStore.flush();
    expect(styleMem.snapshot()[SUBTITLE_STYLE_STORAGE_KEY]).toContain("42");
    await sStore.reset();
    expect(sStore.style().fontSize).toBe(48);
    sStore.dispose();

    // playbackStore: load() swallows storage failure cleanly
    const failingStorage = {
      getItem: async () => {
        throw new Error("disk error");
      },
      setItem: async () => {
        throw new Error("disk error");
      },
      removeItem: async () => {
        throw new Error("disk error");
      },
    };
    const pStore = createPlaybackStore(
      new PlaybackProgressService(failingStorage),
    );
    await pStore.load();
    expect(pStore.recentItems()).toEqual([]);
  });
});
