# OneDrive Video Player - Cross-platform OneDrive streaming video player
Flutter 3.50+ + Dart 3.14+ + material_ui 1.11+ + Riverpod 3.5+ + Dio 5.11+ + media_kit 1.2+ (libmpv) + Smartisan OS UI + Windows Desktop UI

<directory>
lib/ - Application source (6 subdirectories: config, core, pages, providers, smartisan, widgets)
lib/config/ - Azure Entra ID OAuth client configuration and centralized app metadata
lib/core/ - Shared domain primitives (7 subdirectories: errors, layout, models, services, theme, utils, widgets)
lib/pages/ - Adaptive screens and platform shells (2 subdirectories: desktop, player)
lib/providers/ - Riverpod notifiers for auth, drive navigation, folder root, playback progress, subtitle style, and desktop UI preferences
lib/smartisan/ - Vendored Smartisan OS UI kit and Phosphor glyph font wrapper
lib/widgets/ - Player control overlays and live subtitle appearance studio
test/ - Unit and widget smoke/desktop test suites (1 subdirectory: support)
windows/ - Win32 runner host (borderless custom frame, Registry window state persistence) and CMake build configuration
android/ - Android runner, manifest, Keystore channel, and player brightness/volume channels
</directory>

<config>
pubspec.yaml - Dart/Flutter dependencies and SmartisanGlyphs font asset
analysis_options.yaml - Strict Dart analyzer and async/future lint rules
.github/workflows/ci.yml - Windows runner CI executing pub get, analyze, test, and Windows debug build
README.md - Project setup, architecture overview, and usage documentation
</config>

[PROTOCOL]: Update this header on change, then check GEMINI.md
