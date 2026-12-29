/**
 * [INPUT]: depends on AuthConfig from ../config/auth; depends on auth models and error classes from ../models; depends on TokenStorage from ./tokenStorage
 * [OUTPUT]: exports FetchLike, AuthServiceOptions, EnsureTokensOptions, RestoredSession, SessionExpiredListener, TokensRefreshedListener, AuthService class, and singleton authService
 * [POS]: services/ OAuth 2.0 Device Code Grant, single-flight token refresh, profile lookup, and session expiry event emitter
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { AuthConfig } from "../config/auth.ts";
import {
  type AuthResult,
  type AuthTokens,
  type DeviceCodeResponse,
  isTokenExpired,
  parseAuthTokensResponse,
  parseDeviceCodeResponse,
  type UserProfile,
} from "../models/auth.ts";
import {
  appErrorFromHttpStatus,
  AuthError,
  DeviceCodeDeniedError,
  DeviceCodeExpiredError,
  DeviceCodePendingError,
  DeviceCodeSlowDownError,
  NetworkError,
  NotAuthenticatedError,
  RateLimitError,
  ServerError,
  SessionExpiredError,
  toAppError,
} from "../models/errors.ts";
import { TokenStorage, tokenStorage } from "./tokenStorage.ts";

// ============================================================================
// Types & Helpers
// ============================================================================

export type FetchLike = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export interface AuthServiceOptions {
  storage?: TokenStorage;
  fetchFn?: FetchLike;
  sleepFn?: (ms: number) => Promise<void>;
  timeoutMs?: number;
  nowFn?: () => number;
}

export interface EnsureTokensOptions {
  forceRefresh?: boolean;
  staleAccessToken?: string;
}

export interface RestoredSession {
  tokens: AuthTokens;
  profile: UserProfile;
}

export type SessionExpiredListener = (error: SessionExpiredError) => void;
export type TokensRefreshedListener = (tokens: AuthTokens) => void;

const DEFAULT_AUTH_TIMEOUT_MS = 30_000;
const MAX_CONSECUTIVE_POLL_TRANSIENT_ERRORS = 3;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function readJsonSafe(response: Response): Promise<Record<string, unknown> | null> {
  try {
    const data: unknown = await response.json();
    return data && typeof data === "object"
      ? (data as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

// ============================================================================
// AuthService
// ============================================================================

/**
 * OAuth 2.0 Device Authorization Grant + single-flight silent token refresh
 * against the Microsoft Entra ID identity platform.
 */
export class AuthService {
  private readonly storage: TokenStorage;
  private readonly fetchFn: FetchLike;
  private readonly sleepFn: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;
  private readonly nowFn: () => number;

  private current: AuthTokens | null = null;
  /** Monotonic generation bumped on sign-out / session drop to fence in-flight writes. */
  private sessionGen = 0;
  /** Single-flight lock so concurrent callers share one refresh request. */
  private refreshing: Promise<AuthTokens> | null = null;
  private readonly expiredListeners = new Set<SessionExpiredListener>();
  private readonly refreshedListeners = new Set<TokensRefreshedListener>();

  constructor(options?: AuthServiceOptions) {
    this.storage = options?.storage ?? tokenStorage;
    this.fetchFn = options?.fetchFn ?? ((input, init) => fetch(input, init));
    this.sleepFn = options?.sleepFn ?? defaultSleep;
    this.timeoutMs = options?.timeoutMs ?? DEFAULT_AUTH_TIMEOUT_MS;
    this.nowFn = options?.nowFn ?? (() => Date.now());
  }

  /** Latest tokens currently held in memory, or `null` when signed out. */
  get currentTokens(): AuthTokens | null {
    return this.current;
  }

  /** Subscribes to unrecoverable session-expiry drops; returns unsubscribe fn. */
  onSessionExpired(listener: SessionExpiredListener): () => void {
    this.expiredListeners.add(listener);
    return () => {
      this.expiredListeners.delete(listener);
    };
  }

  /** Subscribes to successful silent token refreshes; returns unsubscribe fn. */
  onTokensRefreshed(listener: TokensRefreshedListener): () => void {
    this.refreshedListeners.add(listener);
    return () => {
      this.refreshedListeners.delete(listener);
    };
  }

  /** Requests a user-facing device code for browser sign-in. */
  async requestDeviceCode(): Promise<DeviceCodeResponse> {
    const body = new URLSearchParams({
      client_id: AuthConfig.clientId,
      scope: AuthConfig.scopesString,
    }).toString();

    const response = await this.timedFetch(AuthConfig.deviceCodeEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });

    const data = await readJsonSafe(response);
    if (!response.ok || !data) {
      throw appErrorFromHttpStatus(response.status, data);
    }
    return parseDeviceCodeResponse(data);
  }

  /**
   * Executes a single poll against the token endpoint for `deviceCode`,
   * returning parsed `AuthTokens` without mutating session state or storage.
   */
  private async exchangeDeviceCode(deviceCode: string): Promise<AuthTokens> {
    const body = new URLSearchParams({
      client_id: AuthConfig.clientId,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code: deviceCode,
    }).toString();

    const response = await this.timedFetch(AuthConfig.tokenEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });

    const data = await readJsonSafe(response);
    if (response.ok && data) {
      return parseAuthTokensResponse(data, undefined, this.nowFn());
    }

    const oauthError = typeof data?.["error"] === "string" ? data["error"] : "";
    const description =
      typeof data?.["error_description"] === "string"
        ? data["error_description"]
        : undefined;

    switch (oauthError) {
      case "authorization_pending":
        throw new DeviceCodePendingError();
      case "slow_down":
        throw new DeviceCodeSlowDownError();
      case "expired_token":
        throw new DeviceCodeExpiredError(description);
      case "access_denied":
      case "authorization_declined":
        throw new DeviceCodeDeniedError();
      default:
        if (response.status === 429 || response.status >= 500) {
          throw appErrorFromHttpStatus(response.status, data);
        }
        throw new AuthError(description ?? `HTTP ${response.status}`, oauthError || undefined);
    }
  }

  /**
   * Executes a single poll against the token endpoint for `deviceCode`.
   * Throws `DeviceCodePendingError` / `DeviceCodeSlowDownError` while waiting,
   * or terminal device-code / auth errors on failure.
   */
  async pollDeviceCodeOnce(deviceCode: string): Promise<AuthResult> {
    const gen = this.sessionGen;
    const tokens = await this.exchangeDeviceCode(deviceCode);
    const profile = await this.fetchUserProfile(tokens.accessToken);
    if (gen !== this.sessionGen) {
      throw new NotAuthenticatedError();
    }
    this.current = tokens;
    await this.storage.save(tokens, profile);
    return { tokens, profile };
  }

  /**
   * Continuously polls Entra ID for device-code completion until authorized,
   * cancelled (`shouldCancel() === true`), expired (`expiresInSeconds`), or a
   * terminal error occurs.
   * Handles `authorization_pending`, `slow_down` (+5s backoff), and bounded
   * transient network/5xx/429 retries. Returns `null` if cancelled cleanly
   * without persisting tokens or mutating `currentTokens`.
   */
  async pollDeviceCodeToken(
    deviceCode: string,
    intervalSeconds: number,
    shouldCancel: () => boolean,
    expiresInSeconds?: number,
  ): Promise<AuthResult | null> {
    let interval = Number.isFinite(intervalSeconds) && intervalSeconds > 0
      ? Math.floor(intervalSeconds)
      : 5;
    const deadlineMs =
      typeof expiresInSeconds === "number" &&
      Number.isFinite(expiresInSeconds) &&
      expiresInSeconds > 0
        ? this.nowFn() + expiresInSeconds * 1000
        : Number.POSITIVE_INFINITY;
    let transientErrors = 0;

    while (!shouldCancel()) {
      if (this.nowFn() >= deadlineMs) {
        throw new DeviceCodeExpiredError();
      }
      const gen = this.sessionGen;
      try {
        const tokens = await this.exchangeDeviceCode(deviceCode);
        if (shouldCancel() || gen !== this.sessionGen) return null;
        const profile = await this.fetchUserProfile(tokens.accessToken);
        if (shouldCancel() || gen !== this.sessionGen) return null;
        this.current = tokens;
        await this.storage.save(tokens, profile);
        return { tokens, profile };
      } catch (err) {
        if (shouldCancel()) return null;
        if (err instanceof DeviceCodePendingError) {
          transientErrors = 0;
          await this.sleepFn(interval * 1000);
          continue;
        }
        if (err instanceof DeviceCodeSlowDownError) {
          transientErrors = 0;
          interval += 5;
          await this.sleepFn(interval * 1000);
          continue;
        }
        if (
          (err instanceof NetworkError ||
            err instanceof ServerError ||
            err instanceof RateLimitError) &&
          transientErrors < MAX_CONSECUTIVE_POLL_TRANSIENT_ERRORS
        ) {
          transientErrors++;
          await this.sleepFn(interval * 1000);
          continue;
        }
        throw err;
      }
    }
    return null;
  }

  /**
   * Refreshes access tokens with a single-flight lock so concurrent callers
   * share one network request and avoid Microsoft refresh-token rotation races.
   *
   * - Preserves the previous `refreshToken` when omitted per RFC 6749.
   * - Only `invalid_grant` / `interaction_required` drops the stored session
   *   and emits `SessionExpiredError`.
   * - Transient failures (offline, timeout, 5xx) keep the cached session intact.
   */
  refreshTokens(tokens?: AuthTokens): Promise<AuthTokens> {
    if (this.refreshing) return this.refreshing;
    const source = tokens ?? this.current;
    if (!source) {
      return Promise.reject(new NotAuthenticatedError());
    }

    const promise = this.doRefresh(source).finally(() => {
      if (this.refreshing === promise) {
        this.refreshing = null;
      }
    });
    this.refreshing = promise;
    return promise;
  }

  private async doRefresh(tokens: AuthTokens): Promise<AuthTokens> {
    const gen = this.sessionGen;
    const body = new URLSearchParams({
      client_id: AuthConfig.clientId,
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
      scope: AuthConfig.scopesString,
    }).toString();

    const response = await this.timedFetch(AuthConfig.tokenEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
    });

    if (gen !== this.sessionGen) {
      throw new NotAuthenticatedError();
    }

    const data = await readJsonSafe(response);
    if (!response.ok || !data) {
      const oauthError = typeof data?.["error"] === "string" ? data["error"] : "";
      if (oauthError === "invalid_grant" || oauthError === "interaction_required") {
        const desc =
          typeof data?.["error_description"] === "string"
            ? data["error_description"]
            : "The sign-in session has expired.";
        const expiredError = new SessionExpiredError(desc, oauthError);
        if (gen === this.sessionGen) {
          await this.dropSession(expiredError);
        }
        throw expiredError;
      }
      throw appErrorFromHttpStatus(response.status, data);
    }

    const refreshed = parseAuthTokensResponse(
      data,
      tokens.refreshToken,
      this.nowFn(),
    );
    const profile = await this.storage.loadProfile();
    if (gen !== this.sessionGen) {
      throw new NotAuthenticatedError();
    }
    this.current = refreshed;
    await this.storage.save(refreshed, profile);
    for (const listener of this.refreshedListeners) {
      try {
        listener(refreshed);
      } catch {
        // Never let a subscriber error abort refresh delivery.
      }
    }
    return refreshed;
  }

  /**
   * Returns valid (non-expired) tokens, refreshing proactively or on forced
   * 401 retry. Skips redundant rotation when `staleAccessToken` was already
   * superseded by another concurrent refresh.
   */
  async ensureTokens(options?: EnsureTokensOptions): Promise<AuthTokens> {
    if (!this.current) {
      await this.restoreSession();
    }
    const current = this.current;
    if (!current) {
      throw new NotAuthenticatedError();
    }

    const force = options?.forceRefresh === true;
    const stale = options?.staleAccessToken;
    const mustRefresh =
      isTokenExpired(current, this.nowFn()) ||
      (force && (!stale || current.accessToken === stale));

    if (mustRefresh) {
      return this.refreshTokens(current);
    }
    return current;
  }

  /** Fetches the signed-in user's display name and email from Graph `/me`. */
  async fetchUserProfile(accessToken: string): Promise<UserProfile> {
    try {
      const response = await this.timedFetch(`${AuthConfig.graphBase}/me`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!response.ok) return {};
      const data = await readJsonSafe(response);
      if (!data) return {};
      const displayName =
        typeof data["displayName"] === "string" ? data["displayName"] : undefined;
      const mail = typeof data["mail"] === "string" ? data["mail"] : undefined;
      const upn =
        typeof data["userPrincipalName"] === "string"
          ? data["userPrincipalName"]
          : undefined;
      const email = mail ?? upn;
      return {
        ...(displayName ? { displayName } : {}),
        ...(email ? { email } : {}),
      };
    } catch {
      return {};
    }
  }

  /**
   * Optimistically restores cached tokens from `TokenStorage` in <20ms so cold
   * start never blocks on a network round-trip. When the access token is near
   * or past expiry, a single-flight background `refreshTokens()` is started:
   * - Graph calls via `ensureTokens()` automatically await that same flight.
   * - `invalid_grant` / `interaction_required` still drops storage and emits
   *   `onSessionExpired` to sign the user out cleanly.
   * - Transient offline/5xx errors preserve the cached session.
   */
  async restoreSession(): Promise<RestoredSession | null> {
    const gen = this.sessionGen;
    const stored = await this.storage.load();
    if (gen !== this.sessionGen) return null;
    if (!stored) {
      this.current = null;
      return null;
    }
    this.current = stored;

    if (isTokenExpired(stored, this.nowFn())) {
      void this.refreshTokens(stored).catch(() => {
        // SessionExpiredError already triggered dropSession() + listeners;
        // transient offline/5xx failures keep cached tokens intact.
      });
    }

    if (!this.current || gen !== this.sessionGen) return null;
    const profile = await this.storage.loadProfile();
    if (gen !== this.sessionGen || !this.current) return null;
    return { tokens: this.current, profile };
  }

  /** Signs out voluntarily and clears all persisted tokens and profile fields. */
  async signOut(): Promise<void> {
    this.sessionGen++;
    this.current = null;
    await this.storage.clear();
  }

  private async dropSession(error: SessionExpiredError): Promise<void> {
    this.sessionGen++;
    this.current = null;
    await this.storage.clear();
    for (const listener of this.expiredListeners) {
      try {
        listener(error);
      } catch {
        // Never let a subscriber error abort cleanup of remaining listeners.
      }
    }
  }

  private async timedFetch(url: string, init: RequestInit): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, this.timeoutMs);

    try {
      return await this.fetchFn(url, {
        ...init,
        signal: controller.signal,
      });
    } catch (err) {
      if (controller.signal.aborted) {
        throw new NetworkError(
          "The connection timed out. Check your network and try again.",
          `timeout after ${this.timeoutMs}ms`,
        );
      }
      throw toAppError(err);
    } finally {
      clearTimeout(timer);
    }
  }
}

export const authService = new AuthService();
