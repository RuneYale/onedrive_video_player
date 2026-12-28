/**
 * [INPUT]: depends on AuthService and authService from ./authService; depends on NetworkError, SessionExpiredError, and toAppError from ../models/errors
 * [OUTPUT]: exports GraphFetchInit, GraphFetcher, GraphFetcherOptions, DEFAULT_HTTP_TIMEOUT_MS, fetchWithTimeout, createGraphFetcher, and default graphFetch
 * [POS]: services/ authenticated Microsoft Graph HTTP wrapper with 30s timeout, single-retry 401 token refresh, and bounded GET 429/503 backoff
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { NetworkError, SessionExpiredError, toAppError } from "../models/errors.ts";
import { AuthService, authService, type FetchLike } from "./authService.ts";

// ============================================================================
// HTTP Timeout & Authenticated Graph Fetch Wrapper
// ============================================================================

export const DEFAULT_HTTP_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_TRANSIENT_RETRIES = 2;
const MAX_RETRY_AFTER_MS = 10_000;
const BASE_503_BACKOFF_MS = 500;

export interface GraphFetchInit extends RequestInit {
  /** Override per-request timeout in milliseconds (default 30_000). */
  timeoutMs?: number;
  /** Skip bearer token injection and 401 retry when true. */
  skipAuth?: boolean;
}

export interface GraphFetcherOptions {
  /** Maximum retries on HTTP 429 / 503 for idempotent GET/HEAD requests (default 2). */
  maxRetries?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

export type GraphFetcher = (
  url: string,
  init?: GraphFetchInit,
) => Promise<Response>;

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isIdempotentMethod(method?: string): boolean {
  const m = (method ?? "GET").toUpperCase();
  return m === "GET" || m === "HEAD";
}

function parseRetryDelayMs(response: Response, attempt: number): number {
  const header = response.headers.get("retry-after");
  if (header) {
    const trimmed = header.trim();
    if (/^\d+$/.test(trimmed)) {
      const secs = Number.parseInt(trimmed, 10);
      if (Number.isFinite(secs) && secs >= 0) {
        return Math.min(secs * 1000, MAX_RETRY_AFTER_MS);
      }
    }
    const dateMs = Date.parse(trimmed);
    if (Number.isFinite(dateMs)) {
      const delta = Math.max(0, dateMs - Date.now());
      return Math.min(delta, MAX_RETRY_AFTER_MS);
    }
  }
  return Math.min(BASE_503_BACKOFF_MS * (attempt + 1), MAX_RETRY_AFTER_MS);
}

async function cancelResponseBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Ignore cancel errors on already-closed streams.
  }
}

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
 * - On HTTP 429 (`Retry-After`, capped at 10s) or transient 503 for idempotent
 *   GET/HEAD requests, retries up to `maxRetries` times (default 2).
 */
export function createGraphFetcher(
  auth: AuthService,
  fetchFn: FetchLike = (input, init) => fetch(input, init),
  defaultTimeoutMs: number = DEFAULT_HTTP_TIMEOUT_MS,
  options?: GraphFetcherOptions,
): GraphFetcher {
  const maxRetries = options?.maxRetries ?? DEFAULT_MAX_TRANSIENT_RETRIES;
  const sleepFn = options?.sleepFn ?? defaultSleep;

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

    const sendWithTransientRetry = async (
      reqHeaders: Headers,
    ): Promise<Response> => {
      const canRetryTransient = isIdempotentMethod(restInit.method);
      let attempt = 0;
      while (true) {
        const res = await fetchWithTimeout(
          url,
          { ...restInit, headers: reqHeaders },
          timeoutMs,
          fetchFn,
        );
        if (
          !canRetryTransient ||
          attempt >= maxRetries ||
          (res.status !== 429 && res.status !== 503)
        ) {
          return res;
        }
        const delayMs = parseRetryDelayMs(res, attempt);
        await cancelResponseBody(res);
        if (restInit.signal?.aborted) {
          throw toAppError(
            restInit.signal.reason ?? new Error("Request aborted"),
          );
        }
        attempt++;
        if (delayMs > 0) {
          await sleepFn(delayMs);
        }
        if (restInit.signal?.aborted) {
          throw toAppError(
            restInit.signal.reason ?? new Error("Request aborted"),
          );
        }
      }
    };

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

    const firstResponse = await sendWithTransientRetry(headers);

    if (firstResponse.status !== 401 || skipAuth) {
      return firstResponse;
    }

    // Drain/cancel the 401 body before replaying to avoid leaking sockets.
    await cancelResponseBody(firstResponse);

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

    return sendWithTransientRetry(retryHeaders);
  };
}

/** Default authenticated Microsoft Graph fetch client bound to singleton `authService`. */
export const graphFetch: GraphFetcher = createGraphFetcher(authService);
