/**
 * [INPUT]: dynamically resolves native module "odvp-native" (SecretStore, MpvRuntime) at runtime
 * [OUTPUT]: exports NativeSecretStore, NativeMpvRuntime, getNativeSecretStore, and probeMpvRuntime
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
}

interface OdvpNativeModule {
  SecretStore?: NativeSecretStore;
  MpvRuntime?: NativeMpvRuntime;
}

// ============================================================================
// Lazy Native Module Loader
// ============================================================================

const NATIVE_MODULE_SPECIFIER: string = "odvp-native";

let cachedModulePromise: Promise<OdvpNativeModule | null> | null = null;
let warnedUnavailable = false;

async function loadOdvpNative(): Promise<OdvpNativeModule | null> {
  if (cachedModulePromise) return cachedModulePromise;
  cachedModulePromise = (async () => {
    try {
      const mod = (await import(NATIVE_MODULE_SPECIFIER)) as unknown;
      if (mod && typeof mod === "object") {
        return mod as OdvpNativeModule;
      }
      return null;
    } catch {
      return null;
    }
  })();
  return cachedModulePromise;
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
