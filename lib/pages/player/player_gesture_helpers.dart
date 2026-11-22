/// [INPUT]: depends on defaultTargetPlatform and MethodChannel/PlatformException/MissingPluginException from flutter, and BrightnessHelper/VolumeHelper contracts
/// [OUTPUT]: provides AndroidBrightnessHelper, AndroidVolumeHelper, and createPlatformGestureHelpers platform factory
/// [POS]: pages/player/ native platform channel adapters connecting PlayerGestureOverlay to Android MainActivity channels
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../../widgets/player_gesture_overlay.dart';

// ============================================================================
// Android 原生亮度与媒体音量 MethodChannel 适配器
// ============================================================================

/// 按 Android `MainActivity.kt` 约定包装单通道 `[0.0, 1.0]` 浮点读写与乐观同步状态。
class _ChannelLevelAdapter {
  _ChannelLevelAdapter(this._channel, this._getMethod, this._setMethod) {
    unawaited(_loadInitial());
  }

  final MethodChannel _channel;
  final String _getMethod;
  final String _setMethod;

  double _current = 0.5;
  bool _hasLocalWrite = false;

  double get current => _current;

  Future<void> _loadInitial() async {
    try {
      final raw = await _channel.invokeMethod<num>(_getMethod);
      if (!_hasLocalWrite && raw != null) {
        _current = raw.toDouble().clamp(0.0, 1.0);
      }
    } on MissingPluginException {
      // 测试环境或非 Android 宿主无原生实现，保留默认值即可。
    } on PlatformException {
      // 原生读取偶发异常时不阻断播放器启动。
    }
  }

  Future<void> set(double value) async {
    _hasLocalWrite = true;
    final clamped = value.clamp(0.0, 1.0).toDouble();
    // 拖拽期间必须同步更新内存态，避免平台通道异步往返造成手势回弹。
    _current = clamped;
    try {
      await _channel.invokeMethod<void>(_setMethod, <String, Object?>{
        'value': clamped,
      });
    } on MissingPluginException {
      // 无原生插件时静默降级。
    } on PlatformException {
      // 忽略平台通道单次写入失败，等待后续拖拽刷新。
    }
  }
}

/// 连接 Android `com.example.app/brightness` 通道的屏幕亮度调节器。
class AndroidBrightnessHelper implements BrightnessHelper {
  AndroidBrightnessHelper({MethodChannel? channel})
    : _adapter = _ChannelLevelAdapter(
        channel ?? const MethodChannel('com.example.app/brightness'),
        'getBrightness',
        'setBrightness',
      );

  final _ChannelLevelAdapter _adapter;

  @override
  double get current => _adapter.current;

  @override
  Future<void> set(double value) => _adapter.set(value);
}

/// 连接 Android `com.example.app/volume` 通道的媒体音量调节器。
class AndroidVolumeHelper implements VolumeHelper {
  AndroidVolumeHelper({MethodChannel? channel})
    : _adapter = _ChannelLevelAdapter(
        channel ?? const MethodChannel('com.example.app/volume'),
        'getVolume',
        'setVolume',
      );

  final _ChannelLevelAdapter _adapter;

  @override
  double get current => _adapter.current;

  @override
  Future<void> set(double value) => _adapter.set(value);
}

/// 按当前运行平台构造播放器手势调节器；仅 Android 挂载原生亮度与系统音量通道。
(BrightnessHelper?, VolumeHelper?) createPlatformGestureHelpers({
  TargetPlatform? platform,
}) {
  if ((platform ?? defaultTargetPlatform) != TargetPlatform.android) {
    return (null, null);
  }
  return (AndroidBrightnessHelper(), AndroidVolumeHelper());
}
