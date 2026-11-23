/// [INPUT]: depends on Player from media_kit, AppTheme, SGlyphs, SRadii, SHair, and formatDuration
/// [OUTPUT]: provides DesktopCenterHudPill, DesktopPlayerBarIconButton, DesktopSpeedTextButton, DesktopInlineVolumeControl, DesktopSeekBar, and DesktopPlayerTimeLabel
/// [POS]: widgets/ reusable desktop video HUD widgets composed by desktop_player_controls.dart
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:material_ui/material_ui.dart';
import 'package:media_kit/media_kit.dart';

import '../core/theme/app_theme.dart';
import '../core/theme/smartisan_kit.dart';
import '../core/utils/format.dart';

// ============================================================================
// 中央操作瞬态 HUD 胶囊
// ============================================================================

class DesktopCenterHudPill extends StatelessWidget {
  const DesktopCenterHudPill({super.key, required this.icon, this.label});

  final IconData icon;
  final String? label;

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: Container(
        padding: EdgeInsets.symmetric(
          horizontal: label == null ? 18 : 16,
          vertical: 14,
        ),
        decoration: BoxDecoration(
          color: Colors.black.withValues(alpha: 0.68),
          borderRadius: BorderRadius.circular(SRadii.dialog),
          border: Border.all(
            color: Colors.white.withValues(alpha: 0.14),
            width: SHair.xs,
          ),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 26, color: Colors.white),
            if (label != null) ...[
              const SizedBox(width: 10),
              Text(
                label!,
                style: const TextStyle(
                  fontSize: 15,
                  fontWeight: FontWeight.w600,
                  color: Colors.white,
                  fontFeatures: AppTheme.tabularFigures,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

// ============================================================================
// 控制栏图标按钮与倍速按钮
// ============================================================================

class DesktopPlayerBarIconButton extends StatefulWidget {
  const DesktopPlayerBarIconButton({
    super.key,
    required this.icon,
    required this.tooltip,
    required this.onTap,
    this.size = 18,
    this.active = false,
    this.showDot = false,
  });

  final IconData icon;
  final String tooltip;
  final VoidCallback? onTap;
  final double size;
  final bool active;
  final bool showDot;

  @override
  State<DesktopPlayerBarIconButton> createState() =>
      _DesktopPlayerBarIconButtonState();
}

class _DesktopPlayerBarIconButtonState
    extends State<DesktopPlayerBarIconButton> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final enabled = widget.onTap != null;
    final color = !enabled
        ? Colors.white.withValues(alpha: 0.32)
        : widget.active
        ? p.accent
        : Colors.white;

    return Tooltip(
      message: widget.tooltip,
      waitDuration: const Duration(milliseconds: 450),
      child: MouseRegion(
        cursor: enabled ? SystemMouseCursors.click : SystemMouseCursors.basic,
        onEnter: (_) => setState(() => _hovered = true),
        onExit: (_) => setState(() => _hovered = false),
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: widget.onTap,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 100),
            width: 34,
            height: 34,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: !enabled
                  ? Colors.transparent
                  : widget.active
                  ? Colors.white.withValues(alpha: 0.16)
                  : _hovered
                  ? Colors.white.withValues(alpha: 0.12)
                  : Colors.transparent,
              borderRadius: BorderRadius.circular(SRadii.md),
            ),
            child: Stack(
              clipBehavior: Clip.none,
              children: [
                Icon(widget.icon, size: widget.size, color: color),
                if (widget.showDot)
                  Positioned(
                    right: -2,
                    top: -2,
                    child: Container(
                      width: 6,
                      height: 6,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: p.accent,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class DesktopSpeedTextButton extends StatefulWidget {
  const DesktopSpeedTextButton({
    super.key,
    required this.speed,
    required this.active,
    required this.accent,
    required this.onTap,
  });

  final double speed;
  final bool active;
  final Color accent;
  final VoidCallback onTap;

  @override
  State<DesktopSpeedTextButton> createState() => _DesktopSpeedTextButtonState();
}

class _DesktopSpeedTextButtonState extends State<DesktopSpeedTextButton> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final changed = (widget.speed - 1.0).abs() >= 0.001;
    final fg = (widget.active || changed) ? widget.accent : Colors.white;

    return Tooltip(
      message: 'Playback speed ([ / ])',
      waitDuration: const Duration(milliseconds: 450),
      child: MouseRegion(
        cursor: SystemMouseCursors.click,
        onEnter: (_) => setState(() => _hovered = true),
        onExit: (_) => setState(() => _hovered = false),
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: widget.onTap,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 100),
            height: 28,
            padding: const EdgeInsets.symmetric(horizontal: 9),
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: widget.active || _hovered
                  ? Colors.white.withValues(alpha: 0.14)
                  : Colors.white.withValues(alpha: 0.08),
              borderRadius: BorderRadius.circular(SRadii.md),
            ),
            child: Text(
              '${widget.speed}x',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: fg,
                fontFeatures: AppTheme.tabularFigures,
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ============================================================================
// 内联静音与音量条
// ============================================================================

class DesktopInlineVolumeControl extends StatelessWidget {
  const DesktopInlineVolumeControl({
    super.key,
    required this.player,
    required this.onInteract,
    required this.onToggleMute,
  });

  final Player player;
  final VoidCallback onInteract;
  final VoidCallback onToggleMute;

  @override
  Widget build(BuildContext context) {
    final accent = context.sp.accent;
    return StreamBuilder<double>(
      stream: player.stream.volume,
      initialData: player.state.volume,
      builder: (context, snapshot) {
        final volume = (snapshot.data ?? 100.0).clamp(0.0, 100.0);
        return Listener(
          onPointerSignal: (event) {
            if (event is PointerScrollEvent) {
              onInteract();
              final next = (volume - event.scrollDelta.dy / 120 * 5).clamp(
                0.0,
                100.0,
              );
              unawaited(player.setVolume(next));
            }
          },
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              DesktopPlayerBarIconButton(
                icon: volume <= 0 ? SGlyphs.mute : SGlyphs.volume,
                tooltip: volume <= 0 ? 'Unmute (M)' : 'Mute (M)',
                onTap: () {
                  onInteract();
                  onToggleMute();
                },
              ),
              const SizedBox(width: 2),
              Tooltip(
                message: 'Volume ${volume.round()}%',
                waitDuration: const Duration(milliseconds: 350),
                child: SizedBox(
                  width: 84,
                  height: 28,
                  child: LayoutBuilder(
                    builder: (context, constraints) {
                      final w = constraints.maxWidth;
                      void update(double dx) {
                        if (w <= 0) return;
                        onInteract();
                        final next = (dx / w).clamp(0.0, 1.0) * 100.0;
                        unawaited(player.setVolume(next));
                      }

                      return MouseRegion(
                        cursor: SystemMouseCursors.click,
                        child: GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onTapDown: (d) => update(d.localPosition.dx),
                          onHorizontalDragUpdate: (d) =>
                              update(d.localPosition.dx),
                          child: CustomPaint(
                            painter: _MiniVolumePainter(
                              fraction: volume / 100.0,
                              active: accent,
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _MiniVolumePainter extends CustomPainter {
  const _MiniVolumePainter({required this.fraction, required this.active});

  final double fraction;
  final Color active;

  @override
  void paint(Canvas canvas, Size size) {
    final cy = size.height / 2;
    const trackH = 4.0;
    const thumbR = 6.0;
    final track = RRect.fromRectAndRadius(
      Rect.fromLTWH(0, cy - trackH / 2, size.width, trackH),
      const Radius.circular(2),
    );
    canvas.drawRRect(
      track,
      Paint()..color = Colors.white.withValues(alpha: 0.28),
    );
    final fillW = (size.width * fraction).clamp(0.0, size.width);
    if (fillW > 0) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(0, cy - trackH / 2, fillW, trackH),
          const Radius.circular(2),
        ),
        Paint()..color = active,
      );
    }
    final cx = (size.width - thumbR * 2) * fraction + thumbR;
    canvas.drawCircle(Offset(cx, cy), thumbR, Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(_MiniVolumePainter old) =>
      old.fraction != fraction || old.active != active;
}

// ============================================================================
// 带缓冲轨与悬停时间气泡的精密进度条
// ============================================================================

class DesktopSeekBar extends StatefulWidget {
  const DesktopSeekBar({
    super.key,
    required this.player,
    required this.onInteract,
  });

  final Player player;
  final VoidCallback onInteract;

  @override
  State<DesktopSeekBar> createState() => _DesktopSeekBarState();
}

class _DesktopSeekBarState extends State<DesktopSeekBar> {
  double? _dragFraction;
  double? _hoverFraction;
  double _hoverDx = 0;
  bool _hovered = false;

  void _updateDrag(double dx, double width, Duration duration) {
    if (width <= 0 || duration <= Duration.zero) return;
    setState(() => _dragFraction = (dx / width).clamp(0.0, 1.0));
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
    final accent = context.sp.accent;

    return StreamBuilder<Duration>(
      stream: player.stream.duration,
      initialData: player.state.duration,
      builder: (context, durationSnap) {
        final duration = durationSnap.data ?? Duration.zero;
        return StreamBuilder<Duration>(
          stream: player.stream.position,
          initialData: player.state.position,
          builder: (context, positionSnap) {
            final position = positionSnap.data ?? Duration.zero;
            return StreamBuilder<Duration>(
              stream: player.stream.buffer,
              initialData: player.state.buffer,
              builder: (context, bufferSnap) {
                final buffer = bufferSnap.data ?? Duration.zero;
                final played = duration > Duration.zero
                    ? (position.inMilliseconds / duration.inMilliseconds).clamp(
                        0.0,
                        1.0,
                      )
                    : 0.0;
                final buffered = duration > Duration.zero
                    ? (buffer.inMilliseconds / duration.inMilliseconds).clamp(
                        0.0,
                        1.0,
                      )
                    : 0.0;
                final fraction = _dragFraction ?? played;

                return LayoutBuilder(
                  builder: (context, constraints) {
                    final width = constraints.maxWidth;
                    final previewFraction = _dragFraction ?? _hoverFraction;
                    final previewDuration =
                        previewFraction != null && duration > Duration.zero
                        ? Duration(
                            milliseconds:
                                (duration.inMilliseconds * previewFraction)
                                    .round(),
                          )
                        : null;

                    return Stack(
                      clipBehavior: Clip.none,
                      children: [
                        if (previewDuration != null &&
                            (_hovered || _dragFraction != null))
                          Positioned(
                            left: (_hoverDx - 28).clamp(
                              0.0,
                              (width - 56).clamp(0.0, double.infinity),
                            ),
                            bottom: 24,
                            child: IgnorePointer(
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: const Color(0xEB18181C),
                                  borderRadius: BorderRadius.circular(
                                    SRadii.small,
                                  ),
                                  border: Border.all(
                                    color: Colors.white.withValues(alpha: 0.16),
                                    width: SHair.xs,
                                  ),
                                ),
                                child: Text(
                                  formatDuration(previewDuration),
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    color: Colors.white,
                                    fontFeatures: AppTheme.tabularFigures,
                                  ),
                                ),
                              ),
                            ),
                          ),
                        MouseRegion(
                          cursor: SystemMouseCursors.click,
                          onEnter: (_) => setState(() => _hovered = true),
                          onHover: (e) {
                            if (width <= 0) return;
                            setState(() {
                              _hovered = true;
                              _hoverDx = e.localPosition.dx;
                              _hoverFraction =
                                  (e.localPosition.dx / width).clamp(0.0, 1.0);
                            });
                          },
                          onExit: (_) => setState(() {
                            _hovered = false;
                            _hoverFraction = null;
                          }),
                          child: GestureDetector(
                            behavior: HitTestBehavior.opaque,
                            onTapDown: (d) {
                              widget.onInteract();
                              _updateDrag(d.localPosition.dx, width, duration);
                              _commit(duration);
                            },
                            onHorizontalDragStart: (d) {
                              widget.onInteract();
                              _updateDrag(d.localPosition.dx, width, duration);
                            },
                            onHorizontalDragUpdate: (d) {
                              _hoverDx = d.localPosition.dx;
                              _updateDrag(d.localPosition.dx, width, duration);
                            },
                            onHorizontalDragEnd: (_) => _commit(duration),
                            child: SizedBox(
                              height: 22,
                              width: double.infinity,
                              child: CustomPaint(
                                painter: _DesktopSeekPainter(
                                  fraction: fraction,
                                  buffered: buffered,
                                  active: accent,
                                  expanded: _hovered || _dragFraction != null,
                                ),
                              ),
                            ),
                          ),
                        ),
                      ],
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

class _DesktopSeekPainter extends CustomPainter {
  const _DesktopSeekPainter({
    required this.fraction,
    required this.buffered,
    required this.active,
    required this.expanded,
  });

  final double fraction;
  final double buffered;
  final Color active;
  final bool expanded;

  @override
  void paint(Canvas canvas, Size size) {
    final cy = size.height / 2;
    final trackH = expanded ? 6.0 : 4.0;
    final radius = Radius.circular(trackH / 2);
    final track = Rect.fromLTWH(0, cy - trackH / 2, size.width, trackH);

    canvas.drawRRect(
      RRect.fromRectAndRadius(track, radius),
      Paint()..color = Colors.white.withValues(alpha: 0.24),
    );

    final bufW = size.width * buffered;
    if (bufW > 0) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(0, track.top, bufW, trackH),
          radius,
        ),
        Paint()..color = Colors.white.withValues(alpha: 0.36),
      );
    }

    final fillW = size.width * fraction;
    if (fillW > 0) {
      canvas.drawRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTWH(0, track.top, fillW, trackH),
          radius,
        ),
        Paint()..color = active,
      );
    }

    final thumbR = expanded ? 7.5 : 5.5;
    final cx = (size.width - thumbR * 2) * fraction + thumbR;
    canvas.drawCircle(Offset(cx, cy), thumbR, Paint()..color = Colors.white);
  }

  @override
  bool shouldRepaint(_DesktopSeekPainter old) =>
      old.fraction != fraction ||
      old.buffered != buffered ||
      old.active != active ||
      old.expanded != expanded;
}

class DesktopPlayerTimeLabel extends StatelessWidget {
  const DesktopPlayerTimeLabel({super.key, required this.player});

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
            return Text(
              '${formatDuration(position)} / ${formatDuration(duration)}',
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.92),
                fontSize: 12,
                fontFeatures: AppTheme.tabularFigures,
              ),
            );
          },
        );
      },
    );
  }
}
