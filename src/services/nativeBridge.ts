/**
 * [INPUT]: dynamically resolves native module "odvp-native" (SecretStore, MpvRuntime, KvStore) at runtime
 * [OUTPUT]: exports NativeSecretStore, NativeMpvRuntime, NativeKvStore, getNativeSecretStore, getNativeKvStore, probeMpvRuntime, and prewarmStreamUrl
 * [POS]: services/ type-safe thin bridge to ext/odvp-native with graceful fallback for headless tests
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

export interface NativeSecretStore {
  protect(plaintext: string): string | null;
  unprotect(ciphertext: string): string | null;
}

export interface NativeMpvRuntime {
  probe(): string;
  prewarmUrl?(url: string): void;
}

export interface NativeKvStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): boolean;
  removeItem(key: string): boolean;
}

interface OdvpNativeModule {
  SecretStore?: NativeSecretStore;
  MpvRuntime?: NativeMpvRuntime;
  KvStore?: NativeKvStore;
}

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

export async function getNativeKvStore(): Promise<NativeKvStore | null> {
  const mod = await loadOdvpNative();
  const kv = mod?.KvStore;
  if (
    kv &&
    typeof kv.getItem === "function" &&
    typeof kv.setItem === "function" &&
    typeof kv.removeItem === "function"
  ) {
    return kv;
  }
  return null;
}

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
