/**
 * [INPUT]: depends on AuthTokens and UserProfile from ../models/auth; depends on nshStorageAdapter from ./storageAdapter; depends on getNativeSecretStore from ./nativeBridge
 * [OUTPUT]: exports TOKEN_STORAGE_KEYS, TokenStorageOptions, TokenStorage class, and singleton tokenStorage instance
 * [POS]: services/ encrypted OAuth token persistence (DPAPI via SecretStore + NSH Storage) with safe in-memory fallback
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

export interface TokenStorageOptions {
  storage?: KeyValueStorage;
  resolveSecretStore?: () => Promise<NativeSecretStore | null>;
}

// ============================================================================
// TokenStorage Implementation
// ============================================================================

/**
 * Persists OAuth tokens encrypted via `SecretStore.protect/unprotect` in NSH
 * `Storage`, while keeping non-secret display profile fields in plaintext.
 *
 * When `SecretStore` is unavailable (e.g. headless test runner), tokens stay
 * strictly in memory and are never written as plaintext to disk.
 */
export class TokenStorage {
  private readonly storage: KeyValueStorage;
  private readonly resolveSecretStore: () => Promise<NativeSecretStore | null>;
  private memoryFallback: AuthTokens | null = null;
  private fallbackWarned = false;
  private writeQueue: Promise<void> | null = null;

  constructor(options?: TokenStorageOptions) {
    this.storage = options?.storage ?? nshStorageAdapter;
    this.resolveSecretStore =
      options?.resolveSecretStore ?? getNativeSecretStore;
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

  /** Saves encrypted tokens (or in-memory fallback) and optional user profile. */
  async save(tokens: AuthTokens, profile?: UserProfile): Promise<void> {
    return this.enqueue(async () => {
      const secretStore = await this.resolveSecretStore();
      let persistedEncrypted = false;

      if (secretStore) {
        try {
          const encBundle = secretStore.protect(JSON.stringify(tokens));
          if (encBundle !== null) {
            await this.storage.setItem(TOKEN_STORAGE_KEYS.bundle, encBundle);
            await this.removeLegacySecretKeys();
            this.memoryFallback = null;
            persistedEncrypted = true;
          }
        } catch {
          persistedEncrypted = false;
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

  /** Loads and decrypts stored tokens (single DPAPI bundle with legacy 3-key migration), or returns `null`. */
  async load(): Promise<AuthTokens | null> {
    if (this.writeQueue) await this.writeQueue;
    if (this.memoryFallback) {
      return { ...this.memoryFallback };
    }

    const encBundle = await this.storage.getItem(TOKEN_STORAGE_KEYS.bundle);
    if (encBundle) {
      const secretStore = await this.resolveSecretStore();
      if (!secretStore) {
        this.warnFallbackOnce();
        return null;
      }
      try {
        const plain = secretStore.unprotect(encBundle);
        if (plain) {
          const parsed: unknown = JSON.parse(plain);
          if (parsed && typeof parsed === "object") {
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
          }
        }
      } catch {
        // Fall through to purge corrupt bundle.
      }
      await this.enqueue(() => this.removeSecretKeys());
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
        await this.enqueue(() => this.removeSecretKeys());
        return null;
      }
      const migrated: AuthTokens = { accessToken, refreshToken, expiresAt };
      // Silently migrate to single bundle so subsequent boots need only 1 DPAPI call.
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
      return migrated;
    } catch {
      // Corrupt or different-user DPAPI blob: purge stale ciphertext and treat as signed out.
      await this.enqueue(() => this.removeSecretKeys());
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

  private async removeLegacySecretKeys(): Promise<void> {
    await Promise.all([
      this.storage.removeItem(TOKEN_STORAGE_KEYS.accessToken),
      this.storage.removeItem(TOKEN_STORAGE_KEYS.refreshToken),
      this.storage.removeItem(TOKEN_STORAGE_KEYS.expiresAt),
    ]);
  }

  private async removeSecretKeys(): Promise<void> {
    await Promise.all([
      this.storage.removeItem(TOKEN_STORAGE_KEYS.bundle),
      this.removeLegacySecretKeys(),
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
