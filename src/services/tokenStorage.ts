/**
 * [INPUT]: depends on AuthTokens and UserProfile from ../models/auth; dynamically imports SecureStorage from nsh-secure-storage and rustBackend from nsh-secure-storage/rust; depends on nshStorageAdapter from ./storageAdapter; depends on getNativeSecretStore from ./nativeBridge
 * [OUTPUT]: exports TOKEN_STORAGE_KEYS, SecureKeyValueStore, TokenStorageOptions, TokenStorage class, and singleton tokenStorage instance
 * [POS]: services/ encrypted OAuth token persistence (primary: nsh-secure-storage OS vault loaded dynamically; automatic one-time migration from legacy odvp-native DPAPI blobs) with safe in-memory fallback
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import type { AuthTokens, UserProfile } from "../models/auth.ts";
import {
  getNativeSecretStore,
  type NativeSecretStore,
} from "./nativeBridge.ts";
import { type KeyValueStorage, nshStorageAdapter } from "./storageAdapter.ts";

// ============================================================================
// Storage Key Registry
// ============================================================================

export const TOKEN_STORAGE_KEYS = {
  bundle: "odvp_secret_bundle_v1",
  accessToken: "odvp_secret_odvp_access_token",
  refreshToken: "odvp_secret_odvp_refresh_token",
  expiresAt: "odvp_secret_odvp_expires_at",
  userName: "odvp_user_name",
  userEmail: "odvp_user_email",
} as const;

export interface SecureKeyValueStore {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface TokenStorageOptions {
  storage?: KeyValueStorage;
  resolveSecretStore?: () => Promise<NativeSecretStore | null>;
  secureStore?: SecureKeyValueStore | null;
}

const DEFAULT_STORE_NAME = "com.odvp.player";
let cachedDefaultSecureStore: SecureKeyValueStore | null | undefined;
let inflightDefaultSecureStore: Promise<SecureKeyValueStore | null> | null =
  null;

async function getDefaultSecureStore(): Promise<SecureKeyValueStore | null> {
  if (cachedDefaultSecureStore !== undefined) return cachedDefaultSecureStore;
  if (inflightDefaultSecureStore) return inflightDefaultSecureStore;

  inflightDefaultSecureStore = (async () => {
    try {
      const [{ SecureStorage }, { rustBackend }] = await Promise.all([
        import("nsh-secure-storage"),
        import("nsh-secure-storage/rust"),
      ]);
      const vault = new SecureStorage({
        backend: rustBackend,
        storeName: DEFAULT_STORE_NAME,
      });
      cachedDefaultSecureStore = {
        read: (key) => vault.read({ key }),
        write: (key, value) => vault.write({ key, value }),
        delete: (key) => vault.delete({ key }),
      };
    } catch {
      cachedDefaultSecureStore = null;
    } finally {
      inflightDefaultSecureStore = null;
    }
    return cachedDefaultSecureStore;
  })();

  return inflightDefaultSecureStore;
}

function parseTokensJson(plain: string | null): AuthTokens | null {
  if (!plain) return null;
  try {
    const parsed: unknown = JSON.parse(plain);
    if (!parsed || typeof parsed !== "object") return null;
    const rec = parsed as Record<string, unknown>;
    const accessToken = rec["accessToken"];
    const refreshToken = rec["refreshToken"];
    const expiresAt = rec["expiresAt"];
    if (
      typeof accessToken === "string" &&
      accessToken.length > 0 &&
      typeof refreshToken === "string" &&
      refreshToken.length > 0 &&
      typeof expiresAt === "string" &&
      Number.isFinite(Date.parse(expiresAt))
    ) {
      return { accessToken, refreshToken, expiresAt };
    }
    return null;
  } catch {
    return null;
  }
}

// ============================================================================
// TokenStorage Implementation
// ============================================================================

/**
 * Persists OAuth tokens in the OS secret vault via `nsh-secure-storage`
 * (Credential Manager on Windows, AndroidKeyStore on Android, Keychain on
 * Apple, Secret Service on Linux), while transparently migrating legacy
 * `odvp-native` DPAPI blobs on first load.
 *
 * When neither backend is available (e.g. headless test runner), tokens stay
 * strictly in memory and are never written as plaintext to disk.
 */
export class TokenStorage {
  private readonly storage: KeyValueStorage;
  private readonly resolveSecretStore: () => Promise<NativeSecretStore | null>;
  private readonly explicitSecureStore: SecureKeyValueStore | null | undefined;
  private readonly useDefaultSecureStore: boolean;
  private memoryFallback: AuthTokens | null = null;
  private fallbackWarned = false;
  private writeQueue: Promise<void> | null = null;

  constructor(options?: TokenStorageOptions) {
    this.storage = options?.storage ?? nshStorageAdapter;
    this.resolveSecretStore =
      options?.resolveSecretStore ?? getNativeSecretStore;
    this.explicitSecureStore = options?.secureStore;
    // Preserve unit-test mocks that only inject `resolveSecretStore` or `storage`.
    this.useDefaultSecureStore =
      options?.secureStore === undefined &&
      options?.resolveSecretStore === undefined &&
      options?.storage === undefined;
  }

  private async getSecureStore(): Promise<SecureKeyValueStore | null> {
    if (this.explicitSecureStore !== undefined) {
      return this.explicitSecureStore;
    }
    return this.useDefaultSecureStore ? getDefaultSecureStore() : null;
  }

  /** Serializes mutating save/clear operations so concurrent calls cannot interleave. */
  private enqueue(mutation: () => Promise<void>): Promise<void> {
    const previous = this.writeQueue;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.writeQueue = gate;

    return (async () => {
      try {
        if (previous) await previous;
        await mutation();
      } finally {
        if (this.writeQueue === gate) {
          this.writeQueue = null;
        }
        release();
      }
    })();
  }

  /** Saves encrypted tokens (preferring `nsh-secure-storage`) and optional user profile. */
  async save(tokens: AuthTokens, profile?: UserProfile): Promise<void> {
    return this.enqueue(async () => {
      let persistedEncrypted = false;
      const serialized = JSON.stringify(tokens);

      const vault = await this.getSecureStore();
      if (vault) {
        try {
          await vault.write(TOKEN_STORAGE_KEYS.bundle, serialized);
          await this.removeLegacyStorageSecrets();
          this.memoryFallback = null;
          persistedEncrypted = true;
        } catch {
          persistedEncrypted = false;
        }
      }

      if (!persistedEncrypted) {
        const secretStore = await this.resolveSecretStore();
        if (secretStore) {
          try {
            const encBundle = secretStore.protect(serialized);
            if (encBundle !== null) {
              await this.storage.setItem(TOKEN_STORAGE_KEYS.bundle, encBundle);
              await this.removeLegacySecretKeys();
              await this.deleteFromVault(vault);
              this.memoryFallback = null;
              persistedEncrypted = true;
            }
          } catch {
            persistedEncrypted = false;
          }
        }
      }

      if (!persistedEncrypted) {
        this.warnFallbackOnce();
        this.memoryFallback = { ...tokens };
        // Never leave stale ciphertext or plaintext token keys behind.
        await this.removeSecretKeys();
      }

      if (profile?.displayName !== undefined) {
        await this.storage.setItem(
          TOKEN_STORAGE_KEYS.userName,
          profile.displayName,
        );
      }
      if (profile?.email !== undefined) {
        await this.storage.setItem(TOKEN_STORAGE_KEYS.userEmail, profile.email);
      }
    });
  }

  /** Loads tokens from `nsh-secure-storage`, migrating legacy DPAPI blobs transparently if found. */
  async load(): Promise<AuthTokens | null> {
    if (this.writeQueue) await this.writeQueue;
    if (this.memoryFallback) {
      return { ...this.memoryFallback };
    }

    const vault = await this.getSecureStore();
    if (vault) {
      try {
        const raw = await vault.read(TOKEN_STORAGE_KEYS.bundle);
        if (raw !== null) {
          const parsed = parseTokensJson(raw);
          if (parsed) return parsed;
          // Corrupt vault entry: purge so caller treats session as signed out.
          await this.enqueue(() => this.deleteFromVault(vault));
        }
      } catch {
        // Fall through to legacy DPAPI lookup if OS vault is temporarily unavailable.
      }
    }

    const legacy = await this.loadLegacyTokens();
    if (!legacy) return null;

    if (vault) {
      // One-time silent migration from legacy DPAPI blob to nsh-secure-storage.
      void this.enqueue(async () => {
        try {
          await vault.write(TOKEN_STORAGE_KEYS.bundle, JSON.stringify(legacy));
          await this.removeLegacyStorageSecrets();
        } catch {
          // Best-effort migration; legacy DPAPI blob stays intact on failure.
        }
      });
    }

    return legacy;
  }

  private async loadLegacyTokens(): Promise<AuthTokens | null> {
    const encBundle = await this.storage.getItem(TOKEN_STORAGE_KEYS.bundle);
    if (encBundle) {
      const secretStore = await this.resolveSecretStore();
      if (!secretStore) {
        this.warnFallbackOnce();
        return null;
      }
      try {
        const parsed = parseTokensJson(secretStore.unprotect(encBundle));
        if (parsed) return parsed;
      } catch {
        // Fall through to purge corrupt bundle.
      }
      await this.enqueue(() => this.removeLegacyStorageSecrets());
      return null;
    }

    // Legacy 3-key fallback & transparent migration to single DPAPI bundle.
    const [encAccess, encRefresh, encExpires] = await Promise.all([
      this.storage.getItem(TOKEN_STORAGE_KEYS.accessToken),
      this.storage.getItem(TOKEN_STORAGE_KEYS.refreshToken),
      this.storage.getItem(TOKEN_STORAGE_KEYS.expiresAt),
    ]);
    if (!encAccess || !encRefresh || !encExpires) {
      return null;
    }

    const secretStore = await this.resolveSecretStore();
    if (!secretStore) {
      this.warnFallbackOnce();
      return null;
    }

    try {
      const accessToken = secretStore.unprotect(encAccess);
      const refreshToken = secretStore.unprotect(encRefresh);
      const expiresAt = secretStore.unprotect(encExpires);
      if (
        !accessToken ||
        !refreshToken ||
        !expiresAt ||
        !Number.isFinite(Date.parse(expiresAt))
      ) {
        await this.enqueue(() => this.removeLegacyStorageSecrets());
        return null;
      }
      const migrated: AuthTokens = { accessToken, refreshToken, expiresAt };
      // Silently migrate to single bundle when no OS vault is active.
      if (!(await this.getSecureStore())) {
        void this.enqueue(async () => {
          try {
            const nextBundle = secretStore.protect(JSON.stringify(migrated));
            if (nextBundle !== null) {
              await this.storage.setItem(TOKEN_STORAGE_KEYS.bundle, nextBundle);
              await this.removeLegacySecretKeys();
            }
          } catch {
            // Best-effort migration; legacy keys remain intact on failure.
          }
        });
      }
      return migrated;
    } catch {
      // Corrupt or different-user DPAPI blob: purge stale ciphertext and treat as signed out.
      await this.enqueue(() => this.removeLegacyStorageSecrets());
      return null;
    }
  }

  /** Reads non-secret display name and email stored in plaintext. */
  async loadProfile(): Promise<UserProfile> {
    if (this.writeQueue) await this.writeQueue;
    const [name, email] = await Promise.all([
      this.storage.getItem(TOKEN_STORAGE_KEYS.userName),
      this.storage.getItem(TOKEN_STORAGE_KEYS.userEmail),
    ]);
    return {
      ...(name ? { displayName: name } : {}),
      ...(email ? { email } : {}),
    };
  }

  /** Convenience reader for stored user display name. */
  async userName(): Promise<string | null> {
    if (this.writeQueue) await this.writeQueue;
    return this.storage.getItem(TOKEN_STORAGE_KEYS.userName);
  }

  /** Convenience reader for stored user email. */
  async userEmail(): Promise<string | null> {
    if (this.writeQueue) await this.writeQueue;
    return this.storage.getItem(TOKEN_STORAGE_KEYS.userEmail);
  }

  /** Clears encrypted tokens, in-memory fallback, and user profile keys. */
  async clear(): Promise<void> {
    return this.enqueue(async () => {
      this.memoryFallback = null;
      await Promise.all([
        this.removeSecretKeys(),
        this.storage.removeItem(TOKEN_STORAGE_KEYS.userName),
        this.storage.removeItem(TOKEN_STORAGE_KEYS.userEmail),
      ]);
    });
  }

  private async deleteFromVault(
    vault: SecureKeyValueStore | null,
  ): Promise<void> {
    if (!vault) return;
    try {
      await vault.delete(TOKEN_STORAGE_KEYS.bundle);
    } catch {
      // Best-effort cleanup.
    }
  }

  private async removeLegacySecretKeys(): Promise<void> {
    await Promise.all([
      this.storage.removeItem(TOKEN_STORAGE_KEYS.accessToken),
      this.storage.removeItem(TOKEN_STORAGE_KEYS.refreshToken),
      this.storage.removeItem(TOKEN_STORAGE_KEYS.expiresAt),
    ]);
  }

  private async removeLegacyStorageSecrets(): Promise<void> {
    await Promise.all([
      this.storage.removeItem(TOKEN_STORAGE_KEYS.bundle),
      this.removeLegacySecretKeys(),
    ]);
  }

  private async removeSecretKeys(): Promise<void> {
    await Promise.all([
      this.deleteFromVault(await this.getSecureStore()),
      this.removeLegacyStorageSecrets(),
    ]);
  }

  private warnFallbackOnce(): void {
    if (this.fallbackWarned) return;
    this.fallbackWarned = true;
    console.warn(
      "[TokenStorage] SecretStore unavailable or protect failed; keeping tokens in memory only.",
    );
  }
}

export const tokenStorage = new TokenStorage();
