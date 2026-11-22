/// [INPUT]: self-contained compile-time application identity metadata
/// [OUTPUT]: provides AppInfo.name and AppInfo.version shared across mobile and desktop About views
/// [POS]: config/ centralized application metadata avoiding duplicated version literals
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

/// 应用版本与名称元数据（统一供移动端与桌面端设置页展示）。
class AppInfo {
  AppInfo._();

  static const String name = 'OneDrive Video Player';
  static const String version = 'v1.0.0';
}
