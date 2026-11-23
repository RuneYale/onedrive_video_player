/// [INPUT]: depends on DriveItem, PlaybackProgress, ChoiceGroup/Choice, AppTheme, SGlyphs, and speedOptions
/// [OUTPUT]: provides DesktopPlayerUiState, DesktopSpeedPopover, DesktopTrackPopover, and DesktopPlaylistDrawer
/// [POS]: pages/player/ desktop floating popovers and playlist drawer for the PC video player
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'package:material_ui/material_ui.dart';

import '../../core/models/drive_item.dart';
import '../../core/services/playback_progress_service.dart';
import '../../core/theme/app_theme.dart';
import '../../core/theme/smartisan_kit.dart';
import '../../core/utils/format.dart';
import '../../widgets/speed_picker.dart';
import 'choice_dialog.dart';
import 'subtitle_choices.dart';

// ============================================================================
// 跨全屏路由同步的桌面播放器状态容器
// ============================================================================

/// 桌面播放器状态载体：使 media_kit 全屏路由内的控制栏与 PlayerPage 保持实时同步。
class DesktopPlayerUiState extends ChangeNotifier {
  DesktopPlayerUiState._(
    this._video,
    this._playableSiblings,
    this._progressMap,
  );

  factory DesktopPlayerUiState({
    required DriveItem video,
    required List<DriveItem> playableSiblings,
    Map<String, PlaybackProgress> progressMap = const {},
  }) => DesktopPlayerUiState._(video, playableSiblings, progressMap);

  DriveItem _video;
  List<DriveItem> _playableSiblings;
  double _speed = 1.0;
  String? _selectedSubtitleId;
  List<ChoiceGroup> _subtitleGroups = const [];
  List<ChoiceGroup> _audioGroups = const [];
  String? _selectedAudioId;
  Map<String, PlaybackProgress> _progressMap;
  int _focusEpoch = 0;

  DriveItem get video => _video;
  List<DriveItem> get playableSiblings => _playableSiblings;
  double get speed => _speed;
  String? get selectedSubtitleId => _selectedSubtitleId;
  List<ChoiceGroup> get subtitleGroups => _subtitleGroups;
  List<ChoiceGroup> get audioGroups => _audioGroups;
  String? get selectedAudioId => _selectedAudioId;
  Map<String, PlaybackProgress> get progressMap => _progressMap;
  int get focusEpoch => _focusEpoch;

  /// 在退出原生全屏或关闭弹窗后通知桌面控制层重新夺回键盘焦点。
  void requestControlsFocus() {
    _focusEpoch++;
    notifyListeners();
  }

  int get currentIndex =>
      _playableSiblings.indexWhere((item) => item.id == _video.id);

  bool get hasPrevious => currentIndex > 0;

  bool get hasNext =>
      currentIndex >= 0 && currentIndex < _playableSiblings.length - 1;

  DriveItem? get previousVideo =>
      hasPrevious ? _playableSiblings[currentIndex - 1] : null;

  DriveItem? get nextVideo =>
      hasNext ? _playableSiblings[currentIndex + 1] : null;

  void update({
    DriveItem? video,
    List<DriveItem>? playableSiblings,
    double? speed,
    String? selectedSubtitleId,
    bool clearSelectedSubtitle = false,
    List<ChoiceGroup>? subtitleGroups,
    List<ChoiceGroup>? audioGroups,
    String? selectedAudioId,
    Map<String, PlaybackProgress>? progressMap,
  }) {
    _video = video ?? _video;
    _playableSiblings = playableSiblings ?? _playableSiblings;
    _speed = speed ?? _speed;
    if (clearSelectedSubtitle) {
      _selectedSubtitleId = null;
    } else if (selectedSubtitleId != null) {
      _selectedSubtitleId = selectedSubtitleId;
    }
    _subtitleGroups = subtitleGroups ?? _subtitleGroups;
    _audioGroups = audioGroups ?? _audioGroups;
    _selectedAudioId = selectedAudioId ?? _selectedAudioId;
    _progressMap = progressMap ?? _progressMap;
    notifyListeners();
  }
}

// ============================================================================
// 共享暗色浮层面板外壳
// ============================================================================

const Color _kPopoverBg = Color(0xEB18181C);
const Color _kPopoverHover = Color(0x22FFFFFF);

class _DarkPopoverShell extends StatelessWidget {
  const _DarkPopoverShell({
    required this.width,
    required this.title,
    required this.child,
    this.footer,
  });

  final double width;
  final String title;
  final Widget child;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: width,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: _kPopoverBg,
        borderRadius: BorderRadius.circular(SRadii.sheetButton),
        border: Border.all(
          color: Colors.white.withValues(alpha: 0.14),
          width: SHair.md,
        ),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.48),
            blurRadius: 18,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            height: 36,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            alignment: Alignment.centerLeft,
            decoration: BoxDecoration(
              border: Border(
                bottom: BorderSide(
                  color: Colors.white.withValues(alpha: 0.10),
                  width: SHair.md,
                ),
              ),
            ),
            child: Text(
              title,
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: Colors.white.withValues(alpha: 0.72),
                letterSpacing: 0.3,
              ),
            ),
          ),
          child,
          if (footer != null) ...[
            Container(height: SHair.md, color: Colors.white.withValues(alpha: 0.10)),
            footer!,
          ],
        ],
      ),
    );
  }
}

// ============================================================================
// 桌面端倍速弹出菜单
// ============================================================================

class DesktopSpeedPopover extends StatelessWidget {
  const DesktopSpeedPopover({
    super.key,
    required this.currentSpeed,
    required this.onSelected,
  });

  final double currentSpeed;
  final ValueChanged<double> onSelected;

  @override
  Widget build(BuildContext context) {
    final accent = context.sp.accent;
    return _DarkPopoverShell(
      width: 156,
      title: 'Playback speed',
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final speed in speedOptions)
              _PopoverRow(
                label: speed == 1.0 ? 'Normal (1.0x)' : '${speed}x',
                selected: (speed - currentSpeed).abs() < 0.001,
                accent: accent,
                onTap: () => onSelected(speed),
              ),
          ],
        ),
      ),
    );
  }
}

// ============================================================================
// 桌面端字幕 / 音轨弹出菜单
// ============================================================================

class DesktopTrackPopover extends StatelessWidget {
  const DesktopTrackPopover({
    super.key,
    required this.title,
    required this.groups,
    required this.selectedId,
    required this.onSelected,
    this.footerLabel,
    this.footerIcon,
    this.onFooterTap,
  });

  final String title;
  final List<ChoiceGroup> groups;
  final String? selectedId;
  final ValueChanged<String> onSelected;
  final String? footerLabel;
  final IconData? footerIcon;
  final VoidCallback? onFooterTap;

  @override
  Widget build(BuildContext context) {
    final accent = context.sp.accent;
    final rows = <Widget>[];
    for (final group in groups) {
      if (group.choices.isEmpty) continue;
      rows.add(
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
          child: Text(
            group.label.toUpperCase(),
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
              letterSpacing: 0.6,
              color: Colors.white.withValues(alpha: 0.45),
            ),
          ),
        ),
      );
      for (final choice in group.choices) {
        rows.add(
          _PopoverRow(
            icon: iconForChoice(choice.kind),
            label: choice.label,
            selected: choice.id == selectedId,
            accent: accent,
            onTap: () => onSelected(choice.id),
          ),
        );
      }
    }

    return _DarkPopoverShell(
      width: 276,
      title: title,
      footer: footerLabel != null && onFooterTap != null
          ? _PopoverRow(
              icon: footerIcon ?? SGlyphs.textSize,
              label: footerLabel!,
              selected: false,
              accent: accent,
              onTap: onFooterTap!,
            )
          : null,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxHeight: 280),
        child: ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.only(bottom: 4),
          children: rows,
        ),
      ),
    );
  }
}

class _PopoverRow extends StatefulWidget {
  const _PopoverRow({
    this.icon,
    required this.label,
    required this.selected,
    required this.accent,
    required this.onTap,
  });

  final IconData? icon;
  final String label;
  final bool selected;
  final Color accent;
  final VoidCallback onTap;

  @override
  State<_PopoverRow> createState() => _PopoverRowState();
}

class _PopoverRowState extends State<_PopoverRow> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final fg = widget.selected
        ? widget.accent
        : Colors.white.withValues(alpha: 0.92);

    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: widget.onTap,
        child: Container(
          height: 34,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          color: _hovered ? _kPopoverHover : Colors.transparent,
          child: Row(
            children: [
              if (widget.icon != null) ...[
                Icon(widget.icon, size: 15, color: fg),
                const SizedBox(width: 9),
              ],
              Expanded(
                child: Text(
                  widget.label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: widget.selected
                        ? FontWeight.w600
                        : FontWeight.w400,
                    color: fg,
                  ),
                ),
              ),
              if (widget.selected) ...[
                const SizedBox(width: 8),
                Icon(SGlyphs.check, size: 14, color: widget.accent),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

// ============================================================================
// 桌面端右侧播放列表抽屉
// ============================================================================

class DesktopPlaylistDrawer extends StatelessWidget {
  const DesktopPlaylistDrawer({
    super.key,
    required this.videos,
    required this.currentVideoId,
    required this.progressMap,
    required this.onSelect,
    required this.onClose,
  });

  final List<DriveItem> videos;
  final String currentVideoId;
  final Map<String, PlaybackProgress> progressMap;
  final ValueChanged<DriveItem> onSelect;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final accent = context.sp.accent;
    return Container(
      width: 300,
      decoration: BoxDecoration(
        color: _kPopoverBg,
        border: Border(
          left: BorderSide(
            color: Colors.white.withValues(alpha: 0.14),
            width: SHair.md,
          ),
        ),
      ),
      child: Column(
        children: [
          Container(
            height: 48,
            padding: const EdgeInsets.fromLTRB(16, 0, 10, 0),
            decoration: BoxDecoration(
              border: Border(
                bottom: BorderSide(
                  color: Colors.white.withValues(alpha: 0.10),
                  width: SHair.md,
                ),
              ),
            ),
            child: Row(
              children: [
                Icon(SGlyphs.playlist, size: 16, color: accent),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'Playlist (${videos.length})',
                    style: const TextStyle(
                      fontSize: 13.5,
                      fontWeight: FontWeight.w700,
                      color: Colors.white,
                    ),
                  ),
                ),
                MouseRegion(
                  cursor: SystemMouseCursors.click,
                  child: GestureDetector(
                    onTap: onClose,
                    child: Padding(
                      padding: const EdgeInsets.all(6),
                      child: Icon(
                        SGlyphs.close,
                        size: 15,
                        color: Colors.white.withValues(alpha: 0.72),
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(vertical: 6),
              itemCount: videos.length,
              separatorBuilder: (_, _) => Container(
                height: SHair.xs,
                color: Colors.white.withValues(alpha: 0.06),
              ),
              itemBuilder: (context, index) {
                final item = videos[index];
                final active = item.id == currentVideoId;
                final saved = progressMap[item.id];
                final resumable = saved != null && !saved.isFinished;

                String? meta;
                if (active) {
                  meta = 'Now playing';
                } else if (resumable) {
                  final at = Duration(
                    milliseconds: (saved.positionSeconds * 1000).round(),
                  );
                  meta = 'Resume ${formatDuration(at)}';
                } else if (item.size != null) {
                  meta = formatFileSize(item.size);
                }

                return _PlaylistRow(
                  index: index + 1,
                  title: item.name,
                  meta: meta,
                  active: active,
                  accent: accent,
                  onTap: () => onSelect(item),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _PlaylistRow extends StatefulWidget {
  const _PlaylistRow({
    required this.index,
    required this.title,
    required this.meta,
    required this.active,
    required this.accent,
    required this.onTap,
  });

  final int index;
  final String title;
  final String? meta;
  final bool active;
  final Color accent;
  final VoidCallback onTap;

  @override
  State<_PlaylistRow> createState() => _PlaylistRowState();
}

class _PlaylistRowState extends State<_PlaylistRow> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: widget.onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          color: widget.active
              ? widget.accent.withValues(alpha: 0.18)
              : _hovered
              ? _kPopoverHover
              : Colors.transparent,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SizedBox(
                width: 24,
                child: widget.active
                    ? Icon(SGlyphs.play, size: 13, color: widget.accent)
                    : Text(
                        '${widget.index}',
                        style: TextStyle(
                          fontSize: 12,
                          color: Colors.white.withValues(alpha: 0.45),
                          fontFeatures: AppTheme.tabularFigures,
                        ),
                      ),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      widget.title,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: widget.active
                            ? FontWeight.w600
                            : FontWeight.w400,
                        color: widget.active
                            ? widget.accent
                            : Colors.white.withValues(alpha: 0.92),
                        height: 1.3,
                      ),
                    ),
                    if (widget.meta != null) ...[
                      const SizedBox(height: 3),
                      Text(
                        widget.meta!,
                        style: TextStyle(
                          fontSize: 11,
                          color: widget.active
                              ? widget.accent.withValues(alpha: 0.9)
                              : Colors.white.withValues(alpha: 0.5),
                          fontFeatures: AppTheme.tabularFigures,
                        ),
                      ),
                    ],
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
