/// [INPUT]: depends on DriveItem, PlaybackProgress, BrowserSortField, DesktopHoverRow/DesktopIconButton, and VideoThumb
/// [OUTPUT]: provides DesktopBrowserList sortable table view for DesktopBrowserView
/// [POS]: pages/desktop/ detailed list presentation for DesktopBrowserView
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';

import '../../core/models/drive_item.dart';
import '../../core/services/playback_progress_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/theme/smartisan_kit.dart';
import '../../core/utils/format.dart';
import '../../core/widgets/desktop_widgets.dart';
import '../../core/widgets/video_thumb.dart';
import '../../providers/desktop_ui_provider.dart';
import 'desktop_browser_grid.dart';

// ============================================================================
// 桌面端详细列表（表格）视图
// ============================================================================

class DesktopBrowserList extends StatelessWidget {
  const DesktopBrowserList({
    super.key,
    required this.storageKey,
    required this.items,
    required this.progress,
    required this.subCounts,
    required this.sortField,
    required this.sortAscending,
    required this.onSortTap,
    required this.onOpen,
    required this.onContextMenu,
  });

  final String? storageKey;
  final List<DriveItem> items;
  final Map<String, PlaybackProgress> progress;
  final Map<String, int> subCounts;
  final BrowserSortField sortField;
  final bool sortAscending;
  final ValueChanged<BrowserSortField> onSortTap;
  final ValueChanged<DriveItem> onOpen;
  final BrowserItemContextCallback onContextMenu;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return LayoutBuilder(
      builder: (context, constraints) {
        final w = constraints.maxWidth;
        final showModified = w >= 740;
        final showSubtitles = w >= 660;
        final statusWidth = w >= 600 ? 140.0 : 108.0;

        return Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 20),
          child: Container(
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(
              color: p.card,
              borderRadius: BorderRadius.circular(SRadii.button),
              border: Border.all(color: p.border, width: SHair.md),
              boxShadow: p.cardShadow,
            ),
            child: Column(
              children: [
                Container(
                  height: 36,
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  decoration: BoxDecoration(
                    color: p.dialogHeader,
                    border: Border(
                      bottom: BorderSide(color: p.divider, width: SHair.md),
                    ),
                  ),
                  child: Row(
                    children: [
                      const SizedBox(width: 68),
                      Expanded(
                        child: _SortableColumnHeader(
                          label: 'Name',
                          active: sortField == BrowserSortField.name,
                          ascending: sortAscending,
                          onTap: () => onSortTap(BrowserSortField.name),
                        ),
                      ),
                      SizedBox(
                        width: statusWidth,
                        child: Text(
                          'Progress',
                          style: _headerStyle(p),
                        ),
                      ),
                      if (showSubtitles)
                        SizedBox(
                          width: 84,
                          child: Text('Subtitles', style: _headerStyle(p)),
                        ),
                      SizedBox(
                        width: 80,
                        child: Align(
                          alignment: Alignment.centerRight,
                          child: _SortableColumnHeader(
                            label: 'Size',
                            active: sortField == BrowserSortField.size,
                            ascending: sortAscending,
                            onTap: () => onSortTap(BrowserSortField.size),
                          ),
                        ),
                      ),
                      if (showModified)
                        SizedBox(
                          width: 96,
                          child: Align(
                            alignment: Alignment.centerRight,
                            child: _SortableColumnHeader(
                              label: 'Modified',
                              active: sortField == BrowserSortField.modified,
                              ascending: sortAscending,
                              onTap: () => onSortTap(BrowserSortField.modified),
                            ),
                          ),
                        ),
                      const SizedBox(width: 34),
                    ],
                  ),
                ),
                Expanded(
                  child: ListView.separated(
                    key: storageKey == null
                        ? null
                        : PageStorageKey<String>('desktop_list_$storageKey'),
                    itemCount: items.length,
                    separatorBuilder: (_, _) => Divider(
                      height: SHair.md,
                      thickness: SHair.md,
                      color: p.divider,
                    ),
                    itemBuilder: (context, index) {
                      final item = items[index];
                      final saved = progress[item.id];
                      final resumable =
                          item.isVideo && saved != null && !saved.isFinished;
                      final subCount = subCounts[item.id] ?? 0;

                      return DesktopHoverRow(
                        minHeight: 50,
                        padding: const EdgeInsets.symmetric(horizontal: 14),
                        onTap: (item.isFolder || item.isVideo)
                            ? () => onOpen(item)
                            : null,
                        onSecondaryTapUp: (d) => unawaited(
                          onContextMenu(context, d.globalPosition, item, saved),
                        ),
                        builder: (context, hovered) => Row(
                          children: [
                            _LeadingIconOrThumb(item: item),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Text(
                                item.name,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 13.5,
                                  fontWeight: item.isFolder || item.isVideo
                                      ? FontWeight.w500
                                      : FontWeight.w400,
                                  color: item.isFolder || item.isVideo
                                      ? p.title
                                      : p.subtitle,
                                ),
                              ),
                            ),
                            SizedBox(
                              width: statusWidth,
                              child: _ListStatusCell(
                                item: item,
                                saved: resumable ? saved : null,
                              ),
                            ),
                            if (showSubtitles)
                              SizedBox(
                                width: 84,
                                child: subCount > 0
                                    ? Align(
                                        alignment: Alignment.centerLeft,
                                        child: Container(
                                          padding: const EdgeInsets.symmetric(
                                            horizontal: 6,
                                            vertical: 2,
                                          ),
                                          decoration: BoxDecoration(
                                            color: p.blue100,
                                            borderRadius: BorderRadius.circular(
                                              SRadii.small,
                                            ),
                                          ),
                                          child: Text(
                                            'CC $subCount',
                                            style: TextStyle(
                                              fontSize: 11,
                                              fontWeight: FontWeight.w600,
                                              color: p.accent,
                                            ),
                                          ),
                                        ),
                                      )
                                    : Text(
                                        '—',
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: p.subtitleOther,
                                        ),
                                      ),
                              ),
                            SizedBox(
                              width: 80,
                              child: Text(
                                item.isFolder || item.size == null
                                    ? '—'
                                    : formatFileSize(item.size),
                                textAlign: TextAlign.right,
                                style: TextStyle(
                                  fontSize: 12,
                                  color: p.subtitle,
                                  fontFeatures: AppTheme.tabularFigures,
                                ),
                              ),
                            ),
                            if (showModified)
                              SizedBox(
                                width: 96,
                                child: Text(
                                  item.lastModified == null
                                      ? '—'
                                      : timeAgo(item.lastModified!),
                                  textAlign: TextAlign.right,
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: p.subtitleOther,
                                  ),
                                ),
                              ),
                            SizedBox(
                              width: 34,
                              child: hovered && (item.isFolder || item.isVideo)
                                  ? Builder(
                                      builder: (btnCtx) => DesktopIconButton(
                                        icon: SGlyphs.more,
                                        size: 15,
                                        boxSize: 26,
                                        tooltip: 'Actions',
                                        onTap: () {
                                          final box = btnCtx.findRenderObject();
                                          var pos = Offset.zero;
                                          if (box is RenderBox && box.hasSize) {
                                            pos = box.localToGlobal(
                                              Offset(0, box.size.height + 4),
                                            );
                                          }
                                          unawaited(
                                            onContextMenu(
                                              context,
                                              pos,
                                              item,
                                              saved,
                                            ),
                                          );
                                        },
                                      ),
                                    )
                                  : const SizedBox.shrink(),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  TextStyle _headerStyle(SPalette p) => TextStyle(
    fontSize: 11.5,
    fontWeight: FontWeight.w600,
    color: p.subtitle,
  );
}

class _LeadingIconOrThumb extends StatelessWidget {
  const _LeadingIconOrThumb({required this.item});

  final DriveItem item;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    if (item.isFolder) {
      return Container(
        width: 56,
        height: 32,
        alignment: Alignment.center,
        decoration: BoxDecoration(
          color: p.blue100,
          borderRadius: BorderRadius.circular(SRadii.small),
        ),
        child: Icon(SGlyphs.folder, size: 18, color: p.accent),
      );
    }
    if (item.isVideo) {
      return VideoThumb(url: item.thumbnailUrl, width: 56, height: 32);
    }
    return Container(
      width: 56,
      height: 32,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: p.pageStripe,
        borderRadius: BorderRadius.circular(SRadii.small),
      ),
      child: Icon(
        item.isSubtitle ? SGlyphs.subtitles : SGlyphs.file,
        size: 16,
        color: p.icon,
      ),
    );
  }
}

class _SortableColumnHeader extends StatefulWidget {
  const _SortableColumnHeader({
    required this.label,
    required this.active,
    required this.ascending,
    required this.onTap,
  });

  final String label;
  final bool active;
  final bool ascending;
  final VoidCallback onTap;

  @override
  State<_SortableColumnHeader> createState() => _SortableColumnHeaderState();
}

class _SortableColumnHeaderState extends State<_SortableColumnHeader> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final color = widget.active
        ? p.accent
        : _hovered
        ? p.title
        : p.subtitle;

    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: GestureDetector(
        onTap: widget.onTap,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              widget.label,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
                color: color,
              ),
            ),
            if (widget.active) ...[
              const SizedBox(width: 3),
              Icon(
                widget.ascending ? SGlyphs.caretUp : SGlyphs.caretDown,
                size: 11,
                color: color,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _ListStatusCell extends StatelessWidget {
  const _ListStatusCell({required this.item, required this.saved});

  final DriveItem item;
  final PlaybackProgress? saved;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    if (item.isFolder) {
      return Text(
        'Folder',
        style: TextStyle(fontSize: 12, color: p.subtitleOther),
      );
    }
    if (!item.isVideo) {
      return Text(
        item.isSubtitle ? 'Subtitle' : 'File',
        style: TextStyle(fontSize: 12, color: p.subtitleOther),
      );
    }
    if (saved == null) {
      return Text(
        'Not watched',
        style: TextStyle(fontSize: 12, color: p.subtitleOther),
      );
    }

    final at = Duration(milliseconds: (saved!.positionSeconds * 1000).round());
    return Row(
      children: [
        SizedBox(
          width: 44,
          height: 4,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(2),
            child: Stack(
              children: [
                ColoredBox(color: p.divider, child: const SizedBox.expand()),
                FractionallySizedBox(
                  widthFactor: saved!.fraction.clamp(0.0, 1.0),
                  child: ColoredBox(
                    color: p.accent,
                    child: const SizedBox.expand(),
                  ),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            formatDuration(at),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: p.accent,
              fontFeatures: AppTheme.tabularFigures,
            ),
          ),
        ),
      ],
    );
  }
}
