/// [INPUT]: depends on DriveState, DesktopUiState, DesktopIconButton/DesktopToolbarButton/DesktopSearchField
/// [OUTPUT]: provides DesktopBrowserToolbar and DesktopBrowserStatusStrip for desktop browser
/// [POS]: pages/desktop/ toolbar, breadcrumbs, search box, sort/view toggles, and status summary bar
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../core/theme/smartisan_kit.dart';
import '../../core/widgets/desktop_widgets.dart';
import '../../providers/desktop_ui_provider.dart';
import '../../providers/drive_provider.dart';

// ============================================================================
// 桌面端顶部工具栏与面包屑
// ============================================================================

class DesktopBrowserToolbar extends StatelessWidget {
  const DesktopBrowserToolbar({
    super.key,
    required this.drive,
    required this.ui,
    required this.searchController,
    required this.searchFocusNode,
    required this.onQueryChanged,
    required this.onGoBack,
    required this.onJumpTo,
    required this.onSortTap,
    required this.onViewModeChanged,
    required this.onRefresh,
    required this.onPickFolder,
    required this.onMoreTap,
  });

  final DriveState drive;
  final DesktopUiState ui;
  final TextEditingController searchController;
  final FocusNode searchFocusNode;
  final ValueChanged<String> onQueryChanged;
  final VoidCallback onGoBack;
  final ValueChanged<int> onJumpTo;
  final Future<void> Function(BuildContext) onSortTap;
  final ValueChanged<BrowserViewMode> onViewModeChanged;
  final VoidCallback onRefresh;
  final VoidCallback onPickFolder;
  final Future<void> Function(BuildContext) onMoreTap;

  String _sortLabel(BrowserSortField field) => switch (field) {
    BrowserSortField.name => 'Name',
    BrowserSortField.size => 'Size',
    BrowserSortField.modified => 'Modified',
  };

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Container(
      height: 56,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      decoration: BoxDecoration(
        color: p.appBar,
        border: Border(
          bottom: BorderSide(color: p.appBarBorder, width: SHair.md),
        ),
      ),
      child: Row(
        children: [
          DesktopIconButton(
            icon: SGlyphs.arrowLeft,
            tooltip: 'Back (Alt+Left)',
            onTap: drive.canGoBack ? onGoBack : null,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: _BreadcrumbBar(
              stack: drive.stack,
              onJumpTo: onJumpTo,
            ),
          ),
          const SizedBox(width: 12),
          DesktopSearchField(
            controller: searchController,
            focusNode: searchFocusNode,
            hint: 'Filter folder (Ctrl+F)',
            width: 210,
            onChanged: onQueryChanged,
          ),
          const SizedBox(width: 8),
          Builder(
            builder: (btnCtx) => DesktopToolbarButton(
              icon: ui.sortAscending
                  ? SGlyphs.sortAscending
                  : SGlyphs.sortDescending,
              label: _sortLabel(ui.sortField),
              trailingIcon: SGlyphs.caretDown,
              tooltip: 'Sort items',
              onTap: () => unawaited(onSortTap(btnCtx)),
            ),
          ),
          const SizedBox(width: 8),
          _ViewModeToggle(
            mode: ui.viewMode,
            onChanged: onViewModeChanged,
          ),
          const SizedBox(width: 8),
          if (drive.refreshing)
            SizedBox(
              width: 34,
              height: 34,
              child: Center(
                child: SizedBox(
                  width: 16,
                  height: 16,
                  child: CircularProgressIndicator(
                    strokeWidth: 2,
                    color: p.accent,
                  ),
                ),
              ),
            )
          else
            DesktopIconButton(
              icon: SGlyphs.refresh,
              tooltip: 'Refresh (F5)',
              onTap: onRefresh,
            ),
          const SizedBox(width: 2),
          DesktopIconButton(
            icon: SGlyphs.folder,
            tooltip: 'Change video folder',
            onTap: onPickFolder,
          ),
          const SizedBox(width: 2),
          Builder(
            builder: (btnCtx) => DesktopIconButton(
              icon: SGlyphs.more,
              tooltip: 'More actions',
              onTap: () => unawaited(onMoreTap(btnCtx)),
            ),
          ),
        ],
      ),
    );
  }
}

class _BreadcrumbBar extends StatelessWidget {
  const _BreadcrumbBar({required this.stack, required this.onJumpTo});

  final List<DriveSnapshot> stack;
  final ValueChanged<int> onJumpTo;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    if (stack.isEmpty) {
      return Text(
        'Videos',
        style: TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w700,
          color: p.title,
        ),
      );
    }

    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          for (var i = 0; i < stack.length; i++) ...[
            if (i > 0)
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                child: Icon(
                  SGlyphs.caretRight,
                  size: 12,
                  color: p.chevron,
                ),
              ),
            _BreadcrumbItem(
              label: stack[i].folder.name,
              isCurrent: i == stack.length - 1,
              onTap: i == stack.length - 1 ? null : () => onJumpTo(i),
            ),
          ],
        ],
      ),
    );
  }
}

class _BreadcrumbItem extends StatefulWidget {
  const _BreadcrumbItem({
    required this.label,
    required this.isCurrent,
    this.onTap,
  });

  final String label;
  final bool isCurrent;
  final VoidCallback? onTap;

  @override
  State<_BreadcrumbItem> createState() => _BreadcrumbItemState();
}

class _BreadcrumbItemState extends State<_BreadcrumbItem> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    if (widget.isCurrent || widget.onTap == null) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
        child: Text(
          widget.label,
          maxLines: 1,
          style: TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            color: p.title,
          ),
        ),
      );
    }
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: GestureDetector(
        onTap: widget.onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 4),
          decoration: BoxDecoration(
            color: _hovered ? p.cardPressed : Colors.transparent,
            borderRadius: BorderRadius.circular(SRadii.md),
          ),
          child: Text(
            widget.label,
            maxLines: 1,
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w500,
              color: _hovered ? p.accent : p.subtitle,
            ),
          ),
        ),
      ),
    );
  }
}

class _ViewModeToggle extends StatelessWidget {
  const _ViewModeToggle({required this.mode, required this.onChanged});

  final BrowserViewMode mode;
  final ValueChanged<BrowserViewMode> onChanged;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Container(
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(
        color: p.isDark ? p.groove : p.page,
        borderRadius: BorderRadius.circular(SRadii.md),
        border: Border.all(color: p.border, width: SHair.md),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          DesktopIconButton(
            icon: SGlyphs.grid,
            size: 16,
            boxSize: 28,
            active: mode == BrowserViewMode.grid,
            tooltip: 'Grid view',
            onTap: () => onChanged(BrowserViewMode.grid),
          ),
          const SizedBox(width: 2),
          DesktopIconButton(
            icon: SGlyphs.list,
            size: 16,
            boxSize: 28,
            active: mode == BrowserViewMode.list,
            tooltip: 'List view',
            onTap: () => onChanged(BrowserViewMode.list),
          ),
        ],
      ),
    );
  }
}

class DesktopBrowserStatusStrip extends StatelessWidget {
  const DesktopBrowserStatusStrip({
    super.key,
    required this.totalCount,
    required this.visibleCount,
    required this.folderCount,
    required this.videoCount,
    required this.subtitleCount,
    required this.filtering,
    required this.onClearFilter,
  });

  final int totalCount;
  final int visibleCount;
  final int folderCount;
  final int videoCount;
  final int subtitleCount;
  final bool filtering;
  final VoidCallback onClearFilter;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final parts = <String>[
      if (folderCount > 0) '$folderCount folder${folderCount == 1 ? '' : 's'}',
      if (videoCount > 0) '$videoCount video${videoCount == 1 ? '' : 's'}',
      if (subtitleCount > 0)
        '$subtitleCount subtitle${subtitleCount == 1 ? '' : 's'}',
    ];
    final summary = parts.isEmpty ? '$visibleCount items' : parts.join(' · ');

    return Container(
      height: 32,
      padding: const EdgeInsets.symmetric(horizontal: 20),
      decoration: BoxDecoration(
        color: p.page,
        border: Border(
          bottom: BorderSide(color: p.divider, width: SHair.md),
        ),
      ),
      child: Row(
        children: [
          Text(
            filtering
                ? 'Showing $visibleCount of $totalCount items ($summary)'
                : summary,
            style: TextStyle(fontSize: 12, color: p.subtitle),
          ),
          if (filtering) ...[
            const SizedBox(width: 10),
            MouseRegion(
              cursor: SystemMouseCursors.click,
              child: GestureDetector(
                onTap: onClearFilter,
                child: Text(
                  'Clear filter',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: p.accent,
                  ),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
