/// [INPUT]: depends on VideoState/controls from media_kit_video, Player from media_kit, AppTheme, Smartisan tokens, formatDuration, player_chrome.dart, and player_playback_utils.dart
/// [OUTPUT]: provides subtitleVideoControlsBuilder mobile Smartisan player controls with synchronized top/bottom bars, safe-area insets, and double-tap seek
/// [POS]: widgets/ mobile player control overlay replacing media_kit default Material controls
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';
import 'package:media_kit_video/media_kit_video_controls/media_kit_video_controls.dart'
    as controls;

import '../core/theme/app_theme.dart';
import '../core/theme/smartisan_kit.dart';
import '../core/utils/format.dart';
import '../core/widgets/smartisan_extras.dart';
import '../pages/player/player_chrome.dart';
import '../pages/player/player_playback_utils.dart';

// ============================================================================
// 移动端 Smartisan 播放器控制层入口
// ============================================================================

/// 构建移动端播放器控制层：顶栏与底栏联动 3 秒自动隐藏，支持双击快进退/暂停与缓冲进度条。
VideoControlsBuilder subtitleVideoControlsBuilder({
  required String title,
  required VoidCallback onClose,
  required VoidCallback onSubtitleTap,
  required VoidCallback onSpeedTap,
  VoidCallback? onAudioTap,
  VoidCallback? onLockTap,
  bool locked = false,
}) {
  return (state) => _PlayerControls(
    state: state,
    title: title,
    onClose: onClose,
    onSubtitleTap: onSubtitleTap,
    onSpeedTap: onSpeedTap,
    onAudioTap: onAudioTap,
    onLockTap: onLockTap,
    locked: locked,
  );
}

class _PlayerControls extends StatefulWidget {
  const _PlayerControls({
    required this.state,
    required this.title,
    required this.onClose,
    required this.onSubtitleTap,
    required this.onSpeedTap,
    this.onAudioTap,
    this.onLockTap,
    this.locked = false,
  });

  final VideoState state;
  final String title;
  final VoidCallback onClose;
  final VoidCallback onSubtitleTap;
  final VoidCallback onSpeedTap;
  final VoidCallback? onAudioTap;
  final VoidCallback? onLockTap;
  final bool locked;

  @override
  State<_PlayerControls> createState() => _PlayerControlsState();
}

class _PlayerControlsState extends State<_PlayerControls> {
  static const _hideDelay = Duration(seconds: 3);

  bool _visible = true;
  bool _volumeOpen = false;
  bool _playing = true;
  Offset? _lastDoubleTapPosition;
  IconData? _tapHudIcon;
  String? _tapHudLabel;

  Timer? _hideTimer;
  Timer? _tapHudTimer;
  StreamSubscription<bool>? _playingSub;

  Player get _player => widget.state.widget.controller.player;

  @override
  void initState() {
    super.initState();
    _playing = _player.state.playing;
    _restartHideTimer();
    // 暂停期间保持控制栏常驻，方便用户恢复播放或切换字幕倍速。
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

  @override
  void dispose() {
    _hideTimer?.cancel();
    _tapHudTimer?.cancel();
    unawaited(_playingSub?.cancel());
    super.dispose();
  }

  void _restartHideTimer() {
    _hideTimer?.cancel();
    if (!_playing) return;
    _hideTimer = Timer(_hideDelay, () {
      if (mounted) setState(() => _visible = false);
    });
  }

  void _showAndSchedule() {
    if (!_visible) setState(() => _visible = true);
    if (_volumeOpen) {
      _hideTimer?.cancel();
    } else {
      _restartHideTimer();
    }
  }

  void _toggle() {
    setState(() {
      _visible = !_visible;
      if (!_visible) _volumeOpen = false;
    });
    if (_visible) _restartHideTimer();
  }

  void _setVolumeOpen(bool open) {
    setState(() => _volumeOpen = open);
    if (open) {
      _hideTimer?.cancel();
    } else {
      _restartHideTimer();
    }
  }

  void _showTapHud(IconData icon, String label) {
    _tapHudTimer?.cancel();
    setState(() {
      _tapHudIcon = icon;
      _tapHudLabel = label;
    });
    _tapHudTimer = Timer(const Duration(milliseconds: 750), () {
      if (mounted) {
        setState(() {
          _tapHudIcon = null;
          _tapHudLabel = null;
        });
      }
    });
  }

  void _seekRelative(Duration delta) {
    final target = clampSeekPosition(
      _player.state.position + delta,
      _player.state.duration,
    );
    unawaited(_player.seek(target));
    final sign = delta.isNegative ? '−' : '+';
    _showTapHud(
      delta.isNegative ? SGlyphs.rewind : SGlyphs.fastForward,
      '$sign${delta.inSeconds.abs()}s · ${formatDuration(target)}',
    );
    if (_visible) _restartHideTimer();
  }

  void _onDoubleTap() {
    final width = context.size?.width ?? 0;
    final dx = _lastDoubleTapPosition?.dx;
    if (width > 0 && dx != null && dx < width * 0.35) {
      _seekRelative(const Duration(seconds: -10));
      return;
    }
    if (width > 0 && dx != null && dx > width * 0.65) {
      _seekRelative(const Duration(seconds: 10));
      return;
    }
    final nextPlaying = !_player.state.playing;
    unawaited(_player.playOrPause());
    _showTapHud(
      nextPlaying ? SGlyphs.play : SGlyphs.pause,
      nextPlaying ? 'Playing' : 'Paused',
    );
    _showAndSchedule();
  }

  @override
  Widget build(BuildContext context) {
    return MouseRegion(
      onHover: (_) => _showAndSchedule(),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: _toggle,
        onDoubleTapDown: (d) => _lastDoubleTapPosition = d.localPosition,
        onDoubleTap: _onDoubleTap,
        child: Stack(
          fit: StackFit.expand,
          children: [
            // 中央缓冲转圈与双击快进退反馈胶囊。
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
                  if (_tapHudIcon != null && _tapHudLabel != null) {
                    return IgnorePointer(
                      child: _TapFeedbackPill(
                        icon: _tapHudIcon!,
                        label: _tapHudLabel!,
                      ),
                    );
                  }
                  return const SizedBox.shrink();
                },
              ),
            ),
            // 同步显隐顶部栏：承载关闭、片名、音轨与锁屏按钮。
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: AnimatedOpacity(
                opacity: _visible ? 1.0 : 0.0,
                duration: const Duration(milliseconds: 200),
                child: IgnorePointer(
                  ignoring: !_visible,
                  child: PlayerTopBar(
                    title: widget.title,
                    onClose: widget.onClose,
                    actions: [
                      if (widget.onAudioTap != null)
                        _Control(
                          icon: SGlyphs.headphones,
                          label: 'Audio track',
                          onPressed: () {
                            _restartHideTimer();
                            _setVolumeOpen(false);
                            widget.onAudioTap!();
                          },
                        ),
                      if (widget.onLockTap != null)
                        _Control(
                          icon: SGlyphs.lock,
                          label: widget.locked
                              ? 'Unlock controls'
                              : 'Lock controls',
                          onPressed: () {
                            _restartHideTimer();
                            _setVolumeOpen(false);
                            widget.onLockTap!();
                          },
                        ),
                    ],
                  ),
                ),
              ),
            ),
            // 同步显隐底部控制栏（带安全区适配，防全面屏手势条裁切）。
            Positioned(
              left: 0,
              right: 0,
              bottom: 0,
              child: AnimatedOpacity(
                opacity: _visible ? 1.0 : 0.0,
                duration: const Duration(milliseconds: 200),
                child: IgnorePointer(
                  ignoring: !_visible,
                  child: _BottomBar(
                    player: _player,
                    volumeOpen: _volumeOpen,
                    onVolumeOpenChanged: _setVolumeOpen,
                    onSubtitleTap: widget.onSubtitleTap,
                    onSpeedTap: widget.onSpeedTap,
                    onInteract: _restartHideTimer,
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _TapFeedbackPill extends StatelessWidget {
  const _TapFeedbackPill({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.72),
        borderRadius: BorderRadius.circular(SRadii.pill),
        border: Border.all(
          color: Colors.white.withValues(alpha: 0.14),
          width: SHair.xs,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, color: Colors.white, size: 17),
          const SizedBox(width: 7),
          Text(
            label,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 13,
              fontWeight: FontWeight.w600,
              fontFeatures: AppTheme.tabularFigures,
            ),
          ),
        ],
      ),
    );
  }
}

class _BottomBar extends StatelessWidget {
  const _BottomBar({
    required this.player,
    required this.volumeOpen,
    required this.onVolumeOpenChanged,
    required this.onSubtitleTap,
    required this.onSpeedTap,
    required this.onInteract,
  });

  final Player player;
  final bool volumeOpen;
  final ValueChanged<bool> onVolumeOpenChanged;
  final VoidCallback onSubtitleTap;
  final VoidCallback onSpeedTap;
  final VoidCallback onInteract;

  @override
  Widget build(BuildContext context) {
    final isFullscreen = controls.isFullscreen(context);

    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Colors.transparent, Color(0xCC000000)],
        ),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 24, 14, 10),
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  MobilePlayerSeekBar(player: player, onInteract: onInteract),
                  const SizedBox(height: 2),
                  Row(
                    children: [
                      _PlayPauseButton(player: player, onInteract: onInteract),
                      _VolumeControl(
                        player: player,
                        onInteract: onInteract,
                        open: volumeOpen,
                        onOpenChanged: onVolumeOpenChanged,
                      ),
                      Expanded(child: MobilePlayerTimeLabel(player: player)),
                      _Control(
                        icon: SGlyphs.subtitles,
                        label: 'Subtitles',
                        onPressed: () {
                          onInteract();
                          onVolumeOpenChanged(false);
                          onSubtitleTap();
                        },
                      ),
                      _Control(
                        icon: SGlyphs.speed,
                        label: 'Playback speed',
                        onPressed: () {
                          onInteract();
                          onVolumeOpenChanged(false);
                          onSpeedTap();
                        },
                      ),
                      _Control(
                        icon: isFullscreen
                            ? SGlyphs.fullscreenExit
                            : SGlyphs.fullscreen,
                        label: isFullscreen ? 'Exit fullscreen' : 'Fullscreen',
                        onPressed: () {
                          onInteract();
                          onVolumeOpenChanged(false);
                          unawaited(controls.toggleFullscreen(context));
                        },
                      ),
                    ],
                  ),
                ],
              ),
              if (volumeOpen)
                Positioned(
                  left: 0,
                  bottom: 58,
                  child: MobilePlayerVolumeCard(player: player),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PlayPauseButton extends StatelessWidget {
  const _PlayPauseButton({required this.player, required this.onInteract});

  final Player player;
  final VoidCallback onInteract;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<bool>(
      stream: player.stream.playing,
      initialData: player.state.playing,
      builder: (context, snapshot) {
        final playing = snapshot.data ?? false;
        return _Control(
          icon: playing ? SGlyphs.pause : SGlyphs.play,
          label: playing ? 'Pause' : 'Play',
          onPressed: () {
            onInteract();
            unawaited(player.playOrPause());
          },
        );
      },
    );
  }
}

/// 白色控制栏图标按钮（复用 Smartisan 回弹按压）。
class _Control extends StatelessWidget {
  const _Control({
    required this.icon,
    required this.label,
    required this.onPressed,
  });

  final IconData icon;
  final String label;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: label,
    child: Tooltip(
      message: label,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 2),
        child: SBarGlyphButton(
          icon: icon,
          size: 21,
          color: Colors.white,
          onTap: onPressed,
        ),
      ),
    ),
  );
}

class _VolumeControl extends StatelessWidget {
  const _VolumeControl({
    required this.player,
    required this.onInteract,
    required this.open,
    required this.onOpenChanged,
  });

  final Player player;
  final VoidCallback onInteract;
  final bool open;
  final ValueChanged<bool> onOpenChanged;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<double>(
      stream: player.stream.volume,
      initialData: player.state.volume,
      builder: (context, snapshot) {
        final volume = (snapshot.data ?? 100.0).clamp(0.0, 100.0);
        return _Control(
          icon: volume <= 0 ? SGlyphs.mute : SGlyphs.volume,
          label: 'Volume',
          onPressed: () {
            onInteract();
            onOpenChanged(!open);
          },
        );
      },
    );
  }
}
