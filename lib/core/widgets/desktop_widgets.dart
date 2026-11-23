/// [INPUT]: depends on SPalette and tokens from ../theme/smartisan_kit.dart and desktop_overlays.dart
/// [OUTPUT]: provides DesktopIconButton, DesktopToolbarButton, DesktopHoverCard, DesktopHoverRow, DesktopSearchField, and re-exports desktop_overlays.dart
/// [POS]: core/widgets reusable desktop-ergonomic mouse/hover/keyboard UI primitives
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../theme/smartisan_kit.dart';

export 'desktop_overlays.dart';

// ============================================================================
// 桌面端图标按钮与工具栏按钮
// ============================================================================

/// 支持悬停高亮、点击反馈与 Tooltip 的桌面紧凑图标按钮。
class DesktopIconButton extends StatefulWidget {
  const DesktopIconButton({
    super.key,
    required this.icon,
    required this.onTap,
    this.tooltip,
    this.semanticLabel,
    this.size = 18,
    this.boxSize = 34,
    this.active = false,
    this.color,
    this.destructive = false,
  });

  final IconData icon;
  final VoidCallback? onTap;
  final String? tooltip;
  final String? semanticLabel;
  final double size;
  final double boxSize;
  final bool active;
  final Color? color;
  final bool destructive;

  @override
  State<DesktopIconButton> createState() => _DesktopIconButtonState();
}

class _DesktopIconButtonState extends State<DesktopIconButton> {
  bool _hovered = false;
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final enabled = widget.onTap != null;

    Color bg = Colors.transparent;
    if (enabled) {
      if (widget.active) {
        bg = p.blue100;
      } else if (_pressed) {
        bg = p.divider;
      } else if (_hovered) {
        bg = p.cardPressed;
      }
    }

    final fg =
        widget.color ??
        (widget.destructive && (_hovered || _pressed)
            ? p.red
            : widget.active
            ? p.accent
            : (enabled ? p.titleOther : p.iconDisabled));

    Widget child = MouseRegion(
      cursor: enabled ? SystemMouseCursors.click : SystemMouseCursors.basic,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() {
        _hovered = false;
        _pressed = false;
      }),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: enabled ? (_) => setState(() => _pressed = true) : null,
        onTapUp: enabled ? (_) => setState(() => _pressed = false) : null,
        onTapCancel: enabled ? () => setState(() => _pressed = false) : null,
        onTap: widget.onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 100),
          width: widget.boxSize,
          height: widget.boxSize,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: bg,
            borderRadius: BorderRadius.circular(SRadii.md),
            border: widget.active
                ? Border.all(
                    color: p.accent.withValues(alpha: 0.35),
                    width: SHair.xs,
                  )
                : null,
          ),
          child: Opacity(
            opacity: enabled ? 1.0 : 0.45,
            child: Icon(widget.icon, size: widget.size, color: fg),
          ),
        ),
      ),
    );

    final label = widget.semanticLabel ?? widget.tooltip;
    if (label != null) {
      child = Semantics(
        button: true,
        enabled: enabled,
        label: label,
        child: child,
      );
    }
    if (widget.tooltip != null && enabled) {
      child = Tooltip(
        message: widget.tooltip!,
        waitDuration: const Duration(milliseconds: 450),
        child: child,
      );
    }
    return child;
  }
}

/// 带图标与文字的桌面工具栏/操作按钮（高度 32）。
class DesktopToolbarButton extends StatefulWidget {
  const DesktopToolbarButton({
    super.key,
    this.icon,
    required this.label,
    required this.onTap,
    this.primary = false,
    this.destructive = false,
    this.active = false,
    this.tooltip,
    this.trailingIcon,
  });

  final IconData? icon;
  final String label;
  final VoidCallback? onTap;
  final bool primary;
  final bool destructive;
  final bool active;
  final String? tooltip;
  final IconData? trailingIcon;

  @override
  State<DesktopToolbarButton> createState() => _DesktopToolbarButtonState();
}

class _DesktopToolbarButtonState extends State<DesktopToolbarButton> {
  bool _hovered = false;
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final enabled = widget.onTap != null;

    Color bg;
    Color border;
    Color fg;

    if (widget.primary) {
      bg = !enabled
          ? p.accent.withValues(alpha: 0.45)
          : _pressed
          ? p.accentPressed
          : _hovered
          ? p.accent.withValues(alpha: 0.92)
          : p.accent;
      border = p.accentBorder;
      fg = Colors.white;
    } else if (widget.destructive) {
      bg = _pressed
          ? p.red.withValues(alpha: 0.14)
          : _hovered
          ? p.red.withValues(alpha: 0.08)
          : p.card;
      border = _hovered ? p.red.withValues(alpha: 0.5) : p.border;
      fg = p.red;
    } else if (widget.active) {
      bg = p.blue100;
      border = p.accent.withValues(alpha: 0.45);
      fg = p.accent;
    } else {
      bg = _pressed
          ? p.divider
          : _hovered
          ? p.cardPressed
          : p.card;
      border = p.border;
      fg = enabled ? p.title : p.disabled;
    }

    Widget button = MouseRegion(
      cursor: enabled ? SystemMouseCursors.click : SystemMouseCursors.basic,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() {
        _hovered = false;
        _pressed = false;
      }),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: enabled ? (_) => setState(() => _pressed = true) : null,
        onTapUp: enabled ? (_) => setState(() => _pressed = false) : null,
        onTapCancel: enabled ? () => setState(() => _pressed = false) : null,
        onTap: widget.onTap,
        child: Opacity(
          opacity: enabled ? 1.0 : 0.45,
          child: AnimatedContainer(
            duration: const Duration(milliseconds: 100),
            height: 32,
            padding: const EdgeInsets.symmetric(horizontal: 11),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(SRadii.md),
              border: Border.all(color: border, width: SHair.md),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (widget.icon != null) ...[
                  Icon(widget.icon, size: 15, color: fg),
                  const SizedBox(width: 6),
                ],
                Flexible(
                  child: Text(
                    widget.label,
                    maxLines: 1,
                    softWrap: false,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: widget.primary
                          ? FontWeight.w600
                          : FontWeight.w500,
                      color: fg,
                      height: 1.1,
                    ),
                  ),
                ),
                if (widget.trailingIcon != null) ...[
                  const SizedBox(width: 4),
                  Icon(widget.trailingIcon, size: 13, color: fg),
                ],
              ],
            ),
          ),
        ),
      ),
    );

    if (widget.tooltip != null && enabled) {
      button = Tooltip(
        message: widget.tooltip!,
        waitDuration: const Duration(milliseconds: 450),
        child: button,
      );
    }
    return button;
  }
}

// ============================================================================
// 桌面端悬停卡片与悬停列表行
// ============================================================================

/// 支持 hover 边框高亮、双击与右键菜单的桌面卡片容器。
class DesktopHoverCard extends StatefulWidget {
  const DesktopHoverCard({
    super.key,
    required this.builder,
    this.onTap,
    this.onDoubleTap,
    this.onSecondaryTapUp,
    this.borderRadius = const BorderRadius.all(Radius.circular(SRadii.button)),
    this.selected = false,
  });

  final Widget Function(BuildContext context, bool hovered) builder;
  final VoidCallback? onTap;
  final VoidCallback? onDoubleTap;
  final GestureTapUpCallback? onSecondaryTapUp;
  final BorderRadius borderRadius;
  final bool selected;

  @override
  State<DesktopHoverCard> createState() => _DesktopHoverCardState();
}

class _DesktopHoverCardState extends State<DesktopHoverCard> {
  bool _hovered = false;
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final interactive =
        widget.onTap != null ||
        widget.onDoubleTap != null ||
        widget.onSecondaryTapUp != null;

    final borderColor = widget.selected
        ? p.accent
        : _hovered
        ? p.accent.withValues(alpha: 0.55)
        : p.border;

    return MouseRegion(
      cursor: interactive ? SystemMouseCursors.click : SystemMouseCursors.basic,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() {
        _hovered = false;
        _pressed = false;
      }),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: interactive ? (_) => setState(() => _pressed = true) : null,
        onTapUp: interactive ? (_) => setState(() => _pressed = false) : null,
        onTapCancel: interactive
            ? () => setState(() => _pressed = false)
            : null,
        onTap: widget.onTap,
        onDoubleTap: widget.onDoubleTap,
        onSecondaryTapUp: widget.onSecondaryTapUp,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 120),
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            color: _pressed
                ? p.cardPressed
                : widget.selected
                ? Color.alphaBlend(p.blue100, p.card)
                : p.card,
            borderRadius: widget.borderRadius,
            border: Border.all(
              color: borderColor,
              width: widget.selected ? 1.2 : SHair.md,
            ),
            boxShadow: _hovered ? p.cardSmallShadow : p.cardShadow,
          ),
          child: widget.builder(context, _hovered),
        ),
      ),
    );
  }
}

/// 支持 hover 背景、右键菜单与行内快捷区的桌面列表行。
class DesktopHoverRow extends StatefulWidget {
  const DesktopHoverRow({
    super.key,
    required this.builder,
    this.onTap,
    this.onDoubleTap,
    this.onSecondaryTapUp,
    this.minHeight = 50,
    this.padding = const EdgeInsets.symmetric(horizontal: 14),
    this.selected = false,
    this.borderRadius,
  });

  final Widget Function(BuildContext context, bool hovered) builder;
  final VoidCallback? onTap;
  final VoidCallback? onDoubleTap;
  final GestureTapUpCallback? onSecondaryTapUp;
  final double minHeight;
  final EdgeInsetsGeometry padding;
  final bool selected;
  final BorderRadius? borderRadius;

  @override
  State<DesktopHoverRow> createState() => _DesktopHoverRowState();
}

class _DesktopHoverRowState extends State<DesktopHoverRow> {
  bool _hovered = false;
  bool _pressed = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final interactive =
        widget.onTap != null ||
        widget.onDoubleTap != null ||
        widget.onSecondaryTapUp != null;

    final bg = widget.selected
        ? p.blue100
        : _pressed
        ? p.divider
        : _hovered
        ? p.cardPressed
        : Colors.transparent;

    return MouseRegion(
      cursor: interactive ? SystemMouseCursors.click : SystemMouseCursors.basic,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() {
        _hovered = false;
        _pressed = false;
      }),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: interactive ? (_) => setState(() => _pressed = true) : null,
        onTapUp: interactive ? (_) => setState(() => _pressed = false) : null,
        onTapCancel: interactive
            ? () => setState(() => _pressed = false)
            : null,
        onTap: widget.onTap,
        onDoubleTap: widget.onDoubleTap,
        onSecondaryTapUp: widget.onSecondaryTapUp,
        child: Container(
          constraints: BoxConstraints(minHeight: widget.minHeight),
          padding: widget.padding,
          decoration: BoxDecoration(
            color: bg,
            borderRadius: widget.borderRadius,
          ),
          child: widget.builder(context, _hovered),
        ),
      ),
    );
  }
}

// ============================================================================
// 桌面端内联搜索框
// ============================================================================

/// 工具栏内联搜索输入，支持即时过滤、清除按钮及 Esc 键清空失焦。
class DesktopSearchField extends StatefulWidget {
  const DesktopSearchField({
    super.key,
    this.controller,
    this.focusNode,
    this.hint = 'Search...',
    this.onChanged,
    this.onClear,
    this.width = 240,
    this.height = 32,
  });

  final TextEditingController? controller;
  final FocusNode? focusNode;
  final String hint;
  final ValueChanged<String>? onChanged;
  final VoidCallback? onClear;
  final double width;
  final double height;

  @override
  State<DesktopSearchField> createState() => _DesktopSearchFieldState();
}

class _DesktopSearchFieldState extends State<DesktopSearchField> {
  late final TextEditingController _controller;
  late final bool _ownsController;
  late final FocusNode _focusNode;
  late final bool _ownsFocusNode;
  bool _focused = false;
  bool _hasText = false;

  @override
  void initState() {
    super.initState();
    _ownsController = widget.controller == null;
    _controller = widget.controller ?? TextEditingController();
    _ownsFocusNode = widget.focusNode == null;
    _focusNode = widget.focusNode ?? FocusNode();

    _hasText = _controller.text.isNotEmpty;
    _controller.addListener(_onTextChange);
    _focusNode.addListener(_onFocusChange);
  }

  void _onTextChange() {
    final nonEmpty = _controller.text.isNotEmpty;
    if (nonEmpty != _hasText && mounted) {
      setState(() => _hasText = nonEmpty);
    }
  }

  void _onFocusChange() {
    if (_focused != _focusNode.hasFocus && mounted) {
      setState(() => _focused = _focusNode.hasFocus);
    }
  }

  void _clearAndNotify() {
    _controller.clear();
    widget.onChanged?.call('');
    widget.onClear?.call();
  }

  @override
  void dispose() {
    _controller.removeListener(_onTextChange);
    _focusNode.removeListener(_onFocusChange);
    if (_ownsController) _controller.dispose();
    if (_ownsFocusNode) _focusNode.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.escape): () {
          if (_controller.text.isNotEmpty) {
            _clearAndNotify();
          }
          _focusNode.unfocus();
        },
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 120),
        width: widget.width,
        height: widget.height,
        padding: const EdgeInsets.symmetric(horizontal: 10),
        decoration: BoxDecoration(
          color: p.isDark ? p.groove : p.page,
          borderRadius: BorderRadius.circular(SRadii.md),
          border: Border.all(
            color: _focused ? p.accent : p.border,
            width: _focused ? 1.2 : SHair.md,
          ),
        ),
        child: Row(
          children: [
            Icon(
              SGlyphs.search,
              size: 15,
              color: _focused ? p.accent : p.icon,
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Material(
                type: MaterialType.transparency,
                child: TextField(
                  controller: _controller,
                  focusNode: _focusNode,
                  onChanged: widget.onChanged,
                  style: TextStyle(fontSize: 13, color: p.title),
                  cursorColor: p.accent,
                  decoration: InputDecoration.collapsed(
                    hintText: widget.hint,
                    hintStyle: TextStyle(fontSize: 13, color: p.subtitleOther),
                  ),
                ),
              ),
            ),
            if (_hasText)
              DesktopIconButton(
                icon: SGlyphs.close,
                size: 13,
                boxSize: 22,
                tooltip: 'Clear',
                onTap: _clearAndNotify,
              ),
          ],
        ),
      ),
    );
  }
}
