/// [INPUT]: depends on VideoState/toggleFullscreen/isFullscreen from media_kit_video, Player from media_kit, DesktopPlayerUiState, popovers, desktop_player_hud.dart, and desktop_player_bars.dart
/// [OUTPUT]: provides desktopVideoControlsBuilder mouse/keyboard desktop video player HUD
/// [POS]: widgets/ desktop-ergonomic video control overlay replacing mobile touch chrome on Windows
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';
import 'package:media_kit_video/media_kit_video_controls/media_kit_video_controls.dart'
    as controls;

import '../core/models/drive_item.dart';
import '../core/theme/smartisan_kit.dart';
import '../pages/player/desktop_player_popovers.dart';
import 'desktop_player_bars.dart';
import 'desktop_player_hud.dart';

// ============================================================================
// 桌面端视频控制器构造入口
// ============================================================================

/// 构建桌面端播放器控制层：同步显隐顶/底栏、自动隐藏鼠标指针、内联音量、悬停进度预览、弹出式菜单与右侧播放列表。
VideoControlsBuilder desktopVideoControlsBuilder({
  required DesktopPlayerUiState uiState,
  required VoidCallback onClose,
  required ValueChanged<DriveItem> onSelectVideo,
  required ValueChanged<double> onSelectSpeed,
  required ValueChanged<String> onSelectSubtitle,
  required ValueChanged<String> onSelectAudio,
  required VoidCallback onOpenSubtitleAppearance,
  required ValueChanged<Duration> onSeekBy,
  required ValueChanged<double> onNudgeVolume,
  required VoidCallback onToggleMute,
  required ValueChanged<int> onStepSpeed,
  required bool Function() isLoadingOrError,
}) {
  return (state) => _DesktopPlayerControls(
    state: state,
    uiState: uiState,
    onClose: onClose,
    onSelectVideo: onSelectVideo,
    onSelectSpeed: onSelectSpeed,
    onSelectSubtitle: onSelectSubtitle,
    onSelectAudio: onSelectAudio,
    onOpenSubtitleAppearance: onOpenSubtitleAppearance,
    onSeekBy: onSeekBy,
    onNudgeVolume: onNudgeVolume,
    onToggleMute: onToggleMute,
    onStepSpeed: onStepSpeed,
    isLoadingOrError: isLoadingOrError,
  );
}

class _DesktopPlayerControls extends StatefulWidget {
  const _DesktopPlayerControls({
    required this.state,
    required this.uiState,
    required this.onClose,
    required this.onSelectVideo,
    required this.onSelectSpeed,
    required this.onSelectSubtitle,
    required this.onSelectAudio,
    required this.onOpenSubtitleAppearance,
    required this.onSeekBy,
    required this.onNudgeVolume,
    required this.onToggleMute,
    required this.onStepSpeed,
    required this.isLoadingOrError,
  });

  final VideoState state;
  final DesktopPlayerUiState uiState;
  final VoidCallback onClose;
  final ValueChanged<DriveItem> onSelectVideo;
  final ValueChanged<double> onSelectSpeed;
  final ValueChanged<String> onSelectSubtitle;
  final ValueChanged<String> onSelectAudio;
  final VoidCallback onOpenSubtitleAppearance;
  final ValueChanged<Duration> onSeekBy;
  final ValueChanged<double> onNudgeVolume;
  final VoidCallback onToggleMute;
  final ValueChanged<int> onStepSpeed;
  final bool Function() isLoadingOrError;

  @override
  State<_DesktopPlayerControls> createState() => _DesktopPlayerControlsState();
}

class _DesktopPlayerControlsState extends State<_DesktopPlayerControls> {
  static const _hideDelay = Duration(seconds: 3);

  bool _visible = true;
  bool _playing = true;
  bool _hoveringBar = false;
  bool _playlistOpen = false;
  DesktopActivePopover _popover = DesktopActivePopover.none;

  Timer? _hideTimer;
  Timer? _hudTimer;
  IconData? _hudIcon;
  String? _hudLabel;
  StreamSubscription<bool>? _playingSub;
  final FocusNode _focusNode = FocusNode(debugLabel: 'DesktopPlayerControls');
  int _lastFocusEpoch = 0;

  Player get _player => widget.state.widget.controller.player;

  bool get _keepVisible =>
      !_playing ||
      _hoveringBar ||
      _popover != DesktopActivePopover.none ||
      _playlistOpen;

  @override
  void initState() {
    super.initState();
    _playing = _player.state.playing;
    _lastFocusEpoch = widget.uiState.focusEpoch;
    widget.uiState.addListener(_onUiStateChanged);
    _restartHideTimer();
    _playingSub = _player.stream.playing.listen((playing) {
      if (!mounted) return;
      _playing = playing;
      if (playing) {
        _restartHideTimer();
      } else {
        _hideTimer?.cancel();
        if (!_visible) setState(() => _visible = true);
      }
    });
  }

  void _onUiStateChanged() {
    if (widget.uiState.focusEpoch == _lastFocusEpoch) return;
    _lastFocusEpoch = widget.uiState.focusEpoch;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _focusNode.requestFocus();
    });
  }

  @override
  void dispose() {
    widget.uiState.removeListener(_onUiStateChanged);
    _focusNode.dispose();
    _hideTimer?.cancel();
    _hudTimer?.cancel();
    unawaited(_playingSub?.cancel());
    super.dispose();
  }

  void _restartHideTimer() {
    _hideTimer?.cancel();
    if (_keepVisible) return;
    _hideTimer = Timer(_hideDelay, () {
      if (mounted && !_keepVisible) {
        setState(() => _visible = false);
      }
    });
  }

  void _revealAndSchedule() {
    if (!_visible) setState(() => _visible = true);
    _restartHideTimer();
  }

  void _setPopover(DesktopActivePopover next) {
    setState(() {
      _popover = _popover == next ? DesktopActivePopover.none : next;
      if (_popover != DesktopActivePopover.none) _visible = true;
    });
    _restartHideTimer();
  }

  void _togglePlaylist() {
    setState(() {
      _playlistOpen = !_playlistOpen;
      if (_playlistOpen) {
        _popover = DesktopActivePopover.none;
        _visible = true;
      }
    });
    _restartHideTimer();
  }

  void _showHud(IconData icon, String? label) {
    _hudTimer?.cancel();
    setState(() {
      _hudIcon = icon;
      _hudLabel = label;
    });
    _hudTimer = Timer(const Duration(milliseconds: 900), () {
      if (mounted) {
        setState(() {
          _hudIcon = null;
          _hudLabel = null;
        });
      }
    });
  }

  void _onCanvasTap() {
    if (_popover != DesktopActivePopover.none) {
      setState(() => _popover = DesktopActivePopover.none);
      _restartHideTimer();
      return;
    }
    if (_playlistOpen) {
      setState(() => _playlistOpen = false);
      _restartHideTimer();
      return;
    }
    final nextPlaying = !_player.state.playing;
    unawaited(_player.playOrPause());
    _showHud(nextPlaying ? SGlyphs.play : SGlyphs.pause, null);
    _revealAndSchedule();
  }

  void _onCanvasDoubleTap() {
    _revealAndSchedule();
    unawaited(controls.toggleFullscreen(context));
  }

  KeyEventResult _onKeyEvent(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent) return KeyEventResult.ignored;
    final key = event.logicalKey;

    if (key == LogicalKeyboardKey.escape) {
      if (_popover != DesktopActivePopover.none) {
        setState(() => _popover = DesktopActivePopover.none);
        return KeyEventResult.handled;
      }
      if (_playlistOpen) {
        setState(() => _playlistOpen = false);
        return KeyEventResult.handled;
      }
      if (controls.isFullscreen(context)) {
        unawaited(controls.exitFullscreen(context));
      } else {
        widget.onClose();
      }
      return KeyEventResult.handled;
    }

    if (widget.isLoadingOrError()) return KeyEventResult.ignored;

    if (key == LogicalKeyboardKey.space || key == LogicalKeyboardKey.keyK) {
      final nextPlaying = !_player.state.playing;
      unawaited(_player.playOrPause());
      _showHud(nextPlaying ? SGlyphs.play : SGlyphs.pause, null);
      _revealAndSchedule();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowLeft) {
      widget.onSeekBy(const Duration(seconds: -5));
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowRight) {
      widget.onSeekBy(const Duration(seconds: 5));
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyJ) {
      widget.onSeekBy(const Duration(seconds: -10));
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyL) {
      widget.onSeekBy(const Duration(seconds: 10));
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowUp) {
      widget.onNudgeVolume(5);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.arrowDown) {
      widget.onNudgeVolume(-5);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyM) {
      widget.onToggleMute();
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyF) {
      unawaited(controls.toggleFullscreen(context));
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.keyC) {
      _setPopover(DesktopActivePopover.subtitle);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.bracketLeft) {
      widget.onStepSpeed(-1);
      return KeyEventResult.handled;
    }
    if (key == LogicalKeyboardKey.bracketRight) {
      widget.onStepSpeed(1);
      return KeyEventResult.handled;
    }
    return KeyEventResult.ignored;
  }

  @override
  Widget build(BuildContext context) {
    final hideCursor = !_visible && !_keepVisible;
    final fullscreen = controls.isFullscreen(context);

    return Focus(
      focusNode: _focusNode,
      autofocus: true,
      onKeyEvent: _onKeyEvent,
      child: MouseRegion(
        cursor: hideCursor ? SystemMouseCursors.none : SystemMouseCursors.basic,
        onHover: (_) => _revealAndSchedule(),
        onExit: (_) {
          if (!_keepVisible && _visible) {
            _restartHideTimer();
          }
        },
        child: ListenableBuilder(
          listenable: widget.uiState,
          builder: (context, _) {
            final ui = widget.uiState;
            return Stack(
              fit: StackFit.expand,
              children: [
                // 画面交互底层：单击播放/暂停、双击全屏、滚轮调音量
                Positioned.fill(
                  child: Listener(
                    onPointerDown: (_) {
                      if (!_focusNode.hasFocus) _focusNode.requestFocus();
                    },
                    onPointerSignal: (event) {
                      if (event is PointerScrollEvent && !_playlistOpen) {
                        final delta = -event.scrollDelta.dy / 120 * 5;
                        final nextVol =
                            (_player.state.volume + delta).clamp(0.0, 100.0);
                        widget.onNudgeVolume(delta);
                        _showHud(
                          nextVol <= 0 ? SGlyphs.mute : SGlyphs.volume,
                          '${nextVol.round()}%',
                        );
                      }
                    },
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: _onCanvasTap,
                      onDoubleTap: _onCanvasDoubleTap,
                    ),
                  ),
                ),

                // 中央缓冲指示与瞬态操作 HUD
                Center(
                  child: StreamBuilder<bool>(
                    stream: _player.stream.buffering,
                    initialData: _player.state.buffering,
                    builder: (context, snapshot) {
                      final buffering = snapshot.data ?? false;
                      if (buffering) {
                        return const SizedBox(
                          width: 44,
                          height: 44,
                          child: CircularProgressIndicator(
                            strokeWidth: 3,
                            color: Colors.white,
                          ),
                        );
                      }
                      if (_hudIcon != null) {
                        return DesktopCenterHudPill(
                          icon: _hudIcon!,
                          label: _hudLabel,
                        );
                      }
                      return const SizedBox.shrink();
                    },
                  ),
                ),

                // 顶部控制栏（随底部控制栏同步隐藏）
                Positioned(
                  top: 0,
                  left: 0,
                  right: _playlistOpen ? 300 : 0,
                  child: AnimatedOpacity(
                    opacity: _visible ? 1.0 : 0.0,
                    duration: const Duration(milliseconds: 180),
                    child: IgnorePointer(
                      ignoring: !_visible,
                      child: MouseRegion(
                        onEnter: (_) {
                          _hoveringBar = true;
                          _hideTimer?.cancel();
                        },
                        onExit: (_) {
                          _hoveringBar = false;
                          _restartHideTimer();
                        },
                        child: DesktopPlayerTopBar(
                          title: ui.video.name,
                          currentIndex: ui.currentIndex,
                          totalCount: ui.playableSiblings.length,
                          playlistOpen: _playlistOpen,
                          onBack: () {
                            if (fullscreen) {
                              unawaited(controls.exitFullscreen(context));
                            } else {
                              widget.onClose();
                            }
                          },
                          onTogglePlaylist: ui.playableSiblings.length > 1
                              ? _togglePlaylist
                              : null,
                        ),
                      ),
                    ),
                  ),
                ),

                // 底部精密控制栏
                Positioned(
                  left: 0,
                  right: _playlistOpen ? 300 : 0,
                  bottom: 0,
                  child: AnimatedOpacity(
                    opacity: _visible ? 1.0 : 0.0,
                    duration: const Duration(milliseconds: 180),
                    child: IgnorePointer(
                      ignoring: !_visible,
                      child: MouseRegion(
                        onEnter: (_) {
                          _hoveringBar = true;
                          _hideTimer?.cancel();
                        },
                        onExit: (_) {
                          _hoveringBar = false;
                          _restartHideTimer();
                        },
                        child: DesktopPlayerBottomBar(
                          player: _player,
                          ui: ui,
                          fullscreen: fullscreen,
                          activePopover: _popover,
                          playlistOpen: _playlistOpen,
                          onInteract: _revealAndSchedule,
                          onSelectVideo: widget.onSelectVideo,
                          onToggleMute: widget.onToggleMute,
                          onTogglePopover: _setPopover,
                          onTogglePlaylist: _togglePlaylist,
                          onToggleFullscreen: () =>
                              unawaited(controls.toggleFullscreen(context)),
                        ),
                      ),
                    ),
                  ),
                ),

                // 底部锚定浮层菜单（倍速 / 字幕 / 音轨）
                if (_popover != DesktopActivePopover.none)
                  Positioned(
                    right: (_playlistOpen ? 300.0 : 0.0) + 18.0,
                    bottom: 84,
                    child: MouseRegion(
                      onEnter: (_) {
                        _hoveringBar = true;
                        _hideTimer?.cancel();
                      },
                      onExit: (_) {
                        _hoveringBar = false;
                        _restartHideTimer();
                      },
                      child: switch (_popover) {
                        DesktopActivePopover.speed => DesktopSpeedPopover(
                          currentSpeed: ui.speed,
                          onSelected: (speed) {
                            widget.onSelectSpeed(speed);
                            setState(() => _popover = DesktopActivePopover.none);
                            _restartHideTimer();
                          },
                        ),
                        DesktopActivePopover.subtitle => DesktopTrackPopover(
                          title: 'Subtitles',
                          groups: ui.subtitleGroups,
                          selectedId: ui.selectedSubtitleId,
                          onSelected: (id) {
                            widget.onSelectSubtitle(id);
                            setState(() => _popover = DesktopActivePopover.none);
                            _restartHideTimer();
                          },
                          footerLabel: 'Subtitle appearance…',
                          footerIcon: SGlyphs.textSize,
                          onFooterTap: () {
                            setState(() => _popover = DesktopActivePopover.none);
                            widget.onOpenSubtitleAppearance();
                          },
                        ),
                        DesktopActivePopover.audio => DesktopTrackPopover(
                          title: 'Audio track',
                          groups: ui.audioGroups,
                          selectedId: ui.selectedAudioId,
                          onSelected: (id) {
                            widget.onSelectAudio(id);
                            setState(() => _popover = DesktopActivePopover.none);
                            _restartHideTimer();
                          },
                        ),
                        DesktopActivePopover.none => const SizedBox.shrink(),
                      },
                    ),
                  ),

                // 右侧播放列表抽屉
                if (_playlistOpen)
                  Positioned(
                    top: 0,
                    right: 0,
                    bottom: 0,
                    child: DesktopPlaylistDrawer(
                      videos: ui.playableSiblings,
                      currentVideoId: ui.video.id,
                      progressMap: ui.progressMap,
                      onSelect: (item) {
                        widget.onSelectVideo(item);
                        _revealAndSchedule();
                      },
                      onClose: () {
                        setState(() => _playlistOpen = false);
                        _restartHideTimer();
                      },
                    ),
                  ),
              ],
            );
          },
        ),
      ),
    );
  }
}
