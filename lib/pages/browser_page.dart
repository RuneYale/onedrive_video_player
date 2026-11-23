/// [INPUT]: depends on AppLayout, DesktopBrowserView, filterAndSortDriveItems, driveProvider, desktopUiProvider, playbackProgressProvider, SubtitleMatcher, and PlayerPage
/// [OUTPUT]: provides BrowserPage adaptive OneDrive folder and video browser with mobile pull-to-refresh, sorting, breadcrumbs, and progress actions
/// [POS]: pages/ primary library browsing view delegating to DesktopBrowserView or mobile Smartisan card list
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/layout/app_layout.dart';
import '../core/models/drive_item.dart';
import '../core/services/playback_progress_service.dart';
import '../core/services/subtitle_service.dart';
import '../core/theme/smartisan_kit.dart';
import '../core/utils/format.dart';
import '../core/widgets/dialogs.dart';
import '../core/widgets/smartisan_extras.dart';
import '../core/widgets/states.dart';
import '../core/widgets/video_thumb.dart';
import '../providers/desktop_ui_provider.dart';
import '../providers/drive_provider.dart';
import '../providers/playback_provider.dart';
import 'desktop/desktop_browser_view.dart';
import 'folder_picker_page.dart';
import 'player_page.dart';
import 'search_page.dart';

class BrowserPage extends ConsumerStatefulWidget {
  const BrowserPage({super.key});

  @override
  ConsumerState<BrowserPage> createState() => _BrowserPageState();
}

class _BrowserPageState extends ConsumerState<BrowserPage> {
  final _SubCountCache _subCountCache = _SubCountCache();

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final drive = ref.read(driveProvider);
      if (drive.isReady &&
          drive.items.isEmpty &&
          !drive.loading &&
          drive.error == null) {
        unawaited(ref.read(driveProvider.notifier).refresh());
      }
    });
  }

  Future<void> _openItem(DriveItem item) async {
    if (item.isFolder) {
      await ref.read(driveProvider.notifier).openFolder(item);
    } else if (item.isVideo) {
      final siblings = ref.read(driveProvider).items;
      await Navigator.of(context).push(
        SPageRoute<void>(
          builder: (_) => PlayerPage(video: item, siblings: siblings),
        ),
      );
      if (mounted) {
        await ref.read(playbackProgressProvider.notifier).reload();
      }
    }
  }

  Future<void> _search() async {
    final picked = await Navigator.of(context).push<DriveItem>(
      SModalPageRoute<DriveItem>(
        builder: (_) => FolderSearchPage(
          title: ref.read(driveProvider).current?.name ?? 'Videos',
          items: ref.read(driveProvider).items,
        ),
      ),
    );
    if (picked != null && mounted) unawaited(_openItem(picked));
  }

  Future<void> _pickFolder() async {
    final picked = await showFolderPicker(context);
    if (picked == true && mounted) {
      showSToast(context, 'Video folder updated');
    }
  }

  Future<void> _clearProgress(DriveItem item) async {
    final confirmed = await showSConfirmDialog(
      context,
      title: 'Clear resume position?',
      message:
          'Next time you open "${item.name}" it will start from the beginning.',
      confirmLabel: 'Clear',
      destructive: true,
    );
    if (confirmed && mounted) {
      await ref.read(playbackProgressProvider.notifier).clear(item.id);
    }
  }

  Future<void> _confirmClearAll() async {
    final confirmed = await showSConfirmDialog(
      context,
      title: 'Clear all resume positions?',
      message:
          'Every video will start from the beginning next time you open it. This cannot be undone.',
      confirmLabel: 'Clear all',
      destructive: true,
    );
    if (confirmed && mounted) {
      await ref.read(playbackProgressProvider.notifier).clearAll();
    }
  }

  @override
  Widget build(BuildContext context) {
    final drive = ref.watch(driveProvider);
    final progress = ref.watch(playbackProgressProvider);
    final ui = ref.watch(desktopUiProvider);
    final notifier = ref.read(driveProvider.notifier);
    final uiNotifier = ref.read(desktopUiProvider.notifier);

    // 已有列表刷新失败时保留现有条目，仅弹出提示而不空白列表。
    ref.listen<DriveState>(driveProvider, (previous, next) {
      final error = next.error;
      if (error == null || previous?.error == error || next.items.isEmpty) {
        return;
      }
      showSToast(context, error.message, bottom: 90);
    });

    final subCounts = _subCountCache.of(drive.items);

    if (AppLayout.useDesktopLayout(context)) {
      return DesktopBrowserView(
        drive: drive,
        progress: progress,
        subCounts: subCounts,
        onOpen: (item) => unawaited(_openItem(item)),
        onClearProgress: (item) => unawaited(_clearProgress(item)),
        onConfirmClearAll: () => unawaited(_confirmClearAll()),
        onPickFolder: () => unawaited(_pickFolder()),
        onRefresh: () => unawaited(notifier.refresh()),
        onGoBack: () => unawaited(notifier.goBack()),
        onJumpTo: (index) => unawaited(notifier.jumpTo(index)),
      );
    }

    final sortedItems = filterAndSortDriveItems(
      drive.items,
      query: '',
      sortField: ui.sortField,
      ascending: ui.sortAscending,
    );

    String sortSuffix(BrowserSortField field) {
      if (ui.sortField != field) return '';
      return ui.sortAscending ? ' ↑' : ' ↓';
    }

    return Column(
      children: [
        SafeArea(
          bottom: false,
          child: SAppBar(
            title: drive.current?.name ?? 'Videos',
            onBack: drive.canGoBack ? notifier.goBack : null,
            actions: [
              SBarGlyphButton(
                icon: SGlyphs.search,
                semanticLabel: 'Search this folder',
                onTap: () => unawaited(_search()),
              ),
              SBarGlyphButton(
                icon: SGlyphs.folder,
                semanticLabel: 'Change video folder',
                onTap: () => unawaited(_pickFolder()),
              ),
              Builder(
                builder: (ctx) => SBarGlyphButton(
                  icon: SGlyphs.more,
                  semanticLabel: 'More actions',
                  onTap: () => unawaited(
                    showSContextMenu(
                      ctx,
                      width: 260,
                      items: [
                        SMenuItem(
                          'Refresh folder',
                          onTap: () => unawaited(notifier.refresh()),
                        ),
                        SMenuItem(
                          'Sort by name${sortSuffix(BrowserSortField.name)}',
                          onTap: () => unawaited(
                            uiNotifier.setSort(BrowserSortField.name),
                          ),
                        ),
                        SMenuItem(
                          'Sort by size${sortSuffix(BrowserSortField.size)}',
                          onTap: () => unawaited(
                            uiNotifier.setSort(BrowserSortField.size),
                          ),
                        ),
                        SMenuItem(
                          'Sort by modified${sortSuffix(BrowserSortField.modified)}',
                          onTap: () => unawaited(
                            uiNotifier.setSort(BrowserSortField.modified),
                          ),
                        ),
                        SMenuItem(
                          'Clear all resume positions',
                          onTap: () => unawaited(_confirmClearAll()),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        ),
        if (drive.refreshing)
          SizedBox(
            height: 2,
            child: LinearProgressIndicator(
              minHeight: 2,
              color: context.sp.accent,
              backgroundColor: Colors.transparent,
            ),
          ),
        if (drive.stack.length > 1)
          _MobileBreadcrumbs(
            stack: drive.stack,
            onJumpTo: (index) => unawaited(notifier.jumpTo(index)),
          ),
        Expanded(
          child: _Body(
            drive: drive,
            items: sortedItems,
            progress: progress,
            subCounts: subCounts,
            onOpen: (item) => unawaited(_openItem(item)),
            onClearProgress: (item) => unawaited(_clearProgress(item)),
            onRefresh: notifier.refresh,
            onChangeFolder: () => unawaited(_pickFolder()),
          ),
        ),
      ],
    );
  }
}

/// 按列表实例记忆化外挂字幕计数，避免播放进度刷新时重复遍历。
class _SubCountCache {
  List<DriveItem>? _items;
  Map<String, int>? _counts;

  Map<String, int> of(List<DriveItem> items) {
    final cached = _counts;
    if (cached != null && identical(items, _items)) return cached;
    final counts = const SubtitleMatcher().matchCounts(items);
    _items = items;
    _counts = counts;
    return counts;
  }
}

class _MobileBreadcrumbs extends StatelessWidget {
  const _MobileBreadcrumbs({required this.stack, required this.onJumpTo});

  final List<DriveSnapshot> stack;
  final ValueChanged<int> onJumpTo;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Container(
      height: 30,
      width: double.infinity,
      decoration: BoxDecoration(
        color: p.card,
        border: Border(bottom: BorderSide(color: p.appBarBorder, width: 1)),
      ),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        child: Row(
          children: [
            for (var i = 0; i < stack.length; i++) ...[
              if (i > 0)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  child: Text(
                    '/',
                    style: TextStyle(fontSize: 12, color: p.subtitleOther),
                  ),
                ),
              GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: i == stack.length - 1 ? null : () => onJumpTo(i),
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Text(
                    stack[i].folder.name,
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: i == stack.length - 1
                          ? FontWeight.w600
                          : FontWeight.w400,
                      color: i == stack.length - 1 ? p.title : p.accent,
                    ),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _Body extends StatelessWidget {
  const _Body({
    required this.drive,
    required this.items,
    required this.progress,
    required this.subCounts,
    required this.onOpen,
    required this.onClearProgress,
    required this.onRefresh,
    required this.onChangeFolder,
  });

  final DriveState drive;
  final List<DriveItem> items;
  final Map<String, PlaybackProgress> progress;
  final Map<String, int> subCounts;
  final ValueChanged<DriveItem> onOpen;
  final ValueChanged<DriveItem> onClearProgress;
  final Future<void> Function() onRefresh;
  final VoidCallback onChangeFolder;

  @override
  Widget build(BuildContext context) {
    if (drive.coldLoading) {
      return const LoadingState(label: 'Loading your videos…');
    }
    if (drive.error != null && drive.items.isEmpty) {
      return ErrorState(
        message: drive.error!.message,
        detail: drive.error!.detail,
        onRetry: () => unawaited(onRefresh()),
        secondaryLabel: 'Choose another folder',
        onSecondary: onChangeFolder,
      );
    }
    if (drive.items.isEmpty) {
      return EmptyState(
        icon: SGlyphs.folder,
        title: 'This folder is empty',
        message: 'Drop some videos into this folder and refresh.',
        actionLabel: 'Refresh',
        onAction: () => unawaited(onRefresh()),
      );
    }

    return RefreshIndicator(
      color: context.sp.accent,
      onRefresh: onRefresh,
      child: SCardList(
        storageKey: drive.current?.id,
        physics: const AlwaysScrollableScrollPhysics(),
        itemCount: items.length,
        itemBuilder: (context, index) {
          final item = items[index];
          final saved = progress[item.id];
          final resumable = item.isVideo && saved != null && !saved.isFinished;
          final tile = SmartisanTile(
            leading: item.isFolder
                ? const Icon(SGlyphs.folder)
                : VideoThumb(
                    url: item.thumbnailUrl,
                    progress: resumable ? saved.fraction : null,
                  ),
            title: Text(
              item.name,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            subtitle: _subtitleFor(item, saved, subCounts[item.id] ?? 0),
            onTap: () => onOpen(item),
            onLongPress: resumable ? () => onClearProgress(item) : null,
          );
          if (!resumable) return tile;
          return SSwipeRow(
            actionsWidth: 72,
            actions: _ClearResumeSwipeAction(
              onTap: () => onClearProgress(item),
            ),
            child: tile,
          );
        },
      ),
    );
  }

  Widget? _subtitleFor(
    DriveItem item,
    PlaybackProgress? saved,
    int subtitleCount,
  ) {
    final parts = <String>[];
    if (item.isVideo && saved != null && !saved.isFinished) {
      final at = Duration(
        milliseconds: (saved.positionSeconds * 1000).round(),
      );
      final total = Duration(
        milliseconds: (saved.durationSeconds * 1000).round(),
      );
      parts.add(
        'Resume ${formatDuration(at)}${total > Duration.zero ? ' of ${formatDuration(total)}' : ''}',
      );
    } else if (item.isVideo && item.size != null) {
      parts.add(formatFileSize(item.size));
    }
    if (subtitleCount > 0) {
      parts.add('$subtitleCount subtitle${subtitleCount == 1 ? '' : 's'}');
    }
    if (parts.isEmpty) return null;
    return Text(parts.join(' · '), maxLines: 1, overflow: TextOverflow.ellipsis);
  }
}

class _ClearResumeSwipeAction extends StatelessWidget {
  const _ClearResumeSwipeAction({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final red = context.sp.red;
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: SizedBox.expand(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(SGlyphs.eraser, size: 19, color: red),
            const SizedBox(height: 2),
            Text('Clear', style: TextStyle(fontSize: 10, color: red)),
          ],
        ),
      ),
    );
  }
}
