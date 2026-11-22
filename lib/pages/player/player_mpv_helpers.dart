/// [INPUT]: depends on Player/NativePlayer from media_kit, SubtitleViewConfiguration from media_kit_video, and SubtitleStyle
/// [OUTPUT]: provides setMpvProperty, configureDesktopMpvDefaults, applySubtitleStyleToMpv, and buildSubtitleViewConfig
/// [POS]: pages/player/ libmpv playback/HDR/ASS property adapter and subtitle view config builder
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'package:flutter/painting.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';

import '../../core/models/subtitle_style.dart';

// ============================================================================
// libmpv 底层属性与桌面端 HDR / ASS / 缓冲配置
// ============================================================================

const List<(String, String)> _desktopMpvDefaults = [
  ('sub-ass-override', 'no'),
  ('tone-mapping', 'auto'),
  ('cache', 'yes'),
  ('demuxer-max-bytes', '128MiB'),
  ('demuxer-max-back-bytes', '32MiB'),
];

/// 设置底层 NativePlayer 属性（仅桌面等原生 libmpv 平台生效）。
Future<void> setMpvProperty(
  Player player,
  String property,
  String value,
) async {
  final platform = player.platform;
  if (platform is NativePlayer) {
    await platform.setProperty(property, value);
  }
}

/// 逐项写入桌面端 libmpv 默认属性（ASS 保留原样、HDR 自动色调映射与流媒体环形缓冲），单项不兼容时安全跳过。
Future<void> configureDesktopMpvDefaults(
  Player player, {
  required bool Function() isDisposed,
}) async {
  for (final (key, value) in _desktopMpvDefaults) {
    if (isDisposed()) return;
    try {
      await setMpvProperty(player, key, value);
    } catch (_) {
      // 个别构建可能未编译对应选项，忽略单项失败以确保正常起播。
    }
  }
}

/// 将用户 [SubtitleStyle] 映射为 libmpv 纯文本字幕属性（不影响 ASS/SSA 自带样式）。
Future<void> applySubtitleStyleToMpv(
  Player player,
  SubtitleStyle style, {
  required bool Function() isDisposed,
}) async {
  if (isDisposed()) return;
  try {
    // 应用字号基于 1080p 窗口定义，libmpv sub-font-size 基于 720p，故乘以 2/3。
    await setMpvProperty(
      player,
      'sub-font-size',
      (style.fontSize * 2 / 3).round().toString(),
    );
    await setMpvProperty(
      player,
      'sub-bold',
      style.fontWeight.value >= 600 ? 'yes' : 'no',
    );
    await setMpvProperty(player, 'sub-color', _toMpvColor(style.color));
    await setMpvProperty(
      player,
      'sub-back-color',
      style.showBackground ? _toMpvColor(style.backgroundColor) : '#00000000',
    );
    await setMpvProperty(
      player,
      'sub-border-size',
      style.outlineEnabled ? style.outlineWidth.toStringAsFixed(2) : '0',
    );
    await setMpvProperty(
      player,
      'sub-border-color',
      _toMpvColor(style.outlineColor),
    );
  } catch (_) {
    // 播放器未就绪或已销毁时安全忽略，打开媒体时会再次应用。
  }
}

/// 生成 Flutter 侧字幕渲染配置（供非 libass 路径统一使用）。
SubtitleViewConfiguration buildSubtitleViewConfig(SubtitleStyle style) =>
    SubtitleViewConfiguration(
      visible: true,
      style: TextStyle(
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        color: style.color,
        height: style.lineHeight,
        background: style.showBackground
            ? (Paint()..color = style.backgroundColor)
            : null,
      ),
    );

String _toMpvColor(Color color) {
  String hex(int v) => v.toRadixString(16).padLeft(2, '0').toUpperCase();
  return '#${hex((color.a * 255).round())}'
      '${hex((color.r * 255).round())}'
      '${hex((color.g * 255).round())}'
      '${hex((color.b * 255).round())}';
}
