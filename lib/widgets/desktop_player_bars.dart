/// [INPUT]: depends on Player from media_kit, DesktopPlayerUiState, DriveItem, and desktop_player_hud.dart primitives
/// [OUTPUT]: provides DesktopActivePopover, DesktopPlayerTopBar, and DesktopPlayerBottomBar
/// [POS]: widgets/ desktop player translucent header and bottom transport bars consumed by DesktopPlayerControls
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:media_kit/media_kit.dart';

import '../core/models/drive_item.dart';
import '../core/theme/app_theme.dart';
import '../core/theme/smartisan_kit.dart';
import '../pages/player/desktop_player_popovers.dart';
import '../pages/player/subtitle_choices.dart';
import 'desktop_player_hud.dart';

// ============================================================================
// 桌面端控制栏弹出面板枚举与顶/底栏组件
// ============================================================================

/// 桌面播放控制栏当前展开的锚定浮层菜单类型。
enum DesktopActivePopover { none, speed, subtitle, audio }

/// 桌面播放器顶部栏：返回按钮、文件名、剧集计数与播放列表开关。
class DesktopPlayerTopBar extends StatelessWidget {
  const DesktopPlayerTopBar({
    super.key,
    required this.title,
    required this.currentIndex,
    required this.totalCount,
    required this.playlistOpen,
    required this.onBack,
    this.onTogglePlaylist,
  });

  final String title;
  final int currentIndex;
  final int totalCount;
  final bool playlistOpen;
  final VoidCallback onBack;
  final VoidCallback? onTogglePlaylist;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 10, 16, 20),
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [
            Colors.black.withValues(alpha: 0.72),
            Colors.transparent,
          ],
        ),
      ),
      child: Row(
        children: [
          DesktopPlayerBarIconButton(
            icon: SGlyphs.arrowLeft,
            tooltip: 'Back (Esc)',
            onTap: onBack,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 14.5,
                fontWeight: FontWeight.w600,
                shadows: [Shadow(blurRadius: 8, color: Colors.black54)],
              ),
            ),
          ),
          if (totalCount > 1 && currentIndex >= 0) ...[
            const SizedBox(width: 10),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.14),
                borderRadius: BorderRadius.circular(SRadii.pill),
              ),
              child: Text(
                '${currentIndex + 1} / $totalCount',
                style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                  color: Colors.white,
                  fontFeatures: AppTheme.tabularFigures,
                ),
              ),
            ),
          ],
          if (onTogglePlaylist != null) ...[
            const SizedBox(width: 8),
            DesktopPlayerBarIconButton(
              icon: SGlyphs.playlist,
              tooltip: 'Playlist',
              active: playlistOpen,
              onTap: onTogglePlaylist!,
            ),
          ],
        ],
      ),
    );
  }
}

/// 桌面播放器底部控制栏：悬停预览进度条、播放/上下集、内联音量、倍速/字幕/音轨/全屏。
class DesktopPlayerBottomBar extends StatelessWidget {
  const DesktopPlayerBottomBar({
    super.key,
    required this.player,
    required this.ui,
    required this.fullscreen,
    required this.activePopover,
    required this.playlistOpen,
    required this.onInteract,
    required this.onSelectVideo,
    required this.onToggleMute,
    required this.onTogglePopover,
    required this.onTogglePlaylist,
    required this.onToggleFullscreen,
  });

  final Player player;
  final DesktopPlayerUiState ui;
  final bool fullscreen;
  final DesktopActivePopover activePopover;
  final bool playlistOpen;
  final VoidCallback onInteract;
  final ValueChanged<DriveItem> onSelectVideo;
  final VoidCallback onToggleMute;
  final ValueChanged<DesktopActivePopover> onTogglePopover;
  final VoidCallback onTogglePlaylist;
  final VoidCallback onToggleFullscreen;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final hasSubActive =
        ui.selectedSubtitleId != null &&
        ui.selectedSubtitleId != subtitleOffId;
    final hasMultipleAudio =
        ui.audioGroups.isNotEmpty && ui.audioGroups.first.choices.length > 1;
    final hasPlaylist = ui.playableSiblings.length > 1;

    return Container(
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Colors.transparent, Color(0xDB000000)],
        ),
      ),
      padding: const EdgeInsets.fromLTRB(16, 26, 16, 10),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          DesktopSeekBar(player: player, onInteract: onInteract),
          const SizedBox(height: 6),
          Row(
            children: [
              StreamBuilder<bool>(
                stream: player.stream.playing,
                initialData: player.state.playing,
                builder: (context, snap) {
                  final playing = snap.data ?? false;
                  return DesktopPlayerBarIconButton(
                    icon: playing ? SGlyphs.pause : SGlyphs.play,
                    tooltip: playing ? 'Pause (Space)' : 'Play (Space)',
                    size: 20,
                    onTap: () {
                      onInteract();
                      unawaited(player.playOrPause());
                    },
                  );
                },
              ),
              if (hasPlaylist) ...[
                DesktopPlayerBarIconButton(
                  icon: SGlyphs.skipPrevious,
                  tooltip: 'Previous video',
                  onTap: ui.hasPrevious
                      ? () => onSelectVideo(ui.previousVideo!)
                      : null,
                ),
                DesktopPlayerBarIconButton(
                  icon: SGlyphs.skipNext,
                  tooltip: 'Next video',
                  onTap: ui.hasNext ? () => onSelectVideo(ui.nextVideo!) : null,
                ),
              ],
              const SizedBox(width: 4),
              DesktopInlineVolumeControl(
                player: player,
                onInteract: onInteract,
                onToggleMute: onToggleMute,
              ),
              const SizedBox(width: 10),
              DesktopPlayerTimeLabel(player: player),
              const Spacer(),
              DesktopSpeedTextButton(
                speed: ui.speed,
                active: activePopover == DesktopActivePopover.speed,
                accent: p.accent,
                onTap: () => onTogglePopover(DesktopActivePopover.speed),
              ),
              const SizedBox(width: 4),
              DesktopPlayerBarIconButton(
                icon: SGlyphs.subtitles,
                tooltip: 'Subtitles (C)',
                active: activePopover == DesktopActivePopover.subtitle,
                showDot: hasSubActive,
                onTap: () => onTogglePopover(DesktopActivePopover.subtitle),
              ),
              if (hasMultipleAudio)
                DesktopPlayerBarIconButton(
                  icon: SGlyphs.headphones,
                  tooltip: 'Audio track',
                  active: activePopover == DesktopActivePopover.audio,
                  onTap: () => onTogglePopover(DesktopActivePopover.audio),
                ),
              if (hasPlaylist)
                DesktopPlayerBarIconButton(
                  icon: SGlyphs.playlist,
                  tooltip: 'Playlist',
                  active: playlistOpen,
                  onTap: onTogglePlaylist,
                ),
              DesktopPlayerBarIconButton(
                icon: fullscreen ? SGlyphs.fullscreenExit : SGlyphs.fullscreen,
                tooltip: fullscreen ? 'Exit fullscreen (F)' : 'Fullscreen (F)',
                onTap: () {
                  onInteract();
                  onToggleFullscreen();
                },
              ),
            ],
          ),
        ],
      ),
    );
  }
}
