/// [INPUT]: depends on MethodChannel, ChangeNotifier, defaultTargetPlatform, and kIsWeb from Flutter services/foundation
/// [OUTPUT]: provides DesktopWindowState and DesktopWindowService bridging native Win32 borderless frame and fullscreen state
/// [POS]: core/services/ single source of truth for desktop window chrome, fullscreen transitions, and caption actions
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

// ============================================================================
// 桌面端窗口状态模型
// ============================================================================

/// 描述桌面端顶层窗口与标题栏外观的不可变状态快照。
@immutable
class DesktopWindowState {
  const DesktopWindowState({
    this.isMaximized = false,
    this.isFullscreen = false,
    this.isFocused = true,
    this.darkChrome = false,
    this.titleOverride,
  });

  final bool isMaximized;
  final bool isFullscreen;
  final bool isFocused;
  final bool darkChrome;
  final String? titleOverride;

  DesktopWindowState copyWith({
    bool? isMaximized,
    bool? isFullscreen,
    bool? isFocused,
    bool? darkChrome,
    String? titleOverride,
    bool clearTitleOverride = false,
  }) => DesktopWindowState(
    isMaximized: isMaximized ?? this.isMaximized,
    isFullscreen: isFullscreen ?? this.isFullscreen,
    isFocused: isFocused ?? this.isFocused,
    darkChrome: darkChrome ?? this.darkChrome,
    titleOverride: clearTitleOverride
        ? null
        : (titleOverride ?? this.titleOverride),
  );

  @override
  bool operator ==(Object other) =>
      other is DesktopWindowState &&
      other.isMaximized == isMaximized &&
      other.isFullscreen == isFullscreen &&
      other.isFocused == isFocused &&
      other.darkChrome == darkChrome &&
      other.titleOverride == titleOverride;

  @override
  int get hashCode => Object.hash(
    isMaximized,
    isFullscreen,
    isFocused,
    darkChrome,
    titleOverride,
  );
}

// ============================================================================
// 原生 Win32 窗口通信服务（odvp/window）
// ============================================================================

/// 负责与 Windows 原生 Runner 协同控制无边框拖拽、标题栏按钮、系统菜单与真正全屏切换。
class DesktopWindowService extends ChangeNotifier {
  DesktopWindowService._(this._channel, this._supportedOverride);

  factory DesktopWindowService({
    MethodChannel? channel,
    bool? supportedOverride,
  }) => DesktopWindowService._(
    channel ?? const MethodChannel('odvp/window'),
    supportedOverride,
  );

  static final DesktopWindowService instance = DesktopWindowService();

  final MethodChannel _channel;
  final bool? _supportedOverride;

  DesktopWindowState _state = const DesktopWindowState();
  Object? _chromeOwner;

  DesktopWindowState get state => _state;

  bool get isSupported =>
      _supportedOverride ??
      (!kIsWeb && defaultTargetPlatform == TargetPlatform.windows);

  /// 注册原生状态回调并拉取初始窗口状态；在非支持平台或无宿主环境测试中安全降级。
  Future<void> initialize() async {
    _channel.setMethodCallHandler(_handleNativeCall);
    if (!isSupported) return;
    try {
      final raw = await _channel.invokeMethod<Object?>('getState');
      if (raw is Map<Object?, Object?>) {
        _applyNativeMap(raw);
      }
    } on MissingPluginException {
      // Widget test 或无 Windows 宿主注册时忽略。
    } on PlatformException {
      // 宿主尚未就绪时保留默认状态，后续由 onStateChanged 同步。
    }
  }

  Future<void> _handleNativeCall(MethodCall call) async {
    if (call.method == 'onStateChanged') {
      final args = call.arguments;
      if (args is Map<Object?, Object?>) {
        _applyNativeMap(args);
      }
    }
  }

  void _applyNativeMap(Map<Object?, Object?> map) {
    final next = _state.copyWith(
      isMaximized: map['isMaximized'] is bool
          ? map['isMaximized']! as bool
          : _state.isMaximized,
      isFullscreen: map['isFullscreen'] is bool
          ? map['isFullscreen']! as bool
          : _state.isFullscreen,
      isFocused: map['isFocused'] is bool
          ? map['isFocused']! as bool
          : _state.isFocused,
    );
    if (next != _state) {
      _state = next;
      notifyListeners();
    }
  }

  Future<bool> _invokeVoid(String method) async {
    if (!isSupported) return false;
    try {
      await _channel.invokeMethod<void>(method);
      return true;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }

  Future<void> startDragging() async {
    await _invokeVoid('startDragging');
  }

  Future<void> minimize() async {
    await _invokeVoid('minimize');
  }

  Future<void> toggleMaximize() async {
    await _invokeVoid('toggleMaximize');
  }

  Future<void> close() async {
    await _invokeVoid('close');
  }

  Future<void> showSystemMenu() async {
    await _invokeVoid('showSystemMenu');
  }

  Future<void> enterFullscreen() async {
    final invoked = await _invokeVoid('enterFullscreen');
    if (invoked && !_state.isFullscreen) {
      _state = _state.copyWith(isFullscreen: true);
      notifyListeners();
    }
  }

  Future<void> exitFullscreen() async {
    final invoked = await _invokeVoid('exitFullscreen');
    if (invoked && _state.isFullscreen) {
      _state = _state.copyWith(isFullscreen: false);
      notifyListeners();
    }
  }

  /// 在进入/退出桌面播放器时切换标题栏暗色主题与视频标题；可选 [owner] 防止旧页面释放覆盖新页面。
  void setPlayerChrome({
    required bool active,
    String? title,
    Object? owner,
  }) {
    if (!active &&
        owner != null &&
        _chromeOwner != null &&
        !identical(_chromeOwner, owner)) {
      return;
    }
    _chromeOwner = active ? owner : null;
    final next = _state.copyWith(
      darkChrome: active,
      titleOverride: active ? title : null,
      clearTitleOverride: !active,
    );
    if (next != _state) {
      _state = next;
      notifyListeners();
    }
  }
}
