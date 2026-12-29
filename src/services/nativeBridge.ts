/**
 * [INPUT]: dynamically resolves native module "odvp-native" (SecretStore, MpvRuntime) at runtime
 * [OUTPUT]: exports NativeSecretStore, NativeMpvRuntime, getNativeSecretStore, probeMpvRuntime, and prewarmStreamUrl
 * [POS]: services/ type-safe thin bridge to ext/odvp-native with graceful fallback for headless tests
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

// ============================================================================
// odvp-native Runtime Contract
// ============================================================================

export interface NativeSecretStore {
  protect(plaintext: string): string | null;
  unprotect(ciphertext: string): string | null;
}

export interface NativeMpvRuntime {
  probe(): string;
  prewarmUrl?(url: string): void;
}

interface OdvpNativeModule {
  SecretStore?: NativeSecretStore;
  MpvRuntime?: NativeMpvRuntime;
}

// ============================================================================
// Lazy Native Module Loader
// ============================================================================

let cachedModule: OdvpNativeModule | null = null;
let inflightLoad: Promise<OdvpNativeModule | null> | null = null;
let warnedUnavailable = false;

async function loadOdvpNative(): Promise<OdvpNativeModule | null> {
  if (cachedModule) return cachedModule;
  if (inflightLoad) return inflightLoad;

  inflightLoad = (async () => {
    try {
      const mod = (await import("odvp-native")) as unknown;
      if (mod && typeof mod === "object") {
        cachedModule = mod as OdvpNativeModule;
        return cachedModule;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightLoad = null;
    }
  })();

  return inflightLoad;
}

/**
 * Returns the native DPAPI/Keystore `SecretStore` when available, or `null`
 * in environments where `odvp-native` is absent (such as headless tests).
 */
export async function getNativeSecretStore(): Promise<NativeSecretStore | null> {
  const mod = await loadOdvpNative();
  const store = mod?.SecretStore;
  if (
    store &&
    typeof store.protect === "function" &&
    typeof store.unprotect === "function"
  ) {
    return store;
  }
  if (!warnedUnavailable) {
    warnedUnavailable = true;
    console.warn(
      "[odvp-native] SecretStore is unavailable; sensitive tokens will stay in memory only.",
    );
  }
  return null;
}

/** Probes native libmpv runtime status via `MpvRuntime.probe()`, or returns `null`. */
export async function probeMpvRuntime(): Promise<string | null> {
  const mod = await loadOdvpNative();
  const runtime = mod?.MpvRuntime;
  if (!runtime || typeof runtime.probe !== "function") {
    return null;
  }
  try {
    return runtime.probe();
  } catch {
    return null;
  }
}

/**
 * Hints the native stream proxy to pre-warm a short-TTL `StreamSession` for `url`
 * (e.g., next episode or hovered video). Safe no-op when `odvp-native` or
 * `MpvRuntime.prewarmUrl` is unavailable.
 */
export function prewarmStreamUrl(url: string): void {
  if (!url) return;
  if (cachedModule) {
    try {
      cachedModule.MpvRuntime?.prewarmUrl?.(url);
    } catch {
      // Best-effort pre-warm never throws.
    }
    return;
  }
  void loadOdvpNative()
    .then((mod) => {
      try {
        mod?.MpvRuntime?.prewarmUrl?.(url);
      } catch {
        // Best-effort pre-warm never throws.
      }
    })
    .catch(() => {});
}
