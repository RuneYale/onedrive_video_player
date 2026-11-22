/// [INPUT]: depends on DriveItem model and Player/AudioTrack/SubtitleTrack from media_kit
/// [OUTPUT]: provides seek/speed/track pure helpers plus resolveSubtitleTrack and seekAndPlayWithTimeout
/// [POS]: pages/player/ shared playback logic and track resolution extracted from PlayerPage for testability and clarity
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/services.dart';
import 'package:media_kit/media_kit.dart';

import '../../core/errors/app_failure.dart';
import '../../core/models/drive_item.dart';
import '../../core/services/subtitle_service.dart';
import 'subtitle_choices.dart';

// ============================================================================
// 播放器纯计算与轨道过滤工具
// ============================================================================

/// 将目标跳转时间裁剪到 `[Duration.zero, duration]`（未知总时长时仅保证非负）。
Duration clampSeekPosition(Duration target, Duration duration) {
  if (target < Duration.zero) return Duration.zero;
  if (duration > Duration.zero && target > duration) return duration;
  return target;
}

/// 在有序倍速档位表中按步长方向步进一档。
double stepPlaybackSpeed(
  double currentSpeed,
  int direction,
  List<double> options,
) {
  if (options.isEmpty) return currentSpeed;
  var idx = options.indexWhere((s) => (s - currentSpeed).abs() < 0.001);
  if (idx < 0) {
    idx = options.indexOf(1.0);
    if (idx < 0) idx = 0;
  }
  final nextIdx = (idx + direction).clamp(0, options.length - 1);
  return options[nextIdx];
}

/// 从目录条目中过滤可播放视频列表（用于下一集/上一集与播放列表抽屉）。
List<DriveItem> filterPlayableVideos(List<DriveItem> items) => [
  for (final item in items)
    if (item.isVideo) item,
];

/// 过滤 libmpv 占位符音轨（`auto` / `no`），保留真实可选音轨。
List<AudioTrack> filterSelectableAudioTracks(List<AudioTrack> tracks) =>
    tracks.where((t) => t.id != 'auto' && t.id != 'no').toList();

/// 按条件从任意序列中查找首条匹配项；未命中返回 `null`。
T? findByTest<T>(Iterable<T> items, bool Function(T) test) {
  for (final item in items) {
    if (test(item)) return item;
  }
  return null;
}

/// 按 OneDrive itemId 在外挂字幕列表中查找对应条目。
DriveItem? resolveExternalSubtitleItem(
  List<DriveItem> externalSubs,
  String itemId,
) => findByTest(externalSubs, (s) => s.id == itemId);

/// 将稳定字幕选择 ID 解析为具体的 `SubtitleTrack`（必要时异步拉取外挂字幕临时链接）。
Future<SubtitleTrack> resolveSubtitleTrack(
  String choiceId, {
  required List<SubtitleTrack> embeddedTracks,
  required List<DriveItem> externalSubs,
  required Future<String> Function(String itemId) fetchDownloadUrl,
}) async {
  if (choiceId == subtitleOffId) return SubtitleTrack.no();
  if (choiceId == subtitleAutoId) return SubtitleTrack.auto();

  if (choiceId.startsWith('embedded:')) {
    final target = choiceId.substring('embedded:'.length);
    final track = findByTest(embeddedTracks, (t) => t.id == target);
    if (track == null) {
      throw const PlaybackFailure(
        message: 'That subtitle track is no longer available.',
      );
    }
    return track;
  }

  if (choiceId.startsWith('external:')) {
    final targetId = choiceId.substring('external:'.length);
    final item = resolveExternalSubtitleItem(externalSubs, targetId);
    if (item == null) {
      throw const PlaybackFailure(
        message: 'That subtitle file is no longer available.',
      );
    }
    final url = await fetchDownloadUrl(item.id);
    return SubtitleTrack.uri(url, title: item.name);
  }

  throw const PlaybackFailure(message: 'Unsupported subtitle selection.');
}

/// 等待时长就绪后精准跳转至 [target] 并恢复播放与倍速（供断点续播与失效链接恢复复用）。
Future<bool> seekAndPlayWithTimeout(
  Player player,
  Duration target, {
  required double speed,
  required bool Function() isCancelled,
  Duration seekTimeout = const Duration(seconds: 5),
}) async {
  if (isCancelled()) return false;
  if (target > Duration.zero && player.state.duration <= Duration.zero) {
    try {
      await player.stream.duration
          .firstWhere((d) => d > Duration.zero)
          .timeout(const Duration(seconds: 4));
    } catch (_) {
      // 超时仍尝试直接定位播放。
    }
    if (isCancelled()) return false;
  }

  if (target > Duration.zero) {
    await player.seek(target);
    const tolerance = Duration(seconds: 2);
    try {
      await player.stream.position
          .firstWhere((p) => (p - target).abs() <= tolerance)
          .timeout(seekTimeout);
    } catch (_) {
      // 定位超时后继续起播，避免界面一直卡在等待。
    }
    if (isCancelled()) return false;
  }

  await player.play();
  if ((speed - 1.0).abs() >= 0.001) {
    await player.setRate(speed);
  }
  return !isCancelled();
}

/// 校验指定字幕 ID 是否存在于当前字幕分组列表内。
bool containsChoiceId(List<ChoiceGroup> groups, String id) {
  for (final group in groups) {
    for (final choice in group.choices) {
      if (choice.id == id) return true;
    }
  }
  return false;
}

/// 解析打开视频时应当自动应用的字幕选择（优先用户上次记录，其次自动同名外挂字幕）。
Future<({String id, bool persist})?> pickInitialSubtitleChoice({
  required String? savedId,
  required DriveItem video,
  required List<DriveItem> externalSubs,
  required SubtitleMatcher matcher,
  required List<SubtitleTrack> Function() readEmbeddedTracks,
  required Future<void> Function() waitForEmbeddedTracks,
  required List<ChoiceGroup> Function() buildGroups,
}) async {
  if (savedId == null) {
    final auto = matcher.pickForAutoLoad(video, externalSubs);
    if (auto == null) return null;
    return (id: externalChoiceId(auto.id), persist: false);
  }
  if (savedId.startsWith('embedded:') && readEmbeddedTracks().isEmpty) {
    await waitForEmbeddedTracks();
  }
  if (isSubtitleChoiceId(savedId) && containsChoiceId(buildGroups(), savedId)) {
    return (id: savedId, persist: true);
  }
  return null;
}

/// 播放器键盘快捷键语义动作。
enum PlayerShortcutAction {
  togglePlayPause,
  seekBackward5,
  seekForward5,
  seekBackward10,
  seekForward10,
  volumeUp,
  volumeDown,
  toggleMute,
  toggleFullscreen,
  openSubtitles,
  speedDown,
  speedUp,
}

/// 将桌面快捷键映射为标准播放器动作，未命中时返回 `null`。
PlayerShortcutAction? mapPlayerShortcutKey(LogicalKeyboardKey key) => switch (key) {
  LogicalKeyboardKey.space ||
  LogicalKeyboardKey.keyK => PlayerShortcutAction.togglePlayPause,
  LogicalKeyboardKey.arrowLeft => PlayerShortcutAction.seekBackward5,
  LogicalKeyboardKey.arrowRight => PlayerShortcutAction.seekForward5,
  LogicalKeyboardKey.keyJ => PlayerShortcutAction.seekBackward10,
  LogicalKeyboardKey.keyL => PlayerShortcutAction.seekForward10,
  LogicalKeyboardKey.arrowUp => PlayerShortcutAction.volumeUp,
  LogicalKeyboardKey.arrowDown => PlayerShortcutAction.volumeDown,
  LogicalKeyboardKey.keyM => PlayerShortcutAction.toggleMute,
  LogicalKeyboardKey.keyF => PlayerShortcutAction.toggleFullscreen,
  LogicalKeyboardKey.keyC => PlayerShortcutAction.openSubtitles,
  LogicalKeyboardKey.bracketLeft => PlayerShortcutAction.speedDown,
  LogicalKeyboardKey.bracketRight => PlayerShortcutAction.speedUp,
  _ => null,
};
