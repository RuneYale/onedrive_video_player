/// [INPUT]: depends on DesktopBrowserToolbar/StatusStrip, DesktopBrowserGrid, DesktopBrowserList, DesktopUiNotifier, filterAndSortDriveItems, and DriveState
/// [OUTPUT]: provides DesktopBrowserView desktop media library workspace and re-exports filterAndSortDriveItems
/// [POS]: pages/desktop/ desktop-first OneDrive media browser consumed by BrowserPage on wide viewports
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/models/drive_item.dart';
import '../../core/services/playback_progress_service.dart';
import '../../core/theme/smartisan_kit.dart';
import '../../core/utils/drive_sort.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/desktop_widgets.dart';
import '../../core/widgets/states.dart';
import '../../providers/desktop_ui_provider.dart';
import '../../providers/drive_provider.dart';
import 'desktop_browser_grid.dart';
import 'desktop_browser_list.dart';
import 'desktop_browser_toolbar.dart';

export '../../core/utils/drive_sort.dart' show filterAndSortDriveItems;

// ============================================================================
// 桌面端媒体库浏览视图
// ============================================================================

class DesktopBrowserView extends ConsumerStatefulWidget {
  const DesktopBrowserView({
    super.key,
    required this.drive,
    required this.progress,
    required this.subCounts,
    required this.onOpen,
    required this.onClearProgress,
    required this.onConfirmClearAll,
    required this.onPickFolder,
    required this.onRefresh,
    required this.onGoBack,
    required this.onJumpTo,
  });

  final DriveState drive;
  final Map<String, PlaybackProgress> progress;
  final Map<String, int> subCounts;
  final ValueChanged<DriveItem> onOpen;
  final ValueChanged<DriveItem> onClearProgress;
  final VoidCallback onConfirmClearAll;
  final VoidCallback onPickFolder;
  final VoidCallback onRefresh;
  final VoidCallback onGoBack;
  final ValueChanged<int> onJumpTo;

  @override
  ConsumerState<DesktopBrowserView> createState() => _DesktopBrowserViewState();
}

class _DesktopBrowserViewState extends ConsumerState<DesktopBrowserView> {
  final TextEditingController _searchController = TextEditingController();
  final FocusNode _searchFocusNode = FocusNode();
  String _query = '';

  @override
  void didUpdateWidget(covariant DesktopBrowserView oldWidget) {
    super.didUpdateWidget(oldWidget);
    // 切换文件夹时清空残留过滤词，防止进入空子目录误以为无内容。
    if (oldWidget.drive.current?.id != widget.drive.current?.id &&
        _query.isNotEmpty) {
      _searchController.clear();
      _query = '';
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    _searchFocusNode.dispose();
    super.dispose();
  }

  void _clearFilter() {
    _searchController.clear();
    setState(() => _query = '');
  }

  Future<void> _showSortMenu(BuildContext anchorContext) async {
    final box = anchorContext.findRenderObject();
    var pos = const Offset(800, 64);
    if (box is RenderBox && box.hasSize) {
      final topLeft = box.localToGlobal(Offset.zero);
      pos = Offset(topLeft.dx, topLeft.dy + box.size.height + 6);
    }
    final ui = ref.read(desktopUiProvider);
    final uiNotifier = ref.read(desktopUiProvider.notifier);

    String suffixFor(BrowserSortField field) {
      if (ui.sortField != field) return '';
      return ui.sortAscending ? ' ↑' : ' ↓';
    }

    await showDesktopContextMenu(
      anchorContext,
      position: pos,
      width: 196,
      items: [
        DesktopMenuEntry(
          label: 'Name${suffixFor(BrowserSortField.name)}',
          icon: SGlyphs.list,
          selected: ui.sortField == BrowserSortField.name,
          onTap: () => unawaited(uiNotifier.setSort(BrowserSortField.name)),
        ),
        DesktopMenuEntry(
          label: 'Size${suffixFor(BrowserSortField.size)}',
          icon: SGlyphs.cards,
          selected: ui.sortField == BrowserSortField.size,
          onTap: () => unawaited(uiNotifier.setSort(BrowserSortField.size)),
        ),
        DesktopMenuEntry(
          label: 'Modified${suffixFor(BrowserSortField.modified)}',
          icon: SGlyphs.clock,
          selected: ui.sortField == BrowserSortField.modified,
          onTap: () => unawaited(uiNotifier.setSort(BrowserSortField.modified)),
        ),
      ],
    );
  }

  Future<void> _showMoreMenu(BuildContext anchorContext) async {
    final box = anchorContext.findRenderObject();
    var pos = const Offset(900, 64);
    if (box is RenderBox && box.hasSize) {
      final topLeft = box.localToGlobal(Offset.zero);
      pos = Offset(
        topLeft.dx + box.size.width - 236,
        topLeft.dy + box.size.height + 6,
      );
    }
    await showDesktopContextMenu(
      anchorContext,
      position: pos,
      width: 236,
      items: [
        DesktopMenuEntry(
          label: 'Change library folder…',
          icon: SGlyphs.folder,
          onTap: widget.onPickFolder,
        ),
        DesktopMenuEntry(
          label: 'Clear all resume positions',
          icon: SGlyphs.eraser,
          destructive: true,
          dividerBefore: true,
          onTap: widget.onConfirmClearAll,
        ),
      ],
    );
  }

  Future<void> _showItemContextMenu(
    BuildContext context,
    Offset globalPosition,
    DriveItem item,
    PlaybackProgress? saved,
  ) async {
    final resumable = item.isVideo && saved != null && !saved.isFinished;
    var openLabel = 'Open';
    if (item.isVideo) {
      if (resumable) {
        final at = Duration(
          milliseconds: (saved.positionSeconds * 1000).round(),
        );
        openLabel = 'Resume from ${formatDuration(at)}';
      } else {
        openLabel = 'Play video';
      }
    }

    await showDesktopContextMenu(
      context,
      position: globalPosition,
      width: 224,
      items: [
        DesktopMenuEntry(
          label: openLabel,
          icon: item.isFolder ? SGlyphs.folder : SGlyphs.play,
          onTap: () => widget.onOpen(item),
        ),
        if (resumable)
          DesktopMenuEntry(
            label: 'Clear resume position',
            icon: SGlyphs.eraser,
            destructive: true,
            dividerBefore: true,
            onTap: () => widget.onClearProgress(item),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final ui = ref.watch(desktopUiProvider);
    final uiNotifier = ref.read(desktopUiProvider.notifier);
    final drive = widget.drive;

    final visibleItems = filterAndSortDriveItems(
      drive.items,
      query: _query,
      sortField: ui.sortField,
      ascending: ui.sortAscending,
    );

    final folderCount = visibleItems.where((i) => i.isFolder).length;
    final videoCount = visibleItems.where((i) => i.isVideo).length;
    final subtitleCount = visibleItems.where((i) => i.isSubtitle).length;

    return Listener(
      // 支持 Windows 鼠标侧键后退返回上一级目录。
      onPointerDown: (event) {
        if ((event.buttons & kBackMouseButton) != 0 && drive.canGoBack) {
          widget.onGoBack();
        }
      },
      child: CallbackShortcuts(
        bindings: {
          const SingleActivator(LogicalKeyboardKey.keyF, control: true): () =>
              _searchFocusNode.requestFocus(),
          const SingleActivator(LogicalKeyboardKey.arrowLeft, alt: true): () {
            if (drive.canGoBack) widget.onGoBack();
          },
          const SingleActivator(LogicalKeyboardKey.f5): widget.onRefresh,
          const SingleActivator(LogicalKeyboardKey.keyR, control: true):
              widget.onRefresh,
        },
        child: Column(
          children: [
            DesktopBrowserToolbar(
              drive: drive,
              ui: ui,
              searchController: _searchController,
              searchFocusNode: _searchFocusNode,
              onQueryChanged: (v) => setState(() => _query = v),
              onGoBack: widget.onGoBack,
              onJumpTo: widget.onJumpTo,
              onSortTap: _showSortMenu,
              onViewModeChanged: (mode) =>
                  unawaited(uiNotifier.setViewMode(mode)),
              onRefresh: widget.onRefresh,
              onPickFolder: widget.onPickFolder,
              onMoreTap: _showMoreMenu,
            ),
            if (!drive.coldLoading &&
                !(drive.error != null && drive.items.isEmpty))
              DesktopBrowserStatusStrip(
                totalCount: drive.items.length,
                visibleCount: visibleItems.length,
                folderCount: folderCount,
                videoCount: videoCount,
                subtitleCount: subtitleCount,
                filtering: _query.trim().isNotEmpty,
                onClearFilter: _clearFilter,
              ),
            Expanded(
              child: _buildBody(
                drive: drive,
                ui: ui,
                visibleItems: visibleItems,
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildBody({
    required DriveState drive,
    required DesktopUiState ui,
    required List<DriveItem> visibleItems,
  }) {
    if (drive.coldLoading) {
      return const LoadingState(label: 'Loading your videos…');
    }
    if (drive.error != null && drive.items.isEmpty) {
      return ErrorState(
        message: drive.error!.message,
        detail: drive.error!.detail,
        onRetry: widget.onRefresh,
        secondaryLabel: 'Choose another folder',
        onSecondary: widget.onPickFolder,
      );
    }
    if (drive.items.isEmpty) {
      return EmptyState(
        icon: SGlyphs.folder,
        title: 'This folder is empty',
        message: 'Drop some videos into this folder and refresh.',
        actionLabel: 'Refresh',
        onAction: widget.onRefresh,
      );
    }
    if (visibleItems.isEmpty) {
      return EmptyState(
        icon: SGlyphs.search,
        title: 'No matching items',
        message: 'No files or folders in this directory match "$_query".',
        actionLabel: 'Clear filter',
        onAction: _clearFilter,
      );
    }

    if (ui.viewMode == BrowserViewMode.list) {
      return DesktopBrowserList(
        storageKey: drive.current?.id,
        items: visibleItems,
        progress: widget.progress,
        subCounts: widget.subCounts,
        sortField: ui.sortField,
        sortAscending: ui.sortAscending,
        onSortTap: (field) =>
            unawaited(ref.read(desktopUiProvider.notifier).setSort(field)),
        onOpen: widget.onOpen,
        onContextMenu: _showItemContextMenu,
      );
    }

    return DesktopBrowserGrid(
      storageKey: drive.current?.id,
      items: visibleItems,
      progress: widget.progress,
      subCounts: widget.subCounts,
      onOpen: widget.onOpen,
      onContextMenu: _showItemContextMenu,
    );
  }
}
