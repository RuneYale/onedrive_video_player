/**
 * [INPUT]: depends on AuthError from ./errors
 * [OUTPUT]: exports AuthTokens, UserProfile, DeviceCodeResponse, AuthPhase, AuthResult, isTokenExpired, and response parsers
 * [POS]: models/ OAuth 2.0 authentication domain types and pure token validation logic
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { AuthError } from "./errors.ts";

// ============================================================================
// Authentication Domain Types
// ============================================================================

/** OAuth 2.0 token bundle issued by Microsoft Entra ID. */
export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  /** ISO-8601 UTC timestamp when `accessToken` expires. */
  expiresAt: string;
}

/** Basic signed-in user profile fetched from Microsoft Graph `/me`. */
export interface UserProfile {
  displayName?: string;
  email?: string;
}

/** Device Authorization Grant prompt returned by `/oauth2/v2.0/devicecode`. */
export interface DeviceCodeResponse {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  expiresIn: number;
  interval: number;
  message?: string;
}

/** High-level sign-in lifecycle phase consumed by UI routing and authStore. */
export type AuthPhase = "checking" | "signedOut" | "polling" | "signedIn";

/** Completed authentication bundle containing tokens and resolved profile. */
export interface AuthResult {
  tokens: AuthTokens;
  profile: UserProfile;
}

// ============================================================================
// Token Expiration & Response Parsers
// ============================================================================

/** Proactive refresh margin before nominal access token expiry (5 minutes). */
export const TOKEN_EXPIRY_BUFFER_MS = 5 * 60 * 1000;

/**
 * Returns true when the access token is expired, invalid, or within 5 minutes
 * of expiring so callers refresh proactively before Graph calls fail.
 */
export function isTokenExpired(
  tokens: Pick<AuthTokens, "expiresAt">,
  nowMs: number = Date.now(),
): boolean {
  const expiresAtMs = Date.parse(tokens.expiresAt);
  if (!Number.isFinite(expiresAtMs)) return true;
  return nowMs >= expiresAtMs - TOKEN_EXPIRY_BUFFER_MS;
}

/**
 * Parses an Entra ID token endpoint JSON payload into `AuthTokens`.
 * Per RFC 6749, a refresh response may omit `refresh_token`; pass
 * `fallbackRefreshToken` on refresh paths to retain the existing token.
 */
export function parseAuthTokensResponse(
  json: Record<string, unknown>,
  fallbackRefreshToken?: string,
  nowMs: number = Date.now(),
): AuthTokens {
  const accessToken = json["access_token"];
  if (typeof accessToken !== "string" || accessToken.length === 0) {
    throw new AuthError("Token response missing access_token.");
  }
  const rawRefresh = json["refresh_token"];
  const refreshToken =
    typeof rawRefresh === "string" && rawRefresh.length > 0
      ? rawRefresh
      : fallbackRefreshToken;
  if (!refreshToken) {
    throw new AuthError("Token response missing refresh_token.");
  }
  const rawExpires = json["expires_in"];
  const parsedExpires =
    typeof rawExpires === "number"
      ? rawExpires
      : typeof rawExpires === "string"
        ? Number.parseInt(rawExpires, 10)
        : Number.NaN;
  const expiresInSec =
    Number.isFinite(parsedExpires) && parsedExpires > 0 ? parsedExpires : 3600;

  return {
    accessToken,
    refreshToken,
    expiresAt: new Date(nowMs + expiresInSec * 1000).toISOString(),
  };
}

/** Parses an Entra ID `/devicecode` JSON payload into `DeviceCodeResponse`. */
export function parseDeviceCodeResponse(
  json: Record<string, unknown>,
): DeviceCodeResponse {
  const deviceCode = json["device_code"];
  const userCode = json["user_code"];
  const verificationUri = json["verification_uri"];
  const expiresIn = Number(json["expires_in"]);
  const rawInterval = json["interval"];
  const interval =
    typeof rawInterval === "number" && Number.isFinite(rawInterval) && rawInterval > 0
      ? Math.floor(rawInterval)
      : 5;

  if (
    typeof deviceCode !== "string" ||
    typeof userCode !== "string" ||
    typeof verificationUri !== "string" ||
    !Number.isFinite(expiresIn)
  ) {
    throw new AuthError("Invalid device code response from Microsoft.");
  }

  return {
    deviceCode,
    userCode,
    verificationUri,
    expiresIn: Math.floor(expiresIn),
    interval,
    message: typeof json["message"] === "string" ? json["message"] : undefined,
  };
}
