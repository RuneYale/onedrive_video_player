/// [INPUT]: depends on Player from media_kit, AppTheme, Smartisan tokens, formatDuration, and SBarGlyphButton
/// [OUTPUT]: provides PlayerTopBar, PlayerSpeedBadge, PlayerLockOverlay, MobilePlayerVolumeCard, MobilePlayerSeekBar, and MobilePlayerTimeLabel
/// [POS]: pages/player/ shared mobile top bar, speed pill, lock overlay, and seek/volume chrome widgets
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:material_ui/material_ui.dart';
import 'package:media_kit/media_kit.dart';

import '../../core/theme/app_theme.dart';
import '../../core/theme/smartisan_kit.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/smartisan_extras.dart';

/// Mobile player top bar: close button, title, and optional trailing actions
/// over a top gradient so it stays readable on bright video frames.
class PlayerTopBar extends StatelessWidget {
  const PlayerTopBar({
    super.key,
    required this.title,
    required this.onClose,
    this.actions = const [],
  });

  final String title;
  final VoidCallback onClose;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 6, 14, 14),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Colors.black.withValues(alpha: 0.65), Colors.transparent],
        ),
      ),
      child: SafeArea(
        bottom: false,
        child: Row(
          children: [
            SBarGlyphButton(
              icon: SGlyphs.close,
              semanticLabel: 'Close player',
              size: 20,
              color: Colors.white,
              onTap: onClose,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                title,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: Colors.white,
                  fontSize: 14,
                  fontWeight: FontWeight.w600,
                  shadows: [
                    Shadow(
                      blurRadius: 8,
                      color: Colors.black.withValues(alpha: 0.54),
                    ),
                  ],
                ),
              ),
            ),
            for (final action in actions) ...[
              const SizedBox(width: 4),
              action,
            ],
          ],
        ),
      ),
    );
  }
}

/// Small pill showing a non-1.0 playback speed.
class PlayerSpeedBadge extends StatelessWidget {
  const PlayerSpeedBadge({super.key, required this.speed});

  final double speed;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.6),
        borderRadius: BorderRadius.circular(SRadii.md),
        border: Border.all(
          color: Colors.white.withValues(alpha: 0.15),
          width: SHair.xs,
        ),
      ),
      child: Text(
        '${speed}x',
        style: const TextStyle(
          color: Colors.white,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

/// Transparent tap catcher shown while the controls are locked: tapping
/// reveals the unlock button for a few seconds.
class PlayerLockOverlay extends StatefulWidget {
  const PlayerLockOverlay({super.key, required this.onUnlock});

  final VoidCallback onUnlock;

  @override
  State<PlayerLockOverlay> createState() => _PlayerLockOverlayState();
}

class _PlayerLockOverlayState extends State<PlayerLockOverlay> {
  bool _showUnlock = true;
  Timer? _hideTimer;

  @override
  void initState() {
    super.initState();
    _startHideTimer();
  }

  void _startHideTimer() {
    _hideTimer?.cancel();
    _hideTimer = Timer(const Duration(seconds: 3), () {
      if (mounted) setState(() => _showUnlock = false);
    });
  }

  void _onTap() {
    setState(() => _showUnlock = true);
    _startHideTimer();
  }

  @override
  void dispose() {
    _hideTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: _onTap,
      child: ColoredBox(
        color: Colors.transparent,
        child: Center(
          child: AnimatedOpacity(
            opacity: _showUnlock ? 1 : 0,
            duration: const Duration(milliseconds: 300),
            // 按钮渐隐后屏蔽点击事件，避免用户在透明状态下误触解锁。
            child: IgnorePointer(
              ignoring: !_showUnlock,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Icon(
                    SGlyphs.lock,
                    size: 44,
                    color: Colors.white.withValues(alpha: 0.5),
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: 180,
                    child: SButton(
                      'Unlock',
                      kind: SButtonKind.sheet,
                      onPressed: widget.onUnlock,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Smartisan 白色浮层音量调节卡片（移动端底部控制栏展开）。
class MobilePlayerVolumeCard extends StatefulWidget {
  const MobilePlayerVolumeCard({super.key, required this.player});

  final Player player;

  @override
  State<MobilePlayerVolumeCard> createState() => _MobilePlayerVolumeCardState();
}

class _MobilePlayerVolumeCardState extends State<MobilePlayerVolumeCard> {
  double _lastNonZero = 100;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return StreamBuilder<double>(
      stream: widget.player.stream.volume,
      initialData: widget.player.state.volume,
      builder: (context, snapshot) {
        final volume = (snapshot.data ?? 100.0).clamp(0.0, 100.0);
        final muted = volume <= 0;
        if (!muted) _lastNonZero = volume;

        void setVolume(double v) =>
            unawaited(widget.player.setVolume(v.clamp(0.0, 100.0)));

        return Listener(
          onPointerSignal: (event) {
            if (event is PointerScrollEvent) {
              setVolume(volume - event.scrollDelta.dy / 12);
            }
          },
          child: Container(
            width: 236,
            padding: const EdgeInsets.fromLTRB(8, 6, 12, 6),
            decoration: BoxDecoration(
              color: p.card,
              borderRadius: BorderRadius.circular(SRadii.md),
              border: Border.all(color: p.border, width: SHair.xs),
              boxShadow: p.cardSmallShadow,
            ),
            child: Row(
              children: [
                SBarGlyphButton(
                  icon: muted ? SGlyphs.mute : SGlyphs.volume,
                  size: 18,
                  onTap: () => setVolume(muted ? _lastNonZero : 0),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: SSlider(
                    value: volume / 100,
                    onChanged: (v) => setVolume(v * 100),
                  ),
                ),
                const SizedBox(width: 10),
                SizedBox(
                  width: 34,
                  child: Text(
                    '${volume.round()}%',
                    textAlign: TextAlign.right,
                    style: TextStyle(
                      fontSize: 12,
                      color: p.subtitle,
                      fontFeatures: AppTheme.tabularFigures,
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }
}

/// 移动端视频进度条：支持已缓冲进度条、点击跳转与顺滑拖拽。
class MobilePlayerSeekBar extends StatefulWidget {
  const MobilePlayerSeekBar({
    super.key,
    required this.player,
    required this.onInteract,
  });

  final Player player;
  final VoidCallback onInteract;

  @override
  State<MobilePlayerSeekBar> createState() => _MobilePlayerSeekBarState();
}

class _MobilePlayerSeekBarState extends State<MobilePlayerSeekBar> {
  static const double _height = 26;

  double? _dragFraction;

  void _updateFrom(double dx, double width, Duration duration) {
    if (width <= 0 || duration <= Duration.zero) return;
    final f = (dx / width).clamp(0.0, 1.0);
    setState(() => _dragFraction = f);
  }

  void _commit(Duration duration) {
    final f = _dragFraction;
    if (f != null && duration > Duration.zero) {
      unawaited(
        widget.player.seek(
          Duration(milliseconds: (duration.inMilliseconds * f).round()),
        ),
      );
    }
    setState(() => _dragFraction = null);
    widget.onInteract();
  }

  @override
  Widget build(BuildContext context) {
    final player = widget.player;
    return StreamBuilder<Duration>(
      stream: player.stream.duration,
      initialData: player.state.duration,
      builder: (context, durationSnap) {
        final duration = durationSnap.data ?? Duration.zero;
        return StreamBuilder<Duration>(
          stream: player.stream.buffer,
          initialData: player.state.buffer,
          builder: (context, bufferSnap) {
            final buffer = bufferSnap.data ?? Duration.zero;
            final buffered = duration > Duration.zero
                ? (buffer.inMilliseconds / duration.inMilliseconds).clamp(
                    0.0,
                    1.0,
                  )
                : 0.0;
            return StreamBuilder<Duration>(
              stream: player.stream.position,
              initialData: player.state.position,
              builder: (context, positionSnap) {
                final position = positionSnap.data ?? Duration.zero;
                final played = duration > Duration.zero
                    ? (position.inMilliseconds / duration.inMilliseconds).clamp(
                        0.0,
                        1.0,
                      )
                    : 0.0;
                final fraction = _dragFraction ?? played;
                return LayoutBuilder(
                  builder: (context, constraints) {
                    final width = constraints.maxWidth;
                    return GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTapDown: (d) {
                        widget.onInteract();
                        _updateFrom(d.localPosition.dx, width, duration);
                        _commit(duration);
                      },
                      onHorizontalDragStart: (d) {
                        widget.onInteract();
                        _updateFrom(d.localPosition.dx, width, duration);
                      },
                      onHorizontalDragUpdate: (d) =>
                          _updateFrom(d.localPosition.dx, width, duration),
                      onHorizontalDragEnd: (_) => _commit(duration),
                      child: SizedBox(
                        height: _height,
                        child: CustomPaint(
                          painter: _MobileSeekPainter(
                            fraction: fraction,
                            bufferedFraction: buffered,
                            active: context.sp.accent,
                          ),
                        ),
                      ),
                    );
                  },
                );
              },
            );
          },
        );
      },
    );
  }
}

class _MobileSeekPainter extends CustomPainter {
  _MobileSeekPainter({
    required this.fraction,
    required this.bufferedFraction,
    required this.active,
  });

  final double fraction;
  final double bufferedFraction;
  final Color active;

  static const double _trackHeight = 4;
  static const double _thumb = 16;

  @override
  void paint(Canvas canvas, Size size) {
    final centerY = size.height / 2;
    final track = Rect.fromLTWH(
      0,
      centerY - _trackHeight / 2,
      size.width,
      _trackHeight,
    );
    const radius = Radius.circular(_trackHeight / 2);

    canvas.drawRRect(
      RRect.fromRectAndRadius(track, radius),
      Paint()..color = Colors.white.withValues(alpha: .24),
    );

    final buffered = track.width * bufferedFraction;
    if (buffered > 0) {
      final bufRect = Rect.fromLTWH(
        track.left,
        track.top,
        buffered,
        track.height,
      );
      canvas.drawRRect(
        RRect.fromRectAndRadius(bufRect, radius),
        Paint()..color = Colors.white.withValues(alpha: .42),
      );
    }

    final filled = track.width * fraction;
    if (filled > 0) {
      final fill = Rect.fromLTWH(track.left, track.top, filled, track.height);
      canvas.drawRRect(
        RRect.fromRectAndRadius(fill, radius),
        Paint()..color = active,
      );
    }

    final thumbCenter = Offset(
      (size.width - _thumb) * fraction + _thumb / 2,
      centerY,
    );
    canvas.drawCircle(
      thumbCenter,
      _thumb / 2,
      Paint()
        ..color = Colors.white
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 0.6),
    );
  }

  @override
  bool shouldRepaint(_MobileSeekPainter old) =>
      old.fraction != fraction ||
      old.bufferedFraction != bufferedFraction ||
      old.active != active;
}

/// 移动端底部控制栏时间标签（等宽数字并随剩余空间自动省略）。
class MobilePlayerTimeLabel extends StatelessWidget {
  const MobilePlayerTimeLabel({super.key, required this.player});

  final Player player;

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<Duration>(
      stream: player.stream.position,
      initialData: player.state.position,
      builder: (context, positionSnap) {
        final position = positionSnap.data ?? Duration.zero;
        return StreamBuilder<Duration>(
          stream: player.stream.duration,
          initialData: player.state.duration,
          builder: (context, durationSnap) {
            final duration = durationSnap.data ?? Duration.zero;
            return Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6),
              child: Text(
                '${formatDuration(position)} / ${formatDuration(duration)}',
                maxLines: 1,
                softWrap: false,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  color: Colors.white.withValues(alpha: .9),
                  fontSize: 11,
                  fontFeatures: AppTheme.tabularFigures,
                ),
              ),
            );
          },
        );
      },
    );
  }
}
