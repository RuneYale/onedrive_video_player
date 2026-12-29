/**
 * [INPUT]: depends on describe, test, expect from "nsh/test"; depends on AuthService, GraphService, DOWNLOAD_URL_TTL_MS, PlaybackProgressService, createMemoryStorage, TokenStorage, TOKEN_STORAGE_KEYS from ../src/services/; depends on createDriveStore, DRIVE_CACHE_STORAGE_KEY, DRIVE_FRESH_TTL_MS from ../src/stores/driveStore
 * [OUTPUT]: executable NSH headless unit test suite verifying 0ms URL caching, disk SWR folder cache, request coalescing, optimistic session restore, single DPAPI bundle migration, and in-memory progress caching
 * [POS]: tests/ performance optimization regression suite complementing tests/core.test.ts and tests/core_edge_cases.test.ts
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { describe, expect, test } from "nsh/test";

import { AuthService } from "../src/services/authService.ts";
import {
  DOWNLOAD_URL_TTL_MS,
  GraphService,
} from "../src/services/graphService.ts";
import { PlaybackProgressService } from "../src/services/playbackProgressService.ts";
import { createMemoryStorage } from "../src/services/storageAdapter.ts";
import {
  TOKEN_STORAGE_KEYS,
  TokenStorage,
} from "../src/services/tokenStorage.ts";
import {
  createDriveStore,
  DRIVE_CACHE_STORAGE_KEY,
  DRIVE_FRESH_TTL_MS,
} from "../src/stores/driveStore.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function makeFakeSecretStore() {
  return {
    protect: (p: string) => `enc:${p}`,
    unprotect: (c: string) => (c.startsWith("enc:") ? c.slice(4) : null),
  };
}

describe("Performance optimizations", () => {
  test("GraphService primes 45-min TTL download URL cache from listChildren, deduplicates, and supports forceRefresh", async () => {
    let now = 1_000_000;
    let urlFetches = 0;
    const graph = new GraphService(
      async (url) => {
        if (url.includes("/children")) {
          return jsonResponse({
            value: [
              {
                id: "v-primed",
                name: "Ep1.mp4",
                "@microsoft.graph.downloadUrl":
                  "https://cdn.example.com/ep1-v1.mp4",
              },
            ],
          });
        }
        urlFetches++;
        return jsonResponse({
          id: "v-primed",
          "@microsoft.graph.downloadUrl": `https://cdn.example.com/ep1-v${urlFetches + 1}.mp4`,
        });
      },
      () => now,
    );

    const items = await graph.listChildren("root");
    expect(items[0].downloadUrl).toBe("https://cdn.example.com/ep1-v1.mp4");
    expect(graph.getCachedDownloadUrl("v-primed")).toBe(
      "https://cdn.example.com/ep1-v1.mp4",
    );

    // 0ms cache hit with zero network requests
    expect(await graph.getDownloadUrl("v-primed")).toBe(
      "https://cdn.example.com/ep1-v1.mp4",
    );
    expect(urlFetches).toBe(0);

    // forceRefresh bypasses cache
    expect(
      await graph.getDownloadUrl("v-primed", { forceRefresh: true }),
    ).toBe("https://cdn.example.com/ep1-v2.mp4");
    expect(urlFetches).toBe(1);

    // TTL expiry triggers fresh fetch and coalesces concurrent calls
    now += DOWNLOAD_URL_TTL_MS + 1;
    expect(graph.getCachedDownloadUrl("v-primed")).toBeNull();
    const [u1, u2] = await Promise.all([
      graph.getDownloadUrl("v-primed"),
      graph.prefetchDownloadUrl("v-primed"),
    ]);
    expect(u1).toBe("https://cdn.example.com/ep1-v3.mp4");
    expect(u2).toBe("https://cdn.example.com/ep1-v3.mp4");
    expect(urlFetches).toBe(2);
  });

  test("driveStore hydrates disk SWR cache, skips fresh (<30s) fetches, coalesces in-flight calls, and prefetches", async () => {
    let now = 100_000;
    let fetches = 0;
    const mem = createMemoryStorage();
    const graph = new GraphService(async (url) => {
      fetches++;
      const m = url.match(/\/items\/([^/]+)\/children/);
      const id = m ? decodeURIComponent(m[1]) : "root";
      return jsonResponse({
        value: [{ id: `${id}-file`, name: `${id}.mp4` }],
      });
    });

    const store1 = createDriveStore(graph, mem, () => now);
    await store1.openRoot({ id: "root", name: "Library" });
    expect(fetches).toBe(1);

    // Navigating back within 30s hits fresh cache with 0 extra network calls
    await store1.openFolder({ id: "sub1", name: "Sub 1" });
    expect(fetches).toBe(2);
    await store1.goBack();
    expect(fetches).toBe(2);

    // Explicit refresh always forces a network fetch
    await store1.refresh();
    expect(fetches).toBe(3);

    // Concurrent listFolderOnce calls coalesce into 1 Graph request
    now += DRIVE_FRESH_TTL_MS + 1;
    const [a, b] = await Promise.all([
      store1.listFolderOnce("shared"),
      store1.listFolderOnce("shared"),
    ]);
    expect(a[0].id).toBe("shared-file");
    expect(b[0].id).toBe("shared-file");
    expect(fetches).toBe(4);

    // Wait a tick for disk persistence, then hydrate a brand-new cold store
    await Promise.resolve();
    await Promise.resolve();
    expect(mem.snapshot()[DRIVE_CACHE_STORAGE_KEY]).toBeDefined();

    const store2 = createDriveStore(graph, mem, () => now);
    await store2.hydrateCache();
    expect(store2.getCachedListing("root")?.[0].id).toBe("root-file");

    // prefetchFolder warms cache silently and coalesces with subsequent listFolderOnce
    const fetchesBeforePrefetch = fetches;
    store2.prefetchFolder("hover-dir");
    const prefetched = await store2.listFolderOnce("hover-dir");
    expect(prefetched[0].id).toBe("hover-dir-file");
    expect(fetches).toBe(fetchesBeforePrefetch + 1);
    expect(store2.getCachedListing("hover-dir")?.[0].id).toBe("hover-dir-file");
  });

  test("AuthService.restoreSession returns optimistically without blocking on expired token refresh", async () => {
    const mem = createMemoryStorage();
    const ts = new TokenStorage({
      storage: mem,
      resolveSecretStore: async () => makeFakeSecretStore(),
    });
    await ts.save(
      {
        accessToken: "expired-acc",
        refreshToken: "valid-ref",
        expiresAt: "2020-01-01T00:00:00.000Z",
      },
      { displayName: "FastUser" },
    );

    let releaseRefresh!: (res: Response) => void;
    const auth = new AuthService({
      storage: ts,
      fetchFn: () =>
        new Promise<Response>((resolve) => {
          releaseRefresh = resolve;
        }),
    });

    // restoreSession resolves immediately while background refresh is still pending
    const restored = await auth.restoreSession();
    expect(restored?.tokens.accessToken).toBe("expired-acc");
    expect(restored?.profile.displayName).toBe("FastUser");

    // Background refresh completes and updates currentTokens
    releaseRefresh(
      jsonResponse({ access_token: "fresh-acc", expires_in: 3600 }),
    );
    await Promise.resolve();
    await Promise.resolve();
    const ens = await auth.ensureTokens();
    expect(ens.accessToken).toBe("fresh-acc");
  });

  test("TokenStorage migrates legacy 3-key DPAPI blobs to single bundle and PlaybackProgressService avoids redundant disk reads", async () => {
    let unprotectCalls = 0;
    const secret = {
      protect: (p: string) => `enc:${p}`,
      unprotect: (c: string) => {
        unprotectCalls++;
        return c.startsWith("enc:") ? c.slice(4) : null;
      },
    };
    const mem = createMemoryStorage({
      [TOKEN_STORAGE_KEYS.accessToken]: "enc:leg-acc",
      [TOKEN_STORAGE_KEYS.refreshToken]: "enc:leg-ref",
      [TOKEN_STORAGE_KEYS.expiresAt]: "enc:2099-01-01T00:00:00.000Z",
    });
    const ts = new TokenStorage({
      storage: mem,
      resolveSecretStore: async () => secret,
    });

    const loaded = await ts.load();
    expect(loaded?.accessToken).toBe("leg-acc");
    expect(unprotectCalls).toBe(3);

    // Subsequent load uses migrated single DPAPI bundle (only 1 unprotect call)
    unprotectCalls = 0;
    const reloaded = await ts.load();
    expect(reloaded?.accessToken).toBe("leg-acc");
    expect(unprotectCalls).toBe(1);
    expect(mem.snapshot()[TOKEN_STORAGE_KEYS.bundle]).toBeDefined();
    expect(mem.snapshot()[TOKEN_STORAGE_KEYS.accessToken]).toBeUndefined();

    // PlaybackProgressService reads disk only once across multiple saves/reads
    let diskReads = 0;
    const baseMem = createMemoryStorage();
    const countingStorage = {
      getItem: async (k: string) => {
        diskReads++;
        return baseMem.getItem(k);
      },
      setItem: (k: string, v: string) => baseMem.setItem(k, v),
      removeItem: (k: string) => baseMem.removeItem(k),
    };
    const progSvc = new PlaybackProgressService(countingStorage);
    await progSvc.save("v1", 20, 100);
    await progSvc.save("v1", 40, 100);
    await progSvc.all();
    expect(diskReads).toBe(1);
  });
});
