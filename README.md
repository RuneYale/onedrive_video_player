# OneDrive Video Player

A Windows desktop OneDrive video player built with **Native Shell (NSH 0.11.0)**, **TypeScript/TSX**, and a **Rust native extension (`ext/odvp-native`)** delivering zero-copy **DirectComposition + DXGI SwapChain + ANGLE EGL + libmpv** playback with a **Smartisan OS** desktop UI.

## Features

- **Microsoft OAuth 2.0 Device Code Sign-In**: Public-client device-code login with one-click copy + browser launch, single-flight refresh-token rotation, and transparent 401 retry.
- **Windows DPAPI Secret Storage**: Access/refresh tokens are encrypted per Windows user via `crypt32.dll` (`CryptProtectData` / `CryptUnprotectData`), never stored as plaintext.
- **OneDrive Library Browser**: Select any folder as library root, browse with clickable breadcrumbs, adaptive 2–6 column 16:9 poster grid or sortable table list, inline `Ctrl+F` filtering, and 30-folder LRU caching.
- **Zero-Copy Native `libmpv` Playback**: Hardware-assisted decoding (`hwdec=auto-copy`) rendered through ANGLE EGL into a D3D11/DXGI `CreateSwapChainForComposition` visual layered cleanly under NSH controls (no Win32 airspace overlap), supporting MKV, 10-bit HEVC, FLAC, HDR tone-mapping, and high-bitrate streaming cache.
- **Subtitles & Live Style Studio**: Embedded subtitle/audio track switching plus automatic external subtitle matching (`.srt`/`.vtt`/`.ass`/`.ssa`/`.sub`/`.smi`/`.sbv`, 37 language codes, `forced`/`SDH` priority). Real-time subtitle appearance editor (size, weight, color, background, outline) synced directly to `libmpv` while preserving native ASS styling.
- **Resume & Recent Plays**: Automatic progress persistence (every 30s, pause, switch, exit; auto-clears at ≥95%), recently played grid, and one-time automatic expired-URL recovery.
- **Desktop Ergonomics**: Custom 36px frameless title bar, collapsible 228px/68px sidebar (`Ctrl+1/2/3`), `WindowPlacement` restore, `MediaSession` integration, playlist drawer, and full keyboard/mouse controls (`Space/K`, `←/→`, `J/L`, `↑/↓`, `M`, `F`, `C`, `[/]`, `Esc`, mouse wheel volume, double-click fullscreen).

## Architecture

```text
App.tsx                   # NSH entry: font registration, store bootstrap, <Window> + router
nsh.json                  # NSH manifest + local Rust extension dependency
src/
  config/                 # Azure Entra ID client config & app metadata
  models/                 # Domain models, unified AppError taxonomy, drive/subtitle/playback types
  services/               # OAuth/Graph HTTP clients, DPAPI token storage, subtitle matcher, progress/prefs
  stores/                 # Reactive NSH signal stores (auth, folder, drive, playback, subtitleStyle, desktopUi)
  utils/                  # Duration, file size, and relative time formatters
  theme/                  # Smartisan Light/Dark palettes & bundled SmartisanGlyphs font registry
  components/             # Smartisan controls, custom title bar, browser grid/list, folder picker, subtitle studio
  player/                 # com.odvp.mpv_video wrapper, seek bar, popovers, playlist drawer, overlays, shortcuts
  pages/                  # LoginPage, DesktopShell, BrowserPage, RecentPage, SettingsPage, PlayerPage
ext/odvp-native/          # Rust 2024 native extension (DPAPI SecretStore, DLL probe, DirectComposition libmpv)
tests/                    # NSH headless unit tests (core.test.ts)
assets/
  fonts/smartisan_glyphs.ttf  # 166 Phosphor fill glyphs (MIT)
  native/windows/         # Local drop folder for libmpv-2.dll, libEGL.dll, libGLESv2.dll (gitignored)
```

## Development (Windows)

### Prerequisites

- [Native Shell (`nsh` 0.11.x)](https://nsh.dev/)
- Rust toolchain (`rustc` / `cargo`, MSVC target)
- Place `libmpv-2.dll`, `libEGL.dll`, and `libGLESv2.dll` (x64) in `assets/native/windows/` (or set `ODVP_NATIVE_DIR`).

### Run & Verify

```powershell
# Share NSH's target cache directory on Windows
$env:CARGO_TARGET_DIR = "$env:USERPROFILE\.nsh\target"

# Development window with hot reload
nsh dev

# Type-check Rust + TypeScript, run all Rust & QuickJS tests, and bundle bytecode
nsh check
nsh test
nsh build
```

## Design & Notices

The Smartisan OS visual language adapts palette and control proportions from the [Smartisan OS UI Kit (Unofficial)](https://www.figma.com/community/file/1419385240874679870) (CC BY 4.0) with filled icons from **Phosphor Icons** (MIT). See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for license details.
