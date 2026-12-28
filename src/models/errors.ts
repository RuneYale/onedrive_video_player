/**
 * [INPUT]: self-contained domain error hierarchy with no runtime dependencies
 * [OUTPUT]: exports AppErrorCode, AppError hierarchy, SessionExpiredError, DeviceCode* errors, and error mappers
 * [POS]: models/ unified failure taxonomy shared by auth, HTTP, Graph, and reactive stores
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

// ============================================================================
// Unified Application Error Hierarchy
// ============================================================================

export type AppErrorCode =
  | "network"
  | "auth"
  | "session_expired"
  | "not_authenticated"
  | "not_found"
  | "rate_limit"
  | "server"
  | "playback"
  | "device_code_pending"
  | "device_code_slow_down"
  | "device_code_expired"
  | "device_code_denied"
  | "unknown";

/** Base structured failure carrying a user-facing message and optional technical detail. */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly detail?: string;

  constructor(code: AppErrorCode, message: string, detail?: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.detail = detail;
  }
}

export class NetworkError extends AppError {
  constructor(
    message = "You appear to be offline. Check your connection and try again.",
    detail?: string,
  ) {
    super("network", message, detail);
  }
}

export class AuthError extends AppError {
  constructor(message = "Your sign-in has expired.", detail?: string) {
    super("auth", message, detail);
  }
}

/**
 * Thrown when Microsoft rejects a refresh token (`invalid_grant` / `interaction_required`).
 * Unlike transient errors (offline, timeout, 5xx), this signals an unrecoverable session.
 */
export class SessionExpiredError extends AppError {
  constructor(message = "The sign-in session has expired.", detail?: string) {
    super("session_expired", message, detail);
  }
}

export class NotAuthenticatedError extends AppError {
  constructor() {
    super("not_authenticated", "Please sign in to continue.");
  }
}

export class NotFoundError extends AppError {
  constructor(detail?: string) {
    super("not_found", "This item is no longer in your OneDrive.", detail);
  }
}

export class RateLimitError extends AppError {
  constructor(detail?: string) {
    super(
      "rate_limit",
      "OneDrive is busy right now. Please try again in a moment.",
      detail,
    );
  }
}

export class ServerError extends AppError {
  constructor(
    message = "OneDrive could not be reached. Please try again.",
    detail?: string,
  ) {
    super("server", message, detail);
  }
}

export class PlaybackError extends AppError {
  constructor(
    message = "Playback stopped. The stream may have expired — try again.",
    detail?: string,
  ) {
    super("playback", message, detail);
  }
}

export class UnknownError extends AppError {
  constructor(
    message = "Something went wrong. Please try again.",
    detail?: string,
  ) {
    super("unknown", message, detail);
  }
}

// ============================================================================
// OAuth 2.0 Device Code Polling Errors
// ============================================================================

export class DeviceCodePendingError extends AppError {
  constructor() {
    super("device_code_pending", "Waiting for browser authorization.");
  }
}

export class DeviceCodeSlowDownError extends AppError {
  constructor() {
    super("device_code_slow_down", "Polling interval increased by server.");
  }
}

export class DeviceCodeExpiredError extends AppError {
  constructor(detail?: string) {
    super("device_code_expired", "Device code expired. Please try again.", detail);
  }
}

export class DeviceCodeDeniedError extends AppError {
  constructor() {
    super("device_code_denied", "Sign-in was denied.");
  }
}

// ============================================================================
// Error Extraction & HTTP Mapping Helpers
// ============================================================================

/** Extracts a readable message from Microsoft Graph or Entra ID error JSON. */
export function extractGraphErrorMessage(data: unknown): string | undefined {
  if (!data || typeof data !== "object") return undefined;
  const record = data as Record<string, unknown>;
  const err = record["error"];
  if (err && typeof err === "object") {
    const msg = (err as Record<string, unknown>)["message"];
    if (typeof msg === "string" && msg.length > 0) return msg;
  }
  if (typeof err === "string" && err.length > 0) {
    const desc = record["error_description"];
    if (typeof desc === "string" && desc.length > 0) return desc;
    return err;
  }
  return undefined;
}

/** Maps a non-2xx HTTP status and parsed body into a typed AppError. */
export function appErrorFromHttpStatus(
  status: number,
  body?: unknown,
): AppError {
  const serverMessage = extractGraphErrorMessage(body);
  const detail = serverMessage ?? `HTTP ${status}`;
  if (status === 401) {
    return new AuthError("Your sign-in has expired.", detail);
  }
  if (status === 403) {
    return new AuthError(
      "You do not have permission to open this item.",
      detail,
    );
  }
  if (status === 404) {
    return new NotFoundError(detail);
  }
  if (status === 429) {
    return new RateLimitError(detail);
  }
  if (status >= 500) {
    return new ServerError(undefined, detail);
  }
  return new UnknownError(undefined, detail);
}

/** Normalizes any thrown value into an AppError instance. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof Error) {
    if (error.name === "AbortError" || error.name === "TimeoutError") {
      return new NetworkError(
        "The connection timed out. Check your network and try again.",
        error.message,
      );
    }
    const lower = error.message.toLowerCase();
    if (
      lower.includes("network") ||
      lower.includes("failed to fetch") ||
      lower.includes("offline") ||
      lower.includes("dns") ||
      lower.includes("econn") ||
      lower.includes("timeout") ||
      lower.includes("timed out") ||
      lower.includes("connection refused") ||
      lower.includes("connection reset") ||
      lower.includes("error sending request") ||
      lower.includes("broken pipe") ||
      lower.includes("tls") ||
      lower.includes("certificate") ||
      lower.includes("hyper") ||
      lower.includes("socket")
    ) {
      return new NetworkError(undefined, error.message);
    }
    return new UnknownError(undefined, error.message);
  }
  return new UnknownError(undefined, String(error));
}
