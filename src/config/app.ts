/**
 * [INPUT]: self-contained compile-time application identity metadata
 * [OUTPUT]: exports AppInfo object with name, shortName, version, and engine
 * [POS]: config/ centralized application metadata shared across settings and about views
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

// ============================================================================
// Application Identity Metadata
// ============================================================================

export const AppInfo = {
  name: "OneDrive Video Player",
  shortName: "OneDrive Video",
  version: "2.0.0",
  engine: "Native Shell + libmpv",
} as const;
