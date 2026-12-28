# OneDrive Video Player - Native Shell (NSH) Windows desktop OneDrive video player
Native Shell (NSH) 0.11.1 + TypeScript/TSX (QuickJS) + Rust 2024 (`ext/odvp-native`) + DirectComposition / DXGI SwapChain / ANGLE EGL + libmpv + Windows DPAPI + Smartisan OS UI

<directory>
src/ - NSH TSX application source (10 subdirectories: config, i18n, models, services, stores, utils, theme, components, player, pages)
ext/odvp-native/ - Rust NSH native extension exporting Windows DPAPI SecretStore, MpvRuntime probe, and DirectComposition libmpv NativeComponent (`com.odvp.mpv_video`)
tests/ - NSH TypeScript unit tests for core services, subtitle matching, sorting, and persistence
assets/ - Bundled SmartisanGlyphs Phosphor fill icon font (`assets/fonts/smartisan_glyphs.ttf`) and local Windows DLL drop folder (`assets/native/windows/`)
docs/ - Visual references and project documentation
</directory>

<config>
.cargo/config.toml - Cargo config disabling third-party dev debuginfo to avoid Windows MSVC `cl.exe D8050` `-Z7` failures
nsh.json - NSH application manifest, entry (`App.tsx`), and local Rust `odvp-native` dependency
tsconfig.json - TypeScript 7 strict type-check configuration extending `.nsh/tsconfig.json`
App.tsx - NSH application entry point registering fonts, stores, root desktop `<Window>`, and page router
ext/odvp-native/Cargo.toml - Rust native extension crate manifest targeting `nsh-core` and `nsh-platform-windows` 0.11
.github/workflows/ci.yml - Windows CI running Rust tests, `nsh check`, `nsh test`, and `nsh build`
README.md - Project setup, architecture overview, and usage documentation
</config>

[PROTOCOL]: Update this header on change, then check GEMINI.md
