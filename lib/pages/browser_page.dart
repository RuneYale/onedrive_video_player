/// [INPUT]: depends on AppLayout, DesktopBrowserView, driveProvider, playbackProgressProvider, SubtitleMatcher, and PlayerPage
/// [OUTPUT]: provides BrowserPage adaptive OneDrive folder and video browser
/// [POS]: pages/ primary library browsing view delegating to DesktopBrowserView or mobile Smartisan card list
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/material.dart';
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
    final notifier = ref.read(driveProvider.notifier);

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
              if (drive.refreshing)
                Padding(
                  padding: const EdgeInsets.all(4),
                  child: SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: context.sp.accent,
                    ),
                  ),
                )
              else
                SBarGlyphButton(
                  icon: SGlyphs.refresh,
                  semanticLabel: 'Refresh folder',
                  onTap: notifier.refresh,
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
        Expanded(
          child: _Body(
            drive: drive,
            progress: progress,
            subCounts: subCounts,
            onOpen: (item) => unawaited(_openItem(item)),
            onClearProgress: (item) => unawaited(_clearProgress(item)),
            onRetry: notifier.refresh,
            onChangeFolder: () => unawaited(_pickFolder()),
          ),
        ),
      ],
    );
  }
}

/// 按列表实例记忆化外挂字幕计数，避免播放进度刷新时重复遍历。
final _subCountCache = _SubCountCache();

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

class _Body extends StatelessWidget {
  const _Body({
    required this.drive,
    required this.progress,
    required this.subCounts,
    required this.onOpen,
    required this.onClearProgress,
    required this.onRetry,
    required this.onChangeFolder,
  });

  final DriveState drive;
  final Map<String, PlaybackProgress> progress;
  final Map<String, int> subCounts;
  final ValueChanged<DriveItem> onOpen;
  final ValueChanged<DriveItem> onClearProgress;
  final VoidCallback onRetry;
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
        onRetry: onRetry,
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
        onAction: onRetry,
      );
    }

    return SCardList(
      storageKey: drive.current?.id,
      itemCount: drive.items.length,
      itemBuilder: (context, index) {
        final item = drive.items[index];
        final saved = progress[item.id];
        final resumable = item.isVideo && saved != null && !saved.isFinished;
        return SmartisanTile(
          leading: item.isFolder
              ? const Icon(SGlyphs.folder)
              : VideoThumb(url: item.thumbnailUrl),
          title: Text(
            item.name,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
          subtitle: _subtitleFor(item, saved, subCounts[item.id] ?? 0),
          onTap: () => onOpen(item),
          onLongPress: resumable ? () => onClearProgress(item) : null,
        );
      },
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
