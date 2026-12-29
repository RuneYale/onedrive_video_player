/**
 * [INPUT]: depends on batch, computed, signal from "nsh"; depends on auth/error models from ../models; depends on AuthService and authService from ../services/authService; depends on driveStore and folderStore for singleton session reset cleanup
 * [OUTPUT]: exports AuthStore, AuthStoreOptions, createAuthStore factory, and singleton authStore
 * [POS]: stores/ reactive authentication lifecycle container managing restore, device-code polling with generation cancellation, token-refresh sync, session-expiry reaction, and cross-store sign-out cleanup
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { type Accessor, batch, computed, signal } from "nsh";

import type {
  AuthPhase,
  AuthTokens,
  DeviceCodeResponse,
  UserProfile,
} from "../models/auth.ts";
import { toAppError } from "../models/errors.ts";
import { AuthService, authService } from "../services/authService.ts";
import { graphService } from "../services/graphService.ts";
import { driveStore } from "./driveStore.ts";
import { folderStore } from "./folderStore.ts";

// ============================================================================
// AuthStore Contract & Factory
// ============================================================================

export interface AuthStore {
  readonly phase: Accessor<AuthPhase>;
  readonly tokens: Accessor<AuthTokens | null>;
  readonly profile: Accessor<UserProfile | null>;
  readonly deviceCode: Accessor<DeviceCodeResponse | null>;
  readonly error: Accessor<string | null>;
  readonly isSignedIn: Accessor<boolean>;
  readonly isChecking: Accessor<boolean>;
  readonly isPolling: Accessor<boolean>;

  restore(): Promise<void>;
  startSignIn(): Promise<void>;
  cancelSignIn(): void;
  signOut(): Promise<void>;
  clearError(): void;
  dispose(): void;
}

export interface AuthStoreOptions {
  /** Invoked on voluntary sign-out and unrecoverable session expiry to purge account-scoped state. */
  onResetSession?: () => void | Promise<void>;
}

export function createAuthStore(
  service: AuthService = authService,
  options?: AuthStoreOptions,
): AuthStore {
  const phase = signal<AuthPhase>("checking");
  const tokens = signal<AuthTokens | null>(null);
  const profile = signal<UserProfile | null>(null);
  const deviceCode = signal<DeviceCodeResponse | null>(null);
  const error = signal<string | null>(null);

  const isSignedIn = computed(() => phase() === "signedIn");
  const isChecking = computed(() => phase() === "checking");
  const isPolling = computed(() => phase() === "polling");

  let pollGen = 0;

  async function runResetSession(): Promise<void> {
    try {
      await options?.onResetSession?.();
    } catch {
      // Never let downstream store cleanup block sign-out transitions.
    }
  }

  const unsubExpired = service.onSessionExpired((expiredErr) => {
    pollGen++;
    batch(() => {
      phase.set("signedOut");
      tokens.set(null);
      profile.set(null);
      deviceCode.set(null);
      error.set(expiredErr.message);
    });
    void runResetSession();
  });

  const unsubRefreshed = service.onTokensRefreshed((refreshed) => {
    if (phase() === "signedIn") {
      tokens.set(refreshed);
    }
  });

  async function restore(): Promise<void> {
    const gen = ++pollGen;
    batch(() => {
      phase.set("checking");
      error.set(null);
    });
    try {
      const restored = await service.restoreSession();
      if (gen !== pollGen) return;
      if (restored) {
        batch(() => {
          tokens.set(restored.tokens);
          profile.set(restored.profile);
          deviceCode.set(null);
          error.set(null);
          phase.set("signedIn");
        });
      } else {
        batch(() => {
          tokens.set(null);
          profile.set(null);
          deviceCode.set(null);
          phase.set("signedOut");
        });
      }
    } catch {
      if (gen !== pollGen) return;
      batch(() => {
        tokens.set(null);
        profile.set(null);
        deviceCode.set(null);
        phase.set("signedOut");
      });
    }
  }

  async function startSignIn(): Promise<void> {
    const gen = ++pollGen;
    batch(() => {
      error.set(null);
      deviceCode.set(null);
    });

    let dc: DeviceCodeResponse;
    try {
      dc = await service.requestDeviceCode();
    } catch (err) {
      if (gen !== pollGen) return;
      batch(() => {
        phase.set("signedOut");
        error.set(toAppError(err).message);
      });
      return;
    }

    if (gen !== pollGen) return;
    batch(() => {
      deviceCode.set(dc);
      phase.set("polling");
      error.set(null);
    });

    try {
      const result = await service.pollDeviceCodeToken(
        dc.deviceCode,
        dc.interval,
        () => gen !== pollGen,
        dc.expiresIn,
      );
      if (gen !== pollGen || !result) return;
      batch(() => {
        tokens.set(result.tokens);
        profile.set(result.profile);
        deviceCode.set(null);
        error.set(null);
        phase.set("signedIn");
      });
    } catch (err) {
      if (gen !== pollGen) return;
      batch(() => {
        deviceCode.set(null);
        phase.set("signedOut");
        error.set(toAppError(err).message);
      });
    }
  }

  function cancelSignIn(): void {
    pollGen++;
    batch(() => {
      deviceCode.set(null);
      error.set(null);
      if (phase() === "polling") {
        phase.set("signedOut");
      }
    });
  }

  async function signOut(): Promise<void> {
    pollGen++;
    await service.signOut();
    await runResetSession();
    batch(() => {
      tokens.set(null);
      profile.set(null);
      deviceCode.set(null);
      error.set(null);
      phase.set("signedOut");
    });
  }

  function clearError(): void {
    error.set(null);
  }

  function dispose(): void {
    pollGen++;
    unsubExpired();
    unsubRefreshed();
  }

  return {
    phase,
    tokens,
    profile,
    deviceCode,
    error,
    isSignedIn,
    isChecking,
    isPolling,
    restore,
    startSignIn,
    cancelSignIn,
    signOut,
    clearError,
    dispose,
  };
}

export const authStore: AuthStore = createAuthStore(authService, {
  onResetSession: async () => {
    graphService.clearDownloadUrlCache();
    driveStore.reset();
    await folderStore.clear();
  },
});
