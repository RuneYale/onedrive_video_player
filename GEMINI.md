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
.github/workflows/ci.yml - Windows CI running Rust tests, `cargo clippy`, `nsh check`, Biome lint, `nsh test`, and `nsh build`
biome.json - Biome static linter configuration for `App.tsx`, `src/`, and `tests/`
docs/e2e-test-plan.md - Document-driven Windows desktop E2E verification specification
README.md - Project setup, architecture overview, and usage documentation
</config>

<coding_standards>
- 架构与控制流：遵循高内聚、低耦合原则；优先采用线性控制流，避免深层嵌套。
- 接口与参数：显式暴露内部状态与参数，仅在面向用户的外部接口设置默认值。
- 代码与静态约束：保持代码自解释，不编写文档与解释性注释，仅保留少量阐明设计动因（Why）的注释；以静态检查（Lint）替代人为约定。
- 测试策略：单元测试禁用 Mock，统一采用集成测试模式（允许启动辅助服务）；执行完整的文档驱动端到端（E2E）测试。
</coding_standards>

[PROTOCOL]: Update this header on change, then check GEMINI.md
