/// [INPUT]: depends on TargetPlatform from package:flutter/foundation.dart and MediaQuery from package:flutter/widgets.dart
/// [OUTPUT]: provides AppLayout responsive breakpoint, platform detection, and grid column helpers
/// [POS]: core/layout layout policy shared across shell, pages, dialogs, and player
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

// ============================================================================
// 响应式布局与平台判断策略
// ============================================================================

/// 统一判断桌面布局视口与桌面交互平台，保持移动端与桌面端双轨互不干扰。
abstract final class AppLayout {
  /// 切换桌面双栏/多栏布局的视口宽度阈值（逻辑像素）。
  static const double desktopBreakpoint = 800.0;

  /// 当前运行平台是否为桌面操作系统。
  static bool get isDesktopPlatform =>
      defaultTargetPlatform == TargetPlatform.windows ||
      defaultTargetPlatform == TargetPlatform.macOS ||
      defaultTargetPlatform == TargetPlatform.linux;

  /// 当前窗口视口是否达到桌面端宽度阈值。
  static bool isDesktopViewport(BuildContext context) =>
      MediaQuery.sizeOf(context).width >= desktopBreakpoint;

  /// 是否启用桌面端页面布局（以视口宽度为基准，兼容窗口缩窄与自动化测试）。
  static bool useDesktopLayout(BuildContext context) =>
      isDesktopViewport(context);

  /// 是否启用桌面端播放器交互界面。
  static bool useDesktopPlayer(BuildContext context) =>
      isDesktopPlatform || isDesktopViewport(context);

  /// 根据可用内容区宽度计算视频卡片网格列数（2 至 6 列）。
  static int gridColumns(double width) =>
      ((width + 16) / 260).floor().clamp(2, 6);
}
