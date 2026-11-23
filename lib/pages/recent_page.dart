/// [INPUT]: depends on AppLayout, DesktopRecentView, PlaybackProgressService, playbackProgressProvider, and PlayerPage
/// [OUTPUT]: provides RecentPage adaptive recently-watched videos screen
/// [POS]: pages/ recent playback tab supporting desktop card grid and mobile swipe-right list
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/layout/app_layout.dart';
import '../core/models/drive_item.dart';
import '../core/services/playback_progress_service.dart';
import '../core/theme/smartisan_kit.dart';
import '../core/utils/format.dart';
import '../core/widgets/dialogs.dart';
import '../core/widgets/smartisan_extras.dart';
import '../core/widgets/states.dart';
import '../core/widgets/video_thumb.dart';
import '../providers/playback_provider.dart';
import 'desktop/desktop_recent_view.dart';
import 'player_page.dart';

/// 最近播放列表页：桌面端展示可悬停卡片网格，移动端保持 Smartisan 右滑移除列表。
class RecentPage extends ConsumerStatefulWidget {
  const RecentPage({super.key, this.onBrowseVideos});

  final VoidCallback? onBrowseVideos;

  @override
  ConsumerState<RecentPage> createState() => _RecentPageState();
}

class _RecentPageState extends ConsumerState<RecentPage> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      unawaited(ref.read(playbackProgressProvider.notifier).reload());
    });
  }

  Future<void> _openRecent(MapEntry<String, PlaybackProgress> entry) async {
    final progress = entry.value;
    final item = DriveItem(
      id: entry.key,
      name: progress.name!,
      isFolder: false,
      size: progress.size,
      thumbnailUrl: progress.thumbnailUrl,
      parentId: progress.parentId,
    );
    await Navigator.of(context).push(
      SPageRoute<void>(
        builder: (_) => PlayerPage(video: item, siblings: const []),
      ),
    );
    if (mounted) {
      await ref.read(playbackProgressProvider.notifier).reload();
    }
  }

  Future<void> _clearRecent(String itemId) async {
    final confirmed = await showSConfirmDialog(
      context,
      title: 'Remove from recent?',
      message: 'This will also clear the resume position for this video.',
      confirmLabel: 'Remove',
      destructive: true,
    );
    if (confirmed && mounted) {
      await ref.read(playbackProgressProvider.notifier).clear(itemId);
    }
  }

  Future<void> _clearAllRecent() async {
    final confirmed = await showSConfirmDialog(
      context,
      title: 'Clear all recent plays?',
      message:
          'All watch history and resume positions will be cleared. This cannot be undone.',
      confirmLabel: 'Clear all',
      destructive: true,
    );
    if (confirmed && mounted) {
      await ref.read(playbackProgressProvider.notifier).clearAll();
    }
  }

  @override
  Widget build(BuildContext context) {
    final progress = ref.watch(playbackProgressProvider);

    final entries = progress.entries.toList()
      ..sort((a, b) => b.value.updatedAt.compareTo(a.value.updatedAt));
    final recent = entries.where((e) => e.value.name != null).toList();

    if (AppLayout.useDesktopLayout(context)) {
      return DesktopRecentView(
        entries: recent,
        onOpen: (entry) => unawaited(_openRecent(entry)),
        onClearOne: (id) => unawaited(_clearRecent(id)),
        onClearAll: () => unawaited(_clearAllRecent()),
        onBrowseVideos: widget.onBrowseVideos,
      );
    }

    return Column(
      children: [
        SafeArea(
          bottom: false,
          child: SAppBar(
            title: 'Recent',
            actions: [
              if (recent.isNotEmpty)
                SBarGlyphButton(
                  icon: SGlyphs.trash,
                  semanticLabel: 'Clear all recent plays',
                  onTap: () => unawaited(_clearAllRecent()),
                ),
            ],
          ),
        ),
        Expanded(
          child: recent.isEmpty
              ? EmptyState(
                  icon: SGlyphs.history,
                  title: 'No recent plays',
                  message:
                      'Videos you watch will appear here for quick access.',
                  actionLabel: 'Browse videos',
                  onAction: widget.onBrowseVideos,
                )
              : _RecentList(
                  entries: recent,
                  onOpen: (entry) => unawaited(_openRecent(entry)),
                  onClear: (id) => unawaited(_clearRecent(id)),
                ),
        ),
      ],
    );
  }
}

class _RecentList extends StatelessWidget {
  const _RecentList({
    required this.entries,
    required this.onOpen,
    required this.onClear,
  });

  final List<MapEntry<String, PlaybackProgress>> entries;
  final ValueChanged<MapEntry<String, PlaybackProgress>> onOpen;
  final ValueChanged<String> onClear;

  @override
  Widget build(BuildContext context) {
    return SCardList(
      itemCount: entries.length,
      itemBuilder: (context, index) {
        final entry = entries[index];
        final progress = entry.value;
        return SSwipeRow(
          actionsWidth: 76,
          actions: _RemoveAction(onTap: () => onClear(entry.key)),
          child: SmartisanTile(
            leading: VideoThumb(url: progress.thumbnailUrl),
            title: Text(
              progress.name!,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            subtitle: _RecentSubtitle(progress: progress),
            onTap: () => onOpen(entry),
          ),
        );
      },
    );
  }
}

class _RecentSubtitle extends StatelessWidget {
  const _RecentSubtitle({required this.progress});

  final PlaybackProgress progress;

  @override
  Widget build(BuildContext context) {
    if (progress.durationSeconds <= 0) {
      return Text(timeAgo(progress.updatedAt));
    }
    final at = Duration(milliseconds: (progress.positionSeconds * 1000).round());
    final total = Duration(
      milliseconds: (progress.durationSeconds * 1000).round(),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        _ProgressLine(value: progress.fraction),
        const SizedBox(height: 4),
        Text(
          '${formatDuration(at)} / ${formatDuration(total)}',
          maxLines: 1,
        ),
      ],
    );
  }
}

class _ProgressLine extends StatelessWidget {
  const _ProgressLine({required this.value});

  final double value;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return LayoutBuilder(
      builder: (context, constraints) => ClipRRect(
        borderRadius: BorderRadius.circular(1),
        child: Stack(
          children: [
            Container(height: 2, color: p.divider),
            Container(
              height: 2,
              width: constraints.maxWidth * value.clamp(0.0, 1.0),
              color: p.accent,
            ),
          ],
        ),
      ),
    );
  }
}

class _RemoveAction extends StatelessWidget {
  const _RemoveAction({required this.onTap});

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
            Icon(SGlyphs.trash, size: 20, color: red),
            const SizedBox(height: 2),
            Text(
              'Remove',
              style: TextStyle(fontSize: 10, color: red),
            ),
          ],
        ),
      ),
    );
  }
}
