/// [INPUT]: depends on AppLayout, DesktopWidgets, VideoThumb, PlaybackProgress, and format helpers
/// [OUTPUT]: provides DesktopRecentView card-grid history browser with hover delete and context menu
/// [POS]: pages/desktop/ desktop recent-playback workspace consumed by RecentPage on wide viewports
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../core/layout/app_layout.dart';
import '../../core/services/playback_progress_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/theme/smartisan_kit.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/desktop_widgets.dart';
import '../../core/widgets/states.dart';
import '../../core/widgets/video_thumb.dart';

// ============================================================================
// 桌面端最近观看卡片网格视图
// ============================================================================

class DesktopRecentView extends StatefulWidget {
  const DesktopRecentView({
    super.key,
    required this.entries,
    required this.onOpen,
    required this.onClearOne,
    required this.onClearAll,
    this.onBrowseVideos,
  });

  final List<MapEntry<String, PlaybackProgress>> entries;
  final ValueChanged<MapEntry<String, PlaybackProgress>> onOpen;
  final ValueChanged<String> onClearOne;
  final VoidCallback onClearAll;
  final VoidCallback? onBrowseVideos;

  @override
  State<DesktopRecentView> createState() => _DesktopRecentViewState();
}

class _DesktopRecentViewState extends State<DesktopRecentView> {
  final TextEditingController _searchController = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final q = _query.trim().toLowerCase();
    final filtered = q.isEmpty
        ? widget.entries
        : [
            for (final entry in widget.entries)
              if ((entry.value.name ?? '').toLowerCase().contains(q)) entry,
          ];

    return Column(
      children: [
        Container(
          height: 56,
          padding: const EdgeInsets.symmetric(horizontal: 20),
          decoration: BoxDecoration(
            color: p.appBar,
            border: Border(
              bottom: BorderSide(color: p.appBarBorder, width: SHair.md),
            ),
          ),
          child: Row(
            children: [
              Text(
                'Recent',
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: p.title,
                ),
              ),
              if (widget.entries.isNotEmpty) ...[
                const SizedBox(width: 8),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 7,
                    vertical: 2,
                  ),
                  decoration: BoxDecoration(
                    color: p.blue100,
                    borderRadius: BorderRadius.circular(SRadii.pill),
                  ),
                  child: Text(
                    '${widget.entries.length}',
                    style: TextStyle(
                      fontSize: 11.5,
                      fontWeight: FontWeight.w600,
                      color: p.accent,
                    ),
                  ),
                ),
              ],
              const Spacer(),
              if (widget.entries.isNotEmpty) ...[
                DesktopSearchField(
                  controller: _searchController,
                  hint: 'Filter recent…',
                  width: 220,
                  onChanged: (v) => setState(() => _query = v),
                ),
                const SizedBox(width: 10),
                DesktopToolbarButton(
                  icon: SGlyphs.trash,
                  label: 'Clear all',
                  destructive: true,
                  onTap: widget.onClearAll,
                ),
              ],
            ],
          ),
        ),
        Expanded(
          child: widget.entries.isEmpty
              ? EmptyState(
                  icon: SGlyphs.history,
                  title: 'No recent plays',
                  message:
                      'Videos you watch will appear here for quick access.',
                  actionLabel: 'Browse videos',
                  onAction: widget.onBrowseVideos,
                )
              : filtered.isEmpty
              ? EmptyState(
                  icon: SGlyphs.search,
                  title: 'No matches',
                  message: 'No recently played videos match "$_query".',
                  actionLabel: 'Clear filter',
                  onAction: () {
                    _searchController.clear();
                    setState(() => _query = '');
                  },
                )
              : LayoutBuilder(
                  builder: (context, constraints) {
                    final contentWidth =
                        (constraints.maxWidth - 40).clamp(320.0, 4000.0);
                    final cols = AppLayout.gridColumns(contentWidth);
                    final cardWidth = (contentWidth - (cols - 1) * 16) / cols;
                    final textScale = MediaQuery.textScalerOf(context).scale(1.0);
                    final cardHeight = cardWidth * 9 / 16 + 70 * textScale + 12;

                    return GridView.builder(
                      padding: const EdgeInsets.all(20),
                      itemCount: filtered.length,
                      gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                        crossAxisCount: cols,
                        mainAxisSpacing: 16,
                        crossAxisSpacing: 16,
                        mainAxisExtent: cardHeight,
                      ),
                      itemBuilder: (context, index) {
                        final entry = filtered[index];
                        return _RecentCard(
                          entry: entry,
                          onOpen: () => widget.onOpen(entry),
                          onRemove: () => widget.onClearOne(entry.key),
                        );
                      },
                    );
                  },
                ),
        ),
      ],
    );
  }
}

class _RecentCard extends StatelessWidget {
  const _RecentCard({
    required this.entry,
    required this.onOpen,
    required this.onRemove,
  });

  final MapEntry<String, PlaybackProgress> entry;
  final VoidCallback onOpen;
  final VoidCallback onRemove;

  Future<void> _showMenu(BuildContext context, Offset position) async {
    await showDesktopContextMenu(
      context,
      position: position,
      width: 204,
      items: [
        DesktopMenuEntry(
          label: 'Resume playback',
          icon: SGlyphs.play,
          onTap: onOpen,
        ),
        DesktopMenuEntry(
          label: 'Remove from recent',
          icon: SGlyphs.trash,
          destructive: true,
          dividerBefore: true,
          onTap: onRemove,
        ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final progress = entry.value;
    final hasDuration = progress.durationSeconds > 0;
    final at = Duration(milliseconds: (progress.positionSeconds * 1000).round());
    final total = Duration(
      milliseconds: (progress.durationSeconds * 1000).round(),
    );

    return DesktopHoverCard(
      onTap: onOpen,
      onSecondaryTapUp: (d) => unawaited(_showMenu(context, d.globalPosition)),
      builder: (context, hovered) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AspectRatio(
            aspectRatio: 16 / 9,
            child: Stack(
              fit: StackFit.expand,
              children: [
                VideoThumb(
                  url: progress.thumbnailUrl,
                  expand: true,
                  borderRadius: BorderRadius.zero,
                ),
                AnimatedOpacity(
                  opacity: hovered ? 1.0 : 0.0,
                  duration: const Duration(milliseconds: 120),
                  child: ColoredBox(
                    color: Colors.black.withValues(alpha: 0.34),
                    child: Center(
                      child: Container(
                        width: 42,
                        height: 42,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: p.accent.withValues(alpha: 0.92),
                          boxShadow: p.buttonShadow,
                        ),
                        child: const Padding(
                          padding: EdgeInsets.only(left: 2),
                          child: Icon(
                            SGlyphs.play,
                            size: 18,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
                if (hovered)
                  Positioned(
                    top: 7,
                    right: 7,
                    child: Tooltip(
                      message: 'Remove from recent',
                      child: MouseRegion(
                        cursor: SystemMouseCursors.click,
                        child: GestureDetector(
                          onTap: onRemove,
                          child: Container(
                            width: 28,
                            height: 28,
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: Colors.black.withValues(alpha: 0.72),
                              borderRadius: BorderRadius.circular(SRadii.md),
                            ),
                            child: const Icon(
                              SGlyphs.trash,
                              size: 14,
                              color: Colors.white,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                if (hasDuration)
                  Positioned(
                    right: 7,
                    bottom: 8,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 6,
                        vertical: 2,
                      ),
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.72),
                        borderRadius: BorderRadius.circular(SRadii.small),
                      ),
                      child: Text(
                        '${formatDuration(at)} / ${formatDuration(total)}',
                        style: const TextStyle(
                          fontSize: 10.5,
                          fontWeight: FontWeight.w600,
                          color: Colors.white,
                          fontFeatures: AppTheme.tabularFigures,
                        ),
                      ),
                    ),
                  ),
                if (hasDuration)
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    child: SizedBox(
                      height: 3,
                      child: LayoutBuilder(
                        builder: (context, constraints) => Stack(
                          children: [
                            ColoredBox(
                              color: Colors.black.withValues(alpha: 0.45),
                              child: const SizedBox.expand(),
                            ),
                            Container(
                              width:
                                  constraints.maxWidth *
                                  progress.fraction.clamp(0.0, 1.0),
                              height: 3,
                              color: p.accent,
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
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 9, 12, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Tooltip(
                    message: progress.name!,
                    waitDuration: const Duration(milliseconds: 550),
                    child: Text(
                      progress.name!,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w600,
                        height: 1.26,
                        color: p.title,
                      ),
                    ),
                  ),
                  Text(
                    'Watched ${timeAgo(progress.updatedAt)}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 11.5, color: p.subtitle),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}
