/// [INPUT]: depends on AppLayout, DriveItem, PlaybackProgress, DesktopHoverCard/DesktopIconButton, and VideoThumb
/// [OUTPUT]: provides DesktopBrowserGrid responsive folders and 16:9 video poster grid view
/// [POS]: pages/desktop/ grid presentation for DesktopBrowserView
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../core/layout/app_layout.dart';
import '../../core/models/drive_item.dart';
import '../../core/services/playback_progress_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/theme/smartisan_kit.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/desktop_widgets.dart';
import '../../core/widgets/video_thumb.dart';

typedef BrowserItemContextCallback =
    Future<void> Function(BuildContext, Offset, DriveItem, PlaybackProgress?);

// ============================================================================
// 桌面端网格视图（Folders 紧凑卡 + Videos 16:9 海报网格）
// ============================================================================

class DesktopBrowserGrid extends StatelessWidget {
  const DesktopBrowserGrid({
    super.key,
    required this.storageKey,
    required this.items,
    required this.progress,
    required this.subCounts,
    required this.onOpen,
    required this.onContextMenu,
  });

  final String? storageKey;
  final List<DriveItem> items;
  final Map<String, PlaybackProgress> progress;
  final Map<String, int> subCounts;
  final ValueChanged<DriveItem> onOpen;
  final BrowserItemContextCallback onContextMenu;

  @override
  Widget build(BuildContext context) {
    final folders = items.where((i) => i.isFolder).toList();
    final videos = items.where((i) => i.isVideo).toList();
    final others = items.where((i) => !i.isFolder && !i.isVideo).toList();

    return LayoutBuilder(
      builder: (context, constraints) {
        final contentWidth = (constraints.maxWidth - 40).clamp(320.0, 4000.0);
        final folderCols = ((contentWidth + 12) / 220).floor().clamp(2, 6);
        final videoCols = AppLayout.gridColumns(contentWidth);
        final videoCardWidth = (contentWidth - (videoCols - 1) * 16) / videoCols;
        final textScale = MediaQuery.textScalerOf(context).scale(1.0);
        final videoCardHeight = videoCardWidth * 9 / 16 + 76 * textScale + 12;

        return CustomScrollView(
          key: storageKey == null
              ? null
              : PageStorageKey<String>('desktop_grid_$storageKey'),
          slivers: [
            if (folders.isNotEmpty) ...[
              const SliverPadding(
                padding: EdgeInsets.fromLTRB(20, 18, 20, 10),
                sliver: SliverToBoxAdapter(
                  child: _SectionHeading(title: 'FOLDERS'),
                ),
              ),
              SliverPadding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                sliver: SliverGrid(
                  delegate: SliverChildBuilderDelegate(
                    (context, index) => _DesktopFolderCard(
                      item: folders[index],
                      onOpen: () => onOpen(folders[index]),
                      onSecondaryTap: (d) => unawaited(
                        onContextMenu(
                          context,
                          d.globalPosition,
                          folders[index],
                          null,
                        ),
                      ),
                    ),
                    childCount: folders.length,
                  ),
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: folderCols,
                    mainAxisSpacing: 10,
                    crossAxisSpacing: 12,
                    mainAxisExtent: 52,
                  ),
                ),
              ),
            ],
            if (videos.isNotEmpty) ...[
              SliverPadding(
                padding: EdgeInsets.fromLTRB(
                  20,
                  folders.isEmpty ? 18 : 24,
                  20,
                  10,
                ),
                sliver: const SliverToBoxAdapter(
                  child: _SectionHeading(title: 'VIDEOS'),
                ),
              ),
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
                sliver: SliverGrid(
                  delegate: SliverChildBuilderDelegate(
                    (context, index) {
                      final item = videos[index];
                      final saved = progress[item.id];
                      return _DesktopVideoCard(
                        item: item,
                        saved: saved,
                        subtitleCount: subCounts[item.id] ?? 0,
                        onOpen: () => onOpen(item),
                        onContextMenu: (pos) => unawaited(
                          onContextMenu(context, pos, item, saved),
                        ),
                      );
                    },
                    childCount: videos.length,
                  ),
                  gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(
                    crossAxisCount: videoCols,
                    mainAxisSpacing: 16,
                    crossAxisSpacing: 16,
                    mainAxisExtent: videoCardHeight,
                  ),
                ),
              ),
            ],
            if (others.isNotEmpty) ...[
              SliverPadding(
                padding: EdgeInsets.fromLTRB(
                  20,
                  (folders.isEmpty && videos.isEmpty) ? 18 : 6,
                  20,
                  10,
                ),
                sliver: const SliverToBoxAdapter(
                  child: _SectionHeading(title: 'OTHER FILES'),
                ),
              ),
              SliverPadding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 28),
                sliver: SliverToBoxAdapter(
                  child: _OtherFilesCard(items: others),
                ),
              ),
            ],
          ],
        );
      },
    );
  }
}

class _SectionHeading extends StatelessWidget {
  const _SectionHeading({required this.title});

  final String title;

  @override
  Widget build(BuildContext context) {
    return Text(
      title,
      style: TextStyle(
        fontSize: 11,
        fontWeight: FontWeight.w700,
        letterSpacing: 0.7,
        color: context.sp.subtitleOther,
      ),
    );
  }
}

class _DesktopFolderCard extends StatelessWidget {
  const _DesktopFolderCard({
    required this.item,
    required this.onOpen,
    required this.onSecondaryTap,
  });

  final DriveItem item;
  final VoidCallback onOpen;
  final GestureTapUpCallback onSecondaryTap;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Tooltip(
      message: item.name,
      waitDuration: const Duration(milliseconds: 550),
      child: DesktopHoverCard(
        borderRadius: BorderRadius.circular(SRadii.sheetButton),
        onTap: onOpen,
        onSecondaryTapUp: onSecondaryTap,
        builder: (context, hovered) => Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(
            children: [
              Container(
                width: 30,
                height: 30,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: p.blue100,
                  borderRadius: BorderRadius.circular(SRadii.md),
                ),
                child: Icon(SGlyphs.folder, size: 17, color: p.accent),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  item.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13.5,
                    fontWeight: FontWeight.w500,
                    color: p.title,
                  ),
                ),
              ),
              Icon(
                SGlyphs.caretRight,
                size: 13,
                color: hovered ? p.accent : p.chevron,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DesktopVideoCard extends StatelessWidget {
  const _DesktopVideoCard({
    required this.item,
    required this.saved,
    required this.subtitleCount,
    required this.onOpen,
    required this.onContextMenu,
  });

  final DriveItem item;
  final PlaybackProgress? saved;
  final int subtitleCount;
  final VoidCallback onOpen;
  final ValueChanged<Offset> onContextMenu;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final resumable = saved != null && !saved!.isFinished;
    final ext = item.extension.replaceFirst('.', '').toUpperCase();

    String statusText;
    if (resumable) {
      final at = Duration(milliseconds: (saved!.positionSeconds * 1000).round());
      final total = Duration(
        milliseconds: (saved!.durationSeconds * 1000).round(),
      );
      statusText = total > Duration.zero
          ? 'Resume ${formatDuration(at)} / ${formatDuration(total)}'
          : 'Resume ${formatDuration(at)}';
    } else {
      final parts = <String>[
        if (item.size != null) formatFileSize(item.size),
        if (item.lastModified != null) timeAgo(item.lastModified!),
      ];
      statusText = parts.isEmpty ? 'Video' : parts.join(' · ');
    }

    return DesktopHoverCard(
      onTap: onOpen,
      onSecondaryTapUp: (d) => onContextMenu(d.globalPosition),
      builder: (context, hovered) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AspectRatio(
            aspectRatio: 16 / 9,
            child: Stack(
              fit: StackFit.expand,
              children: [
                VideoThumb(
                  url: item.thumbnailUrl,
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
                if (ext.isNotEmpty)
                  Positioned(
                    top: 7,
                    left: 7,
                    child: _OverlayBadge(label: ext),
                  ),
                if (subtitleCount > 0)
                  Positioned(
                    top: 7,
                    right: 7,
                    child: _OverlayBadge(label: 'CC $subtitleCount'),
                  ),
                if (resumable)
                  Positioned(
                    left: 0,
                    right: 0,
                    bottom: 0,
                    child: _CardProgressBar(value: saved!.fraction),
                  ),
              ],
            ),
          ),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 9, 6, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Tooltip(
                    message: item.name,
                    waitDuration: const Duration(milliseconds: 550),
                    child: Text(
                      item.name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 13.5,
                        fontWeight: FontWeight.w600,
                        height: 1.28,
                        color: p.title,
                      ),
                    ),
                  ),
                  SizedBox(
                    height: 24,
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            statusText,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: resumable
                                  ? FontWeight.w600
                                  : FontWeight.w400,
                              color: resumable ? p.accent : p.subtitle,
                              fontFeatures: AppTheme.tabularFigures,
                            ),
                          ),
                        ),
                        if (hovered)
                          Builder(
                            builder: (btnCtx) => DesktopIconButton(
                              icon: SGlyphs.more,
                              size: 14,
                              boxSize: 24,
                              tooltip: 'Actions',
                              onTap: () {
                                final box = btnCtx.findRenderObject();
                                var pos = Offset.zero;
                                if (box is RenderBox && box.hasSize) {
                                  pos = box.localToGlobal(
                                    Offset(0, box.size.height + 4),
                                  );
                                }
                                onContextMenu(pos);
                              },
                            ),
                          ),
                      ],
                    ),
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

class _OverlayBadge extends StatelessWidget {
  const _OverlayBadge({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
      decoration: BoxDecoration(
        color: Colors.black.withValues(alpha: 0.68),
        borderRadius: BorderRadius.circular(SRadii.small),
      ),
      child: Text(
        label,
        style: const TextStyle(
          fontSize: 10.5,
          fontWeight: FontWeight.w700,
          color: Colors.white,
          letterSpacing: 0.3,
        ),
      ),
    );
  }
}

class _CardProgressBar extends StatelessWidget {
  const _CardProgressBar({required this.value});

  final double value;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 3,
      child: LayoutBuilder(
        builder: (context, constraints) => Stack(
          children: [
            ColoredBox(
              color: Colors.black.withValues(alpha: 0.45),
              child: const SizedBox.expand(),
            ),
            Container(
              width: constraints.maxWidth * value.clamp(0.0, 1.0),
              height: 3,
              color: context.sp.accent,
            ),
          ],
        ),
      ),
    );
  }
}

class _OtherFilesCard extends StatelessWidget {
  const _OtherFilesCard({required this.items});

  final List<DriveItem> items;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Container(
      decoration: BoxDecoration(
        color: p.card,
        borderRadius: BorderRadius.circular(SRadii.button),
        border: Border.all(color: p.border, width: SHair.md),
      ),
      child: Column(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0)
              Divider(height: SHair.md, thickness: SHair.md, color: p.divider),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              child: Row(
                children: [
                  Icon(
                    items[i].isSubtitle ? SGlyphs.subtitles : SGlyphs.file,
                    size: 16,
                    color: p.icon,
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      items[i].name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 13, color: p.titleOther),
                    ),
                  ),
                  if (items[i].size != null)
                    Text(
                      formatFileSize(items[i].size),
                      style: TextStyle(
                        fontSize: 12,
                        color: p.subtitleOther,
                        fontFeatures: AppTheme.tabularFigures,
                      ),
                    ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}
