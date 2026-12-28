/**
 * [INPUT]: self-contained compile-time Microsoft Entra ID & Graph constants
 * [OUTPUT]: exports AuthConfig object with clientId, tenant, scopes, and OAuth/Graph endpoints
 * [POS]: config/ OAuth 2.0 Device Code Grant and Microsoft Graph endpoint registry
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

// ============================================================================
// Microsoft Entra ID + Microsoft Graph Configuration
// ============================================================================

const CLIENT_ID = "8054f641-bd95-4328-b97a-be428b2708d2";
const TENANT = "common";
const SCOPES = ["Files.Read", "offline_access", "User.Read"] as const;
const AUTHORITY = `https://login.microsoftonline.com/${TENANT}`;

export const AuthConfig = {
  /** Azure Application (client) ID registered as a public native client. */
  clientId: CLIENT_ID,
  /** Multi-tenant authority supporting both personal and work/school accounts. */
  tenant: TENANT,
  /** OAuth scopes: OneDrive read, refresh token issuance, and user profile read. */
  scopes: SCOPES,
  authority: AUTHORITY,
  deviceCodeEndpoint: `${AUTHORITY}/oauth2/v2.0/devicecode`,
  tokenEndpoint: `${AUTHORITY}/oauth2/v2.0/token`,
  graphBase: "https://graph.microsoft.com/v1.0",
  scopesString: SCOPES.join(" "),
} as const;
