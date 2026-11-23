/// [INPUT]: depends on DesktopWindowService, AppTheme, and Smartisan palette/glyph tokens
/// [OUTPUT]: provides kDesktopTitleBarHeight, DesktopWindowFrame, and DesktopTitleBar Windows 11 custom chrome
/// [POS]: core/widgets/ global top-level window frame mounted inside OneDriveVideoApp.builder
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../services/desktop_window_service.dart';
import '../theme/app_theme.dart';
import '../theme/smartisan_kit.dart';

// ============================================================================
// Windows 11 自定义无边框窗口外壳与标题栏
// ============================================================================

/// 桌面端自定义标题栏固定逻辑高度。
const double kDesktopTitleBarHeight = 36.0;

/// 全局桌面窗口外壳：在支持平台为应用挂载自定义标题栏，进入原生全屏时自动隐藏。
class DesktopWindowFrame extends StatelessWidget {
  const DesktopWindowFrame({
    super.key,
    required this.child,
    this.service,
  });

  final Widget child;
  final DesktopWindowService? service;

  @override
  Widget build(BuildContext context) {
    final svc = service ?? DesktopWindowService.instance;
    if (!svc.isSupported) return child;

    return ListenableBuilder(
      listenable: svc,
      builder: (context, _) {
        if (svc.state.isFullscreen) return child;
        return Column(
          children: [
            DesktopTitleBar(service: svc),
            Expanded(
              child: Semantics(
                container: true,
                explicitChildNodes: true,
                child: child,
              ),
            ),
          ],
        );
      },
    );
  }
}

/// 36dp Windows 11 风格自定义标题栏：支持拖拽、双击最大化/还原、右键系统菜单与三联窗口按钮。
class DesktopTitleBar extends StatelessWidget {
  const DesktopTitleBar({super.key, required this.service});

  final DesktopWindowService service;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final state = service.state;
    final dark = state.darkChrome;
    final bg = dark ? AppTheme.playerSurface : p.card;
    final borderColor = dark
        ? Colors.white.withValues(alpha: 0.12)
        : p.border;
    final fgAlpha = state.isFocused ? 1.0 : 0.55;
    final titleColor = (dark ? Colors.white : p.title).withValues(
      alpha: dark ? (0.90 * fgAlpha) : fgAlpha,
    );
    final buttonFg = (dark ? Colors.white : p.titleOther).withValues(
      alpha: fgAlpha,
    );
    final hoverBg = dark
        ? Colors.white.withValues(alpha: 0.10)
        : p.cardPressed;
    final pressedBg = dark ? Colors.white.withValues(alpha: 0.16) : p.divider;
    final titleText = state.titleOverride?.trim().isNotEmpty == true
        ? state.titleOverride!
        : 'OneDrive Video';

    return Material(
      color: bg,
      child: Container(
        height: kDesktopTitleBarHeight,
        decoration: BoxDecoration(
          border: Border(
            bottom: BorderSide(color: borderColor, width: SHair.md),
          ),
        ),
        child: Row(
          children: [
            Expanded(
              child: GestureDetector(
                behavior: HitTestBehavior.translucent,
                onPanStart: (_) => unawaited(service.startDragging()),
                onDoubleTap: () => unawaited(service.toggleMaximize()),
                onSecondaryTapUp: (_) => unawaited(service.showSystemMenu()),
                child: Padding(
                  padding: const EdgeInsets.only(left: 12, right: 8),
                  child: Row(
                    children: [
                      Opacity(
                        opacity: state.isFocused ? 1.0 : 0.72,
                        child: Container(
                          width: 18,
                          height: 18,
                          alignment: Alignment.center,
                          decoration: BoxDecoration(
                            gradient: p.primary,
                            borderRadius: BorderRadius.circular(4),
                            border: Border.all(
                              color: p.accentBorder,
                              width: SHair.xs,
                            ),
                          ),
                          child: const Padding(
                            padding: EdgeInsets.only(left: 1),
                            child: Icon(
                              SGlyphs.play,
                              size: 9,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          titleText,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w500,
                            color: titleColor,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
            _CaptionButton(
              kind: _CaptionKind.minimize,
              tooltip: 'Minimize',
              foreground: buttonFg,
              hoverBg: hoverBg,
              pressedBg: pressedBg,
              onTap: () => unawaited(service.minimize()),
            ),
            _CaptionButton(
              kind: state.isMaximized
                  ? _CaptionKind.restore
                  : _CaptionKind.maximize,
              tooltip: state.isMaximized ? 'Restore' : 'Maximize',
              foreground: buttonFg,
              hoverBg: hoverBg,
              pressedBg: pressedBg,
              onTap: () => unawaited(service.toggleMaximize()),
            ),
            _CaptionButton(
              kind: _CaptionKind.close,
              tooltip: 'Close',
              foreground: buttonFg,
              hoverBg: const Color(0xFFC42B1C),
              pressedBg: const Color(0xFFB22417),
              hoverForeground: Colors.white,
              onTap: () => unawaited(service.close()),
            ),
          ],
        ),
      ),
    );
  }
}

// ============================================================================
// Windows 11 原生几何窗口控制按钮（46 × 36 dp）
// ============================================================================

enum _CaptionKind { minimize, maximize, restore, close }

class _CaptionButton extends StatefulWidget {
  const _CaptionButton({
    required this.kind,
    required this.tooltip,
    required this.foreground,
    required this.hoverBg,
    required this.pressedBg,
    required this.onTap,
    this.hoverForeground,
  });

  final _CaptionKind kind;
  final String tooltip;
  final Color foreground;
  final Color hoverBg;
  final Color pressedBg;
  final Color? hoverForeground;
  final VoidCallback onTap;

  @override
  State<_CaptionButton> createState() => _CaptionButtonState();
}

class _CaptionButtonState extends State<_CaptionButton> {
  bool _hovered = false;
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final bg = _pressed
        ? widget.pressedBg
        : _hovered
        ? widget.hoverBg
        : Colors.transparent;
    final fg = (_hovered || _pressed) && widget.hoverForeground != null
        ? widget.hoverForeground!
        : widget.foreground;

    Widget child = MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() {
        _hovered = false;
        _pressed = false;
      }),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (_) => setState(() => _pressed = true),
        onTapUp: (_) => setState(() => _pressed = false),
        onTapCancel: () => setState(() => _pressed = false),
        onTap: widget.onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 90),
          width: 46,
          height: kDesktopTitleBarHeight,
          color: bg,
          child: CustomPaint(
            painter: _CaptionGlyphPainter(kind: widget.kind, color: fg),
          ),
        ),
      ),
    );

    child = Semantics(
      container: true,
      button: true,
      label: widget.tooltip,
      child: child,
    );
    if (Overlay.maybeOf(context) != null) {
      child = Tooltip(
        message: widget.tooltip,
        waitDuration: const Duration(milliseconds: 550),
        child: child,
      );
    }
    return child;
  }
}

class _CaptionGlyphPainter extends CustomPainter {
  const _CaptionGlyphPainter({required this.kind, required this.color});

  final _CaptionKind kind;
  final Color color;

  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = color
      ..strokeWidth = 1.0
      ..style = PaintingStyle.stroke
      ..strokeCap = StrokeCap.square;

    final cx = size.width / 2;
    final cy = size.height / 2;

    switch (kind) {
      case _CaptionKind.minimize:
        canvas.drawLine(Offset(cx - 5, cy), Offset(cx + 5, cy), paint);
      case _CaptionKind.maximize:
        canvas.drawRect(
          Rect.fromCenter(center: Offset(cx, cy), width: 10, height: 10),
          paint,
        );
      case _CaptionKind.restore:
        final front = Rect.fromLTWH(cx - 5, cy - 3, 8, 8);
        canvas.drawRect(front, paint);
        final backPath = Path()
          ..moveTo(cx - 3, cy - 3)
          ..lineTo(cx - 3, cy - 5)
          ..lineTo(cx + 5, cy - 5)
          ..lineTo(cx + 5, cy + 3)
          ..lineTo(cx + 3, cy + 3);
        canvas.drawPath(backPath, paint);
      case _CaptionKind.close:
        paint.strokeWidth = 1.15;
        canvas.drawLine(
          Offset(cx - 4.5, cy - 4.5),
          Offset(cx + 4.5, cy + 4.5),
          paint,
        );
        canvas.drawLine(
          Offset(cx + 4.5, cy - 4.5),
          Offset(cx - 4.5, cy + 4.5),
          paint,
        );
    }
  }

  @override
  bool shouldRepaint(_CaptionGlyphPainter oldDelegate) =>
      oldDelegate.kind != kind || oldDelegate.color != color;
}
