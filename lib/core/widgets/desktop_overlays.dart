/// [INPUT]: depends on SPalette, SGlyphs, and DesktopIconButton from desktop_widgets.dart
/// [OUTPUT]: provides DesktopDialogFrame, DesktopMenuEntry, and showDesktopContextMenu
/// [POS]: core/widgets desktop modal dialog frame and mouse-anchored popup menu
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';

import '../theme/smartisan_kit.dart';
import 'desktop_widgets.dart';

// ============================================================================
// 桌面端模态对话框框架
// ============================================================================

/// 桌面端居中弹窗外壳：标题栏 + 关闭按钮 + 可约束主体 + 右对齐动作栏，支持 Esc 关闭。
class DesktopDialogFrame extends StatelessWidget {
  const DesktopDialogFrame({
    super.key,
    required this.title,
    required this.body,
    this.actions = const [],
    this.maxWidth = 560,
    this.maxHeight,
    this.onClose,
    this.flushBody = false,
    this.headerExtra,
  });

  final String title;
  final Widget body;
  final List<Widget> actions;
  final double maxWidth;
  final double? maxHeight;
  final VoidCallback? onClose;
  final bool flushBody;
  final Widget? headerExtra;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final close = onClose ?? () => Navigator.of(context).maybePop();
    final radius = BorderRadius.circular(SRadii.dialog);

    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.escape): close,
      },
      child: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: ConstrainedBox(
            constraints: BoxConstraints(
              maxWidth: maxWidth,
              maxHeight: maxHeight ?? double.infinity,
            ),
            child: Material(
              type: MaterialType.transparency,
              child: Container(
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(
                  color: p.card,
                  borderRadius: radius,
                  border: Border.all(color: p.border, width: SHair.md),
                  boxShadow: p.cardShadow,
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      height: 48,
                      padding: const EdgeInsets.fromLTRB(18, 0, 10, 0),
                      decoration: BoxDecoration(
                        color: p.dialogHeader,
                        border: Border(
                          bottom: BorderSide(color: p.divider, width: SHair.md),
                        ),
                      ),
                      child: Row(
                        children: [
                          Expanded(
                            child: Text(
                              title,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: TextStyle(
                                fontSize: 15,
                                fontWeight: FontWeight.w700,
                                color: p.title,
                              ),
                            ),
                          ),
                          if (headerExtra != null) ...[
                            headerExtra!,
                            const SizedBox(width: 6),
                          ],
                          DesktopIconButton(
                            icon: SGlyphs.close,
                            size: 16,
                            boxSize: 30,
                            tooltip: 'Close (Esc)',
                            onTap: close,
                          ),
                        ],
                      ),
                    ),
                    Flexible(
                      child: Padding(
                        padding: flushBody
                            ? EdgeInsets.zero
                            : const EdgeInsets.all(20),
                        child: body,
                      ),
                    ),
                    if (actions.isNotEmpty)
                      Container(
                        padding: const EdgeInsets.fromLTRB(18, 12, 18, 12),
                        decoration: BoxDecoration(
                          color: p.dialogHeader,
                          border: Border(
                            top: BorderSide(color: p.divider, width: SHair.md),
                          ),
                        ),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.end,
                          children: [
                            for (var i = 0; i < actions.length; i++) ...[
                              if (i > 0) const SizedBox(width: 10),
                              actions[i],
                            ],
                          ],
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

// ============================================================================
// 桌面端右键 / 指针坐标上下文菜单
// ============================================================================

class DesktopMenuEntry {
  const DesktopMenuEntry({
    required this.label,
    this.icon,
    this.onTap,
    this.destructive = false,
    this.enabled = true,
    this.selected = false,
    this.dividerBefore = false,
    this.trailingText,
  });

  final String label;
  final IconData? icon;
  final VoidCallback? onTap;
  final bool destructive;
  final bool enabled;
  final bool selected;
  final bool dividerBefore;
  final String? trailingText;
}

/// 在桌面指针位置（或按钮锚点位置）弹出带 hover 反馈的菜单，自动钳制在窗口边界内。
Future<void> showDesktopContextMenu(
  BuildContext context, {
  required Offset position,
  required List<DesktopMenuEntry> items,
  double width = 216,
}) async {
  if (items.isEmpty) return;
  final screen = MediaQuery.sizeOf(context);
  final dividerCount = items.where((e) => e.dividerBefore).length;
  final menuHeight = items.length * 36.0 + dividerCount * 9.0 + 12.0;

  final origin = Offset(
    position.dx.clamp(8.0, math.max(8.0, screen.width - width - 8.0)),
    position.dy.clamp(8.0, math.max(8.0, screen.height - menuHeight - 8.0)),
  );

  final rootNav = Navigator.of(context, rootNavigator: true);
  final themes = InheritedTheme.capture(
    from: context,
    to: rootNav.context,
  );

  await rootNav.push<void>(
    _DesktopContextMenuRoute(
      origin: origin,
      width: width,
      items: items,
      themes: themes,
    ),
  );
}

class _DesktopContextMenuRoute extends PopupRoute<void> {
  _DesktopContextMenuRoute({
    required this.origin,
    required this.width,
    required this.items,
    required this.themes,
  });

  final Offset origin;
  final double width;
  final List<DesktopMenuEntry> items;
  final CapturedThemes themes;

  @override
  Color? get barrierColor => null;

  @override
  bool get barrierDismissible => true;

  @override
  String? get barrierLabel => 'dismiss';

  @override
  Duration get transitionDuration => const Duration(milliseconds: 110);

  @override
  Duration get reverseTransitionDuration => const Duration(milliseconds: 90);

  @override
  Widget buildPage(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
  ) {
    return themes.wrap(
      CallbackShortcuts(
        bindings: {
          const SingleActivator(LogicalKeyboardKey.escape): () =>
              Navigator.of(context).pop(),
        },
        child: Focus(
          autofocus: true,
          child: Stack(
            children: [
              Positioned(
                left: origin.dx,
                top: origin.dy,
                child: Material(
                  type: MaterialType.transparency,
                  child: _DesktopPopupMenuCard(
                    width: width,
                    items: items,
                    onSelect: (entry) {
                      Navigator.of(context).pop();
                      entry.onTap?.call();
                    },
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget buildTransitions(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) => FadeTransition(opacity: animation, child: child);
}

class _DesktopPopupMenuCard extends StatelessWidget {
  const _DesktopPopupMenuCard({
    required this.width,
    required this.items,
    required this.onSelect,
  });

  final double width;
  final List<DesktopMenuEntry> items;
  final ValueChanged<DesktopMenuEntry> onSelect;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Container(
      width: width,
      padding: const EdgeInsets.symmetric(vertical: 5),
      decoration: BoxDecoration(
        color: p.card,
        borderRadius: BorderRadius.circular(SRadii.sheetButton),
        border: Border.all(color: p.border, width: SHair.md),
        boxShadow: p.cardShadow,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (items[i].dividerBefore && i > 0)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Container(height: SHair.md, color: p.divider),
              ),
            _DesktopPopupMenuItem(
              entry: items[i],
              onTap: () => onSelect(items[i]),
            ),
          ],
        ],
      ),
    );
  }
}

class _DesktopPopupMenuItem extends StatefulWidget {
  const _DesktopPopupMenuItem({required this.entry, required this.onTap});

  final DesktopMenuEntry entry;
  final VoidCallback onTap;

  @override
  State<_DesktopPopupMenuItem> createState() => _DesktopPopupMenuItemState();
}

class _DesktopPopupMenuItemState extends State<_DesktopPopupMenuItem> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final entry = widget.entry;
    final enabled = entry.enabled && entry.onTap != null;

    final fg = !enabled
        ? p.disabled
        : entry.destructive
        ? p.red
        : entry.selected
        ? p.accent
        : p.title;

    final bg = _hovered && enabled
        ? (entry.destructive ? p.red.withValues(alpha: 0.08) : p.blue100)
        : Colors.transparent;

    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 5),
      child: MouseRegion(
        cursor: enabled ? SystemMouseCursors.click : SystemMouseCursors.basic,
        onEnter: (_) => setState(() => _hovered = true),
        onExit: (_) => setState(() => _hovered = false),
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: enabled ? widget.onTap : null,
          child: Container(
            height: 34,
            padding: const EdgeInsets.symmetric(horizontal: 10),
            decoration: BoxDecoration(
              color: bg,
              borderRadius: BorderRadius.circular(SRadii.md),
            ),
            child: Row(
              children: [
                if (entry.icon != null) ...[
                  Icon(entry.icon, size: 15, color: fg),
                  const SizedBox(width: 9),
                ],
                Expanded(
                  child: Text(
                    entry.label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 13,
                      fontWeight: entry.selected
                          ? FontWeight.w600
                          : FontWeight.w400,
                      color: fg,
                    ),
                  ),
                ),
                if (entry.trailingText != null) ...[
                  const SizedBox(width: 8),
                  Text(
                    entry.trailingText!,
                    style: TextStyle(fontSize: 11, color: p.subtitleOther),
                  ),
                ] else if (entry.selected) ...[
                  const SizedBox(width: 8),
                  Icon(SGlyphs.check, size: 14, color: p.accent),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}
