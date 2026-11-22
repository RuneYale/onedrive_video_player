/// [INPUT]: depends on VideoState/toggleFullscreen/isFullscreen from media_kit_video, Player from media_kit, DesktopPlayerUiState, popovers, and desktop_player_hud.dart
/// [OUTPUT]: provides desktopVideoControlsBuilder mouse/keyboard desktop video player HUD
/// [POS]: widgets/ desktop-ergonomic video control overlay replacing mobile touch chrome on Windows
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';
import 'package:media_kit_video/media_kit_video_controls/media_kit_video_controls.dart'
    as controls;

import '../core/models/drive_item.dart';
import '../core/theme/app_theme.dart';
import '../core/theme/smartisan_kit.dart';
import '../pages/player/desktop_player_popovers.dart';
import '../pages/player/subtitle_choices.dart';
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

enum _ActivePopover { none, speed, subtitle, audio }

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
  _ActivePopover _popover = _ActivePopover.none;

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
      _popover != _ActivePopover.none ||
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

  void _setPopover(_ActivePopover next) {
    setState(() {
      _popover = _popover == next ? _ActivePopover.none : next;
      if (_popover != _ActivePopover.none) _visible = true;
    });
    _restartHideTimer();
  }

  void _togglePlaylist() {
    setState(() {
      _playlistOpen = !_playlistOpen;
      if (_playlistOpen) {
        _popover = _ActivePopover.none;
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
    if (_popover != _ActivePopover.none) {
      setState(() => _popover = _ActivePopover.none);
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
      if (_popover != _ActivePopover.none) {
        setState(() => _popover = _ActivePopover.none);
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
      _setPopover(_ActivePopover.subtitle);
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
                        child: _DesktopTopBar(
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
                        child: _DesktopBottomBar(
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
                if (_popover != _ActivePopover.none)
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
                        _ActivePopover.speed => DesktopSpeedPopover(
                          currentSpeed: ui.speed,
                          onSelected: (speed) {
                            widget.onSelectSpeed(speed);
                            setState(() => _popover = _ActivePopover.none);
                            _restartHideTimer();
                          },
                        ),
                        _ActivePopover.subtitle => DesktopTrackPopover(
                          title: 'Subtitles',
                          groups: ui.subtitleGroups,
                          selectedId: ui.selectedSubtitleId,
                          onSelected: (id) {
                            widget.onSelectSubtitle(id);
                            setState(() => _popover = _ActivePopover.none);
                            _restartHideTimer();
                          },
                          footerLabel: 'Subtitle appearance…',
                          footerIcon: SGlyphs.textSize,
                          onFooterTap: () {
                            setState(() => _popover = _ActivePopover.none);
                            widget.onOpenSubtitleAppearance();
                          },
                        ),
                        _ActivePopover.audio => DesktopTrackPopover(
                          title: 'Audio track',
                          groups: ui.audioGroups,
                          selectedId: ui.selectedAudioId,
                          onSelected: (id) {
                            widget.onSelectAudio(id);
                            setState(() => _popover = _ActivePopover.none);
                            _restartHideTimer();
                          },
                        ),
                        _ActivePopover.none => const SizedBox.shrink(),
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

// ============================================================================
// 桌面端顶部栏与底部控制栏
// ============================================================================

class _DesktopTopBar extends StatelessWidget {
  const _DesktopTopBar({
    required this.title,
    required this.currentIndex,
    required this.totalCount,
    required this.playlistOpen,
    required this.onBack,
    this.onTogglePlaylist,
  });

  final String title;
  final int currentIndex;
  final int totalCount;
  final bool playlistOpen;
  final VoidCallback onBack;
  final VoidCallback? onTogglePlaylist;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            Colors.black.withValues(alpha: 0.72),
            Colors.transparent,
          ],
        ),
      ),
      child: Row(
        children: [
          DesktopPlayerBarIconButton(
            icon: SGlyphs.arrowLeft,
            tooltip: 'Back (Esc)',
            onTap: onBack,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 14.5,
                fontWeight: FontWeight.w600,
                shadows: [Shadow(blurRadius: 8, color: Colors.black54)],
              ),
            ),
          ),
          if (totalCount > 1 && currentIndex >= 0) ...[
            const SizedBox(width: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(SRadii.pill),
              ),
              child: Text(
                '${currentIndex + 1} / $totalCount',
                style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                  color: Colors.white,
                  fontFeatures: AppTheme.tabularFigures,
                ),
              ),
            ),
          ],
          if (onTogglePlaylist != null) ...[
            const SizedBox(width: 8),
            DesktopPlayerBarIconButton(
              icon: SGlyphs.playlist,
              tooltip: 'Playlist',
              active: playlistOpen,
              onTap: onTogglePlaylist!,
            ),
          ],
        ],
      ),
    );
  }
}

class _DesktopBottomBar extends StatelessWidget {
  const _DesktopBottomBar({
    required this.player,
    required this.ui,
    required this.fullscreen,
    required this.activePopover,
    required this.playlistOpen,
    required this.onInteract,
    required this.onSelectVideo,
    required this.onToggleMute,
    required this.onTogglePopover,
    required this.onTogglePlaylist,
    required this.onToggleFullscreen,
  });

  final Player player;
  final DesktopPlayerUiState ui;
  final bool fullscreen;
  final _ActivePopover activePopover;
  final bool playlistOpen;
  final VoidCallback onInteract;
  final ValueChanged<DriveItem> onSelectVideo;
  final VoidCallback onToggleMute;
  final ValueChanged<_ActivePopover> onTogglePopover;
  final VoidCallback onTogglePlaylist;
  final VoidCallback onToggleFullscreen;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final hasSubActive =
        ui.selectedSubtitleId != null &&
        ui.selectedSubtitleId != subtitleOffId;
    final hasMultipleAudio =
        ui.audioGroups.isNotEmpty && ui.audioGroups.first.choices.length > 1;
    final hasPlaylist = ui.playableSiblings.length > 1;

    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Colors.transparent, Color(0xDB000000)],
        ),
      ),
      padding: const EdgeInsets.fromLTRB(16, 26, 16, 10),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          DesktopSeekBar(player: player, onInteract: onInteract),
          const SizedBox(height: 6),
          Row(
            children: [
              StreamBuilder<bool>(
                stream: player.stream.playing,
                initialData: player.state.playing,
                builder: (context, snap) {
                  final playing = snap.data ?? false;
                  return DesktopPlayerBarIconButton(
                    icon: playing ? SGlyphs.pause : SGlyphs.play,
                    tooltip: playing ? 'Pause (Space)' : 'Play (Space)',
                    size: 20,
                    onTap: () {
                      onInteract();
                      unawaited(player.playOrPause());
                    },
                  );
                },
              ),
              if (hasPlaylist) ...[
                DesktopPlayerBarIconButton(
                  icon: SGlyphs.skipPrevious,
                  tooltip: 'Previous video',
                  onTap: ui.hasPrevious
                      ? () => onSelectVideo(ui.previousVideo!)
                      : null,
                ),
                DesktopPlayerBarIconButton(
                  icon: SGlyphs.skipNext,
                  tooltip: 'Next video',
                  onTap: ui.hasNext ? () => onSelectVideo(ui.nextVideo!) : null,
                ),
              ],
              const SizedBox(width: 4),
              DesktopInlineVolumeControl(
                player: player,
                onInteract: onInteract,
                onToggleMute: onToggleMute,
              ),
              const SizedBox(width: 10),
              DesktopPlayerTimeLabel(player: player),
              const Spacer(),
              DesktopSpeedTextButton(
                speed: ui.speed,
                active: activePopover == _ActivePopover.speed,
                accent: p.accent,
                onTap: () => onTogglePopover(_ActivePopover.speed),
              ),
              const SizedBox(width: 4),
              DesktopPlayerBarIconButton(
                icon: SGlyphs.subtitles,
                tooltip: 'Subtitles (C)',
                active: activePopover == _ActivePopover.subtitle,
                showDot: hasSubActive,
                onTap: () => onTogglePopover(_ActivePopover.subtitle),
              ),
              if (hasMultipleAudio)
                DesktopPlayerBarIconButton(
                  icon: SGlyphs.headphones,
                  tooltip: 'Audio track',
                  active: activePopover == _ActivePopover.audio,
                  onTap: () => onTogglePopover(_ActivePopover.audio),
                ),
              if (hasPlaylist)
                DesktopPlayerBarIconButton(
                  icon: SGlyphs.playlist,
                  tooltip: 'Playlist',
                  active: playlistOpen,
                  onTap: onTogglePlaylist,
                ),
              DesktopPlayerBarIconButton(
                icon: fullscreen ? SGlyphs.fullscreenExit : SGlyphs.fullscreen,
                tooltip: fullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)',
                onTap: () {
                  onInteract();
                  onToggleFullscreen();
                },
              ),
            ],
          ),
        ],
      ),
    );
  }
}
