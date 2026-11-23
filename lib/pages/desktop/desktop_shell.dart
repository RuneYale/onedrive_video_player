/// [INPUT]: depends on authProvider, desktopUiProvider, folderProvider, playbackProgressProvider, DesktopIconButton/DesktopHoverRow, and tab pages
/// [OUTPUT]: provides DesktopShell left-sidebar workspace container for wide desktop viewports
/// [POS]: pages/desktop/ primary navigation shell replacing mobile bottom nav on Windows desktop
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/theme/smartisan_kit.dart';
import '../../core/widgets/desktop_widgets.dart';
import '../../core/widgets/states.dart';
import '../../providers/auth_provider.dart';
import '../../providers/desktop_ui_provider.dart';
import '../../providers/folder_provider.dart';
import '../../providers/playback_provider.dart';
import '../browser_page.dart';
import '../recent_page.dart';
import '../settings_page.dart';

// ============================================================================
// 桌面端主窗口外壳（左侧可折叠导航栏 + 右侧主内容区）
// ============================================================================

class DesktopShell extends ConsumerWidget {
  const DesktopShell({
    super.key,
    required this.selectedIndex,
    required this.onSelectTab,
    required this.folder,
    required this.onPickFolder,
  });

  final int selectedIndex;
  final ValueChanged<int> onSelectTab;
  final SelectedFolder? folder;
  final VoidCallback onPickFolder;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = context.sp;
    final ui = ref.watch(desktopUiProvider);
    final collapsed = ui.sidebarCollapsed;
    final recentCount = ref
        .watch(playbackProgressProvider)
        .values
        .where((e) => e.name != null)
        .length;
    final auth = ref.watch(authProvider);
    final displayName = switch (auth) {
      Authenticated(:final displayName) => displayName,
      _ => null,
    };
    final email = switch (auth) {
      Authenticated(:final email) => email,
      _ => null,
    };

    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.digit1, control: true): () =>
            onSelectTab(0),
        const SingleActivator(LogicalKeyboardKey.digit2, control: true): () =>
            onSelectTab(1),
        const SingleActivator(LogicalKeyboardKey.digit3, control: true): () =>
            onSelectTab(2),
      },
      child: Focus(
        autofocus: true,
        child: Scaffold(
          backgroundColor: p.page,
          body: Row(
            children: [
              _Sidebar(
                collapsed: collapsed,
                selectedIndex: selectedIndex,
                recentCount: recentCount,
                folder: folder,
                displayName: displayName,
                email: email,
                onSelectTab: onSelectTab,
                onToggleCollapse: () => unawaited(
                  ref.read(desktopUiProvider.notifier).toggleSidebar(),
                ),
                onPickFolder: onPickFolder,
              ),
              Expanded(
                child: IndexedStack(
                  index: selectedIndex,
                  children: [
                    if (folder == null)
                      _DesktopFolderPrompt(onPick: onPickFolder)
                    else
                      const BrowserPage(),
                    RecentPage(onBrowseVideos: () => onSelectTab(0)),
                    const SettingsPage(),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Sidebar extends StatelessWidget {
  const _Sidebar({
    required this.collapsed,
    required this.selectedIndex,
    required this.recentCount,
    required this.folder,
    required this.displayName,
    required this.email,
    required this.onSelectTab,
    required this.onToggleCollapse,
    required this.onPickFolder,
  });

  final bool collapsed;
  final int selectedIndex;
  final int recentCount;
  final SelectedFolder? folder;
  final String? displayName;
  final String? email;
  final ValueChanged<int> onSelectTab;
  final VoidCallback onToggleCollapse;
  final VoidCallback onPickFolder;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return AnimatedContainer(
      duration: const Duration(milliseconds: 180),
      curve: Curves.easeOutCubic,
      width: collapsed ? 68 : 228,
      decoration: BoxDecoration(
        color: p.card,
        border: Border(right: BorderSide(color: p.border, width: SHair.md)),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) {
          // 展开动画未越过阈值前保持紧凑图标布局，避免过渡帧横向溢出。
          final compact = collapsed || constraints.maxWidth < 176;
          return Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _SidebarBrandHeader(
                collapsed: compact,
                onToggleCollapse: onToggleCollapse,
              ),
              Divider(height: SHair.md, thickness: SHair.md, color: p.divider),
              Padding(
                padding: const EdgeInsets.fromLTRB(10, 12, 10, 8),
                child: Column(
                  children: [
                    _SidebarNavItem(
                      icon: SGlyphs.film,
                      label: 'Videos',
                      shortcutHint: 'Ctrl+1',
                      selected: selectedIndex == 0,
                      collapsed: compact,
                      onTap: () => onSelectTab(0),
                    ),
                    const SizedBox(height: 4),
                    _SidebarNavItem(
                      icon: SGlyphs.history,
                      label: 'Recent',
                      shortcutHint: 'Ctrl+2',
                      selected: selectedIndex == 1,
                      collapsed: compact,
                      badgeCount: recentCount > 0 ? recentCount : null,
                      onTap: () => onSelectTab(1),
                    ),
                    const SizedBox(height: 4),
                    _SidebarNavItem(
                      icon: SGlyphs.settings,
                      label: 'Settings',
                      shortcutHint: 'Ctrl+3',
                      selected: selectedIndex == 2,
                      collapsed: compact,
                      onTap: () => onSelectTab(2),
                    ),
                  ],
                ),
              ),
              if (!compact && folder != null) ...[
                const SizedBox(height: 8),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: _LibraryRootBox(
                    folderName: folder!.name,
                    onChange: onPickFolder,
                  ),
                ),
              ],
              const Spacer(),
              Divider(height: SHair.md, thickness: SHair.md, color: p.divider),
              _SidebarAccountFooter(
                collapsed: compact,
                displayName: displayName,
                email: email,
                onTap: () => onSelectTab(2),
              ),
            ],
          );
        },
      ),
    );
  }
}

class _SidebarBrandHeader extends StatelessWidget {
  const _SidebarBrandHeader({
    required this.collapsed,
    required this.onToggleCollapse,
  });

  final bool collapsed;
  final VoidCallback onToggleCollapse;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return SizedBox(
      height: 56,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: collapsed ? 10 : 12),
        child: collapsed
            ? Center(
                child: DesktopIconButton(
                  icon: SGlyphs.caretRight,
                  tooltip: 'Expand sidebar',
                  onTap: onToggleCollapse,
                ),
              )
            : Row(
                children: [
                  Container(
                    width: 28,
                    height: 28,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      gradient: p.primary,
                      borderRadius: BorderRadius.circular(SRadii.md),
                      border: Border.all(
                        color: p.accentBorder,
                        width: SHair.xs,
                      ),
                    ),
                    child: const Padding(
                      padding: EdgeInsets.only(left: 2),
                      child: Icon(
                        SGlyphs.play,
                        size: 13,
                        color: Colors.white,
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'OneDrive Video',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        color: p.title,
                      ),
                    ),
                  ),
                  DesktopIconButton(
                    icon: SGlyphs.caretLeft,
                    size: 15,
                    boxSize: 28,
                    tooltip: 'Collapse sidebar',
                    onTap: onToggleCollapse,
                  ),
                ],
              ),
      ),
    );
  }
}

class _SidebarNavItem extends StatefulWidget {
  const _SidebarNavItem({
    required this.icon,
    required this.label,
    required this.shortcutHint,
    required this.selected,
    required this.collapsed,
    required this.onTap,
    this.badgeCount,
  });

  final IconData icon;
  final String label;
  final String shortcutHint;
  final bool selected;
  final bool collapsed;
  final VoidCallback onTap;
  final int? badgeCount;

  @override
  State<_SidebarNavItem> createState() => _SidebarNavItemState();
}

class _SidebarNavItemState extends State<_SidebarNavItem> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final bg = widget.selected
        ? p.blue100
        : _hovered
        ? p.cardPressed
        : Colors.transparent;
    final fg = widget.selected
        ? p.accent
        : _hovered
        ? p.title
        : p.titleOther;

    Widget row = MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: widget.onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 110),
          height: 40,
          padding: EdgeInsets.symmetric(
            horizontal: widget.collapsed ? 0 : 10,
          ),
          decoration: BoxDecoration(
            color: bg,
            borderRadius: BorderRadius.circular(SRadii.md),
          ),
          child: widget.collapsed
              ? Center(child: Icon(widget.icon, size: 19, color: fg))
              : Row(
                  children: [
                    AnimatedContainer(
                      duration: const Duration(milliseconds: 120),
                      width: 3,
                      height: widget.selected ? 18 : 0,
                      decoration: BoxDecoration(
                        color: p.accent,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                    const SizedBox(width: 9),
                    Icon(widget.icon, size: 18, color: fg),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        widget.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 13.5,
                          fontWeight: widget.selected
                              ? FontWeight.w600
                              : FontWeight.w500,
                          color: fg,
                        ),
                      ),
                    ),
                    if (widget.badgeCount != null)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 6,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: widget.selected
                              ? p.accent.withValues(alpha: 0.16)
                              : p.page,
                          borderRadius: BorderRadius.circular(SRadii.pill),
                        ),
                        child: Text(
                          '${widget.badgeCount}',
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: widget.selected ? p.accent : p.subtitle,
                          ),
                        ),
                      ),
                  ],
                ),
        ),
      ),
    );

    if (widget.collapsed) {
      row = Tooltip(
        message: '${widget.label} (${widget.shortcutHint})',
        waitDuration: const Duration(milliseconds: 300),
        child: row,
      );
    }
    return Semantics(
      button: true,
      selected: widget.selected,
      label: widget.label,
      child: row,
    );
  }
}

class _LibraryRootBox extends StatelessWidget {
  const _LibraryRootBox({
    required this.folderName,
    required this.onChange,
  });

  final String folderName;
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 6),
          child: Text(
            'LIBRARY',
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.8,
              color: p.subtitleOther,
            ),
          ),
        ),
        Container(
          padding: const EdgeInsets.fromLTRB(10, 6, 6, 6),
          decoration: BoxDecoration(
            color: p.isDark ? p.groove : p.page,
            borderRadius: BorderRadius.circular(SRadii.md),
            border: Border.all(color: p.border, width: SHair.xs),
          ),
          child: Row(
            children: [
              Icon(SGlyphs.folder, size: 15, color: p.accent),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  folderName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12.5, color: p.title),
                ),
              ),
              DesktopIconButton(
                icon: SGlyphs.edit,
                size: 13,
                boxSize: 24,
                tooltip: 'Change library folder',
                onTap: onChange,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _SidebarAccountFooter extends StatelessWidget {
  const _SidebarAccountFooter({
    required this.collapsed,
    required this.displayName,
    required this.email,
    required this.onTap,
  });

  final bool collapsed;
  final String? displayName;
  final String? email;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final initial = (displayName?.isNotEmpty ?? false)
        ? displayName![0].toUpperCase()
        : '?';

    return DesktopHoverRow(
      minHeight: 58,
      padding: EdgeInsets.symmetric(horizontal: collapsed ? 16 : 12),
      onTap: onTap,
      builder: (context, hovered) {
        final avatar = Container(
          width: 32,
          height: 32,
          alignment: Alignment.center,
          decoration: BoxDecoration(shape: BoxShape.circle, color: p.blue100),
          child: Text(
            initial,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: p.accent,
            ),
          ),
        );

        if (collapsed) {
          return Tooltip(
            message: displayName ?? 'Account & Settings',
            child: Center(child: avatar),
          );
        }

        return Row(
          children: [
            avatar,
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    displayName ?? 'Signed in',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w600,
                      color: p.title,
                    ),
                  ),
                  if (email != null)
                    Text(
                      email!,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 11, color: p.subtitle),
                    ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }
}

class _DesktopFolderPrompt extends StatelessWidget {
  const _DesktopFolderPrompt({required this.onPick});

  final VoidCallback onPick;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Column(
      children: [
        Container(
          height: 56,
          padding: const EdgeInsets.symmetric(horizontal: 20),
          alignment: Alignment.centerLeft,
          decoration: BoxDecoration(
            color: p.appBar,
            border: Border(
              bottom: BorderSide(color: p.appBarBorder, width: SHair.md),
            ),
          ),
          child: Text(
            'Videos',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: p.title,
            ),
          ),
        ),
        Expanded(
          child: EmptyState(
            icon: SGlyphs.folder,
            title: 'Select a video folder',
            message:
                'Choose a folder from your OneDrive to use as your video library.',
            actionLabel: 'Pick a folder',
            onAction: onPick,
          ),
        ),
      ],
    );
  }
}
