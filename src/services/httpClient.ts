/**
 * [INPUT]: depends on AuthService and authService from ./authService; depends on NetworkError, SessionExpiredError, and toAppError from ../models/errors
 * [OUTPUT]: exports GraphFetchInit, GraphFetcher, DEFAULT_HTTP_TIMEOUT_MS, fetchWithTimeout, createGraphFetcher, and default graphFetch
 * [POS]: services/ authenticated Microsoft Graph HTTP wrapper with 30s timeout and single-retry 401 token refresh
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { NetworkError, SessionExpiredError, toAppError } from "../models/errors.ts";
import { AuthService, authService, type FetchLike } from "./authService.ts";

// ============================================================================
// HTTP Timeout & Authenticated Graph Fetch Wrapper
// ============================================================================

export const DEFAULT_HTTP_TIMEOUT_MS = 30_000;

export interface GraphFetchInit extends RequestInit {
  /** Override per-request timeout in milliseconds (default 30_000). */
  timeoutMs?: number;
  /** Skip bearer token injection and 401 retry when true. */
  skipAuth?: boolean;
}

export type GraphFetcher = (
  url: string,
  init?: GraphFetchInit,
) => Promise<Response>;

/**
 * Executes `fetchFn` bounded by `timeoutMs`, properly combining any caller-
 * supplied `AbortSignal` so both manual cancellation and timeouts abort cleanly.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_HTTP_TIMEOUT_MS,
  fetchFn: FetchLike = (input, reqInit) => fetch(input, reqInit),
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const externalSignal = init.signal;
  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason);
  };
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    return await fetchFn(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new NetworkError(
        "The connection timed out. Check your network and try again.",
        `timeout after ${timeoutMs}ms`,
      );
    }
    throw toAppError(err);
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

/**
 * Builds an authenticated Graph `fetch` wrapper bound to `auth`:
 * - Injects `Authorization: Bearer <token>` from `auth.ensureTokens()`.
 * - On HTTP 401, forces a single token refresh via
 *   `auth.ensureTokens({ forceRefresh: true, staleAccessToken })` and replays once.
 */
export function createGraphFetcher(
  auth: AuthService,
  fetchFn: FetchLike = (input, init) => fetch(input, init),
  defaultTimeoutMs: number = DEFAULT_HTTP_TIMEOUT_MS,
): GraphFetcher {
  return async function graphFetchImpl(
    url: string,
    init?: GraphFetchInit,
  ): Promise<Response> {
    const {
      timeoutMs = defaultTimeoutMs,
      skipAuth = false,
      headers: rawHeaders,
      ...restInit
    } = init ?? {};

    const headers = new Headers(rawHeaders);
    let usedAccessToken: string | undefined;

    if (!skipAuth && !headers.has("Authorization")) {
      const tokens = await auth.ensureTokens();
      usedAccessToken = tokens.accessToken;
      headers.set("Authorization", `Bearer ${tokens.accessToken}`);
    } else if (headers.has("Authorization")) {
      const existing = headers.get("Authorization") ?? "";
      if (existing.startsWith("Bearer ")) {
        usedAccessToken = existing.slice("Bearer ".length);
      }
    }

    const firstResponse = await fetchWithTimeout(
      url,
      { ...restInit, headers },
      timeoutMs,
      fetchFn,
    );

    if (firstResponse.status !== 401 || skipAuth) {
      return firstResponse;
    }

    // Drain/cancel the 401 body before replaying to avoid leaking sockets.
    try {
      await firstResponse.body?.cancel();
    } catch {
      // Ignore cancel errors on already-closed streams.
    }

    let refreshedAccessToken: string;
    try {
      const refreshed = await auth.ensureTokens({
        forceRefresh: true,
        staleAccessToken: usedAccessToken,
      });
      refreshedAccessToken = refreshed.accessToken;
    } catch (err) {
      if (err instanceof SessionExpiredError) {
        throw err;
      }
      throw toAppError(err);
    }

    const retryHeaders = new Headers(rawHeaders);
    retryHeaders.set("Authorization", `Bearer ${refreshedAccessToken}`);

    return fetchWithTimeout(
      url,
      { ...restInit, headers: retryHeaders },
      timeoutMs,
      fetchFn,
    );
  };
}

/** Default authenticated Microsoft Graph fetch client bound to singleton `authService`. */
export const graphFetch: GraphFetcher = createGraphFetcher(authService);
