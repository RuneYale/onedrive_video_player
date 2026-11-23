/// [INPUT]: depends on Player/Video from media_kit, AppLayout, DesktopWindowService, desktopVideoControlsBuilder, subtitleVideoControlsBuilder, player_gesture_helpers, and player_playback_utils
/// [OUTPUT]: provides PlayerPage adaptive streaming video player with resume, stream-URL recovery, subtitle/audio switching, and desktop/mobile controls
/// [POS]: pages/ media playback orchestrator hosting Video surface and platform-tailored controls
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:media_kit/media_kit.dart';
import 'package:media_kit_video/media_kit_video.dart';
import 'package:media_kit_video/media_kit_video_controls/media_kit_video_controls.dart'
    as mk;

import '../core/errors/app_failure.dart';
import '../core/layout/app_layout.dart';
import '../core/models/drive_item.dart';
import '../core/services/desktop_window_service.dart';
import '../core/services/playback_progress_service.dart';
import '../core/services/subtitle_preference_service.dart';
import '../core/services/subtitle_service.dart';
import '../core/theme/app_theme.dart';
import '../core/theme/smartisan_kit.dart';
import '../core/utils/format.dart';
import '../core/widgets/states.dart';
import '../providers/drive_provider.dart';
import '../providers/playback_provider.dart';
import '../providers/subtitle_style_provider.dart';
import '../widgets/desktop_player_controls.dart';
import '../widgets/player_gesture_overlay.dart';
import '../widgets/speed_picker.dart';
import '../widgets/subtitle_controls.dart';
import '../widgets/subtitle_style_editor.dart';
import 'player/choice_dialog.dart';
import 'player/desktop_player_popovers.dart';
import 'player/player_chrome.dart';
import 'player/player_gesture_helpers.dart';
import 'player/player_mpv_helpers.dart';
import 'player/player_playback_utils.dart';
import 'player/subtitle_choices.dart';

/// 自适应视频播放页：桌面端挂载悬浮控制栏与播放列表，移动端挂载同步顶底栏、原生手势层与锁屏保护。
class PlayerPage extends ConsumerStatefulWidget {
  const PlayerPage({required this.video, required this.siblings, super.key});

  final DriveItem video;
  final List<DriveItem> siblings;

  @override
  ConsumerState<PlayerPage> createState() => _PlayerPageState();
}

class _PlayerPageState extends ConsumerState<PlayerPage> {
  static const _progressInterval = Duration(seconds: 30);

  late final PlaybackProgressService _progress = ref.read(
    playbackProgressServiceProvider,
  );
  late final SubtitlePreferenceService _subtitlePref = ref.read(
    subtitlePreferenceServiceProvider,
  );
  final SubtitleMatcher _matcher = const SubtitleMatcher();
  final GlobalKey<VideoState> _videoKey = GlobalKey<VideoState>();

  late final Player _player = Player(
    configuration: PlayerConfiguration(
      title: 'OneDrive Video Player',
      libass: defaultTargetPlatform != TargetPlatform.android,
    ),
  );
  late final VideoController _controller = VideoController(_player);

  BrightnessHelper? _brightnessHelper;
  VolumeHelper? _volumeHelper;

  late DriveItem _currentVideo = widget.video;
  late List<DriveItem> _folderItems = List<DriveItem>.of(widget.siblings);
  late List<DriveItem> _playableSiblings = filterPlayableVideos(_folderItems);
  late final DesktopPlayerUiState _desktopUi = DesktopPlayerUiState(
    video: widget.video,
    playableSiblings: _playableSiblings,
    progressMap: ref.read(playbackProgressProvider),
  );

  PlaybackProgress? _savedProgress;
  List<DriveItem> _externalSubs = [];

  bool _loading = true;
  AppFailure? _error;
  String? _selectedSubtitleId;
  bool _locked = false;
  double _speed = 1.0;
  double _lastNonZeroVolume = 100.0;
  int _openGen = 0;

  Tracks _tracks = const Tracks();
  Track _currentTrack = const Track();

  Duration _lastSaved = Duration.zero;
  Duration _lastPosition = Duration.zero;
  bool _wantsResume = false;
  bool _resumeSeekDone = false;
  bool _hasOpenedOnce = false;
  bool _urlRefreshAttempted = false;
  bool _completed = false;
  bool _disposed = false;
  final List<StreamSubscription<Object?>> _subs = [];

  @override
  void initState() {
    super.initState();
    final (brightness, volume) = createPlatformGestureHelpers();
    _brightnessHelper = brightness;
    _volumeHelper = volume;

    if (DesktopWindowService.instance.isSupported) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!_disposed && mounted) {
          DesktopWindowService.instance.setPlayerChrome(
            active: true,
            title: _currentVideo.name,
            owner: this,
          );
        }
      });
    }
    ref.listenManual(subtitleStyleProvider, (previous, next) {
      if (_disposed) return;
      unawaited(
        applySubtitleStyleToMpv(_player, next, isDisposed: () => _disposed),
      );
    });
    ref.listenManual(playbackProgressProvider, (previous, next) {
      if (_disposed) return;
      _desktopUi.update(progressMap: next);
    });
    _syncDesktopChoices();
    unawaited(_open());
  }

  void _syncDesktopChoices() {
    _desktopUi.update(
      video: _currentVideo,
      playableSiblings: _playableSiblings,
      speed: _speed,
      selectedSubtitleId: _selectedSubtitleId,
      clearSelectedSubtitle: _selectedSubtitleId == null,
      subtitleGroups: _subtitleGroups,
      audioGroups: buildAudioChoices([
        for (final t in _audioTracks)
          (id: t.id, title: t.title, language: t.language),
      ]),
      selectedAudioId: audioChoiceId(_currentTrack.audio.id),
    );
  }

  void _ensurePlayerSubscriptions() {
    if (_subs.isNotEmpty) return;
    _tracks = _player.state.tracks;
    _currentTrack = _player.state.track;
    _subs.addAll([
      _player.stream.position.listen(_onPosition),
      _player.stream.playing.listen((playing) {
        if (!playing) _saveProgress();
      }),
      _player.stream.volume.listen((v) {
        if (v > 0) _lastNonZeroVolume = v;
      }),
      _player.stream.duration.listen(_onDuration),
      _player.stream.completed.listen(_onCompleted),
      _player.stream.tracks.listen((t) {
        if (!mounted) return;
        setState(() => _tracks = t);
        _syncDesktopChoices();
      }),
      _player.stream.track.listen((t) {
        if (!mounted) return;
        setState(() => _currentTrack = t);
        _syncDesktopChoices();
      }),
      _player.stream.error.listen(_onPlayerError),
    ]);
  }

  Future<void> _open() async {
    final gen = ++_openGen;
    _hasOpenedOnce = false;
    _urlRefreshAttempted = false;
    try {
      _savedProgress = await _progress.get(_currentVideo.id);
      if (!mounted || _disposed || gen != _openGen) return;
      if (_savedProgress != null && _savedProgress!.isFinished) {
        await _progress.clear(_currentVideo.id);
        _savedProgress = null;
      }

      if (_folderItems.isEmpty && _currentVideo.parentId != null) {
        try {
          final children = await ref
              .read(graphServiceProvider)
              .listChildren(_currentVideo.parentId!);
          if (!mounted || _disposed || gen != _openGen) return;
          _folderItems = children;
          _playableSiblings = filterPlayableVideos(children);
        } catch (_) {
          // 最近播放入口允许邻近目录拉取失败，继续播放当前视频。
        }
      }
      _externalSubs = _matcher.match(_currentVideo, _folderItems);

      final url = await ref
          .read(graphServiceProvider)
          .getDownloadUrl(_currentVideo.id);
      if (!mounted || _disposed || gen != _openGen) return;

      _ensurePlayerSubscriptions();

      await configureDesktopMpvDefaults(_player, isDisposed: () => _disposed);
      await applySubtitleStyleToMpv(
        _player,
        ref.read(subtitleStyleProvider),
        isDisposed: () => _disposed,
      );

      await _player.open(Media(url), play: false);
      if (!mounted || _disposed || gen != _openGen) return;
      _hasOpenedOnce = true;

      if (_savedProgress != null) {
        _wantsResume = true;
        _resumeSeekDone = false;
        if (_player.state.duration > Duration.zero) {
          unawaited(_seekToSavedAndPlay());
        }
      } else {
        await _player.play();
        if ((_speed - 1.0).abs() >= 0.001) await _player.setRate(_speed);
      }

      if (mounted) {
        setState(() => _loading = false);
        _syncDesktopChoices();
      }
      if (mounted) unawaited(_applySavedSubtitle());
    } catch (e) {
      if (mounted && gen == _openGen) {
        setState(() {
          _error = AppFailure.from(e);
          _loading = false;
        });
      }
    }
  }

  void _onPlayerError(String error) {
    if (!mounted || _disposed || error.isEmpty) return;
    // OneDrive 预签名流媒体链接有时效，播放中途失效时自动重取一次直链并无缝续播。
    if (_hasOpenedOnce && !_urlRefreshAttempted) {
      _urlRefreshAttempted = true;
      unawaited(_recoverExpiredStream(error));
      return;
    }
    setState(() {
      _error = PlaybackFailure(detail: error);
      _loading = false;
    });
  }

  Future<void> _recoverExpiredStream(String originalError) async {
    final gen = _openGen;
    final resumeAt = _player.state.position > Duration.zero
        ? _player.state.position
        : _lastPosition;
    _wantsResume = false;
    _resumeSeekDone = true;
    _flash('Refreshing stream link…');
    try {
      final freshUrl = await ref
          .read(graphServiceProvider)
          .getDownloadUrl(_currentVideo.id);
      if (!mounted || _disposed || gen != _openGen) return;

      await _player.open(Media(freshUrl), play: false);
      final ok = await seekAndPlayWithTimeout(
        _player,
        resumeAt > const Duration(seconds: 1) ? resumeAt : Duration.zero,
        speed: _speed,
        isCancelled: () => !mounted || _disposed || gen != _openGen,
      );
      if (!ok) return;

      if (_selectedSubtitleId != null) {
        await _applySubtitleId(
          _selectedSubtitleId!,
          silent: true,
          persist: false,
        );
      }
    } catch (_) {
      if (mounted && !_disposed && gen == _openGen) {
        setState(() {
          _error = PlaybackFailure(detail: originalError);
          _loading = false;
        });
      }
    }
  }

  /// 切换到同目录下的另一个视频（上一集/下一集/播放列表点选）。
  void _switchVideo(DriveItem next) {
    if (next.id == _currentVideo.id) return;
    _saveProgress();
    if (DesktopWindowService.instance.isSupported) {
      DesktopWindowService.instance.setPlayerChrome(
        active: true,
        title: next.name,
        owner: this,
      );
    }
    setState(() {
      _currentVideo = next;
      _loading = true;
      _error = null;
      _selectedSubtitleId = null;
      _tracks = const Tracks();
      _currentTrack = const Track();
      _savedProgress = null;
      _externalSubs = [];
      _lastSaved = Duration.zero;
      _lastPosition = Duration.zero;
      _wantsResume = false;
      _resumeSeekDone = false;
      _completed = false;
    });
    _syncDesktopChoices();
    unawaited(_open());
  }

  void _retry() {
    setState(() {
      _error = null;
      _loading = true;
    });
    unawaited(_open());
  }

  void _onPosition(Duration position) {
    if (position > Duration.zero) _lastPosition = position;
    if ((position - _lastSaved).abs() < _progressInterval) return;
    _lastSaved = position;
    _saveProgress();
  }

  void _saveProgress() {
    final position = _player.state.position;
    if (_completed || position <= const Duration(seconds: 3)) return;
    unawaited(
      _progress.save(
        _currentVideo.id,
        position,
        _player.state.duration,
        name: _currentVideo.name,
        thumbnailUrl: _currentVideo.thumbnailUrl,
        size: _currentVideo.size,
        parentId: _currentVideo.parentId,
      ),
    );
  }

  void _onDuration(Duration duration) {
    if (_wantsResume && !_resumeSeekDone && duration > Duration.zero) {
      unawaited(_seekToSavedAndPlay());
    }
  }

  Future<void> _seekToSavedAndPlay() async {
    if (_resumeSeekDone) return;
    _resumeSeekDone = true;

    final saved = _savedProgress;
    final target = saved == null
        ? Duration.zero
        : Duration(seconds: saved.positionSeconds.round());
    final gen = _openGen;
    final ok = await seekAndPlayWithTimeout(
      _player,
      target,
      speed: _speed,
      isCancelled: () => _disposed || !mounted || gen != _openGen,
    );
    if (ok && target > Duration.zero && mounted) {
      _flash('Resumed from ${formatDuration(target)}');
    }
  }

  void _onCompleted(bool completed) {
    if (!completed) return;
    _completed = true;
    unawaited(_progress.clear(_currentVideo.id));
  }

  // ============================================================================
  // 字幕与音轨控制
  // ============================================================================

  List<ChoiceGroup> get _subtitleGroups => buildSubtitleChoices(
    embedded: [
      for (final t in _tracks.subtitle)
        (id: t.id, title: t.title, language: t.language),
    ],
    external: _externalSubs,
  );

  Future<void> _applySubtitleId(
    String id, {
    bool silent = false,
    bool persist = true,
  }) async {
    try {
      final track = await resolveSubtitleTrack(
        id,
        embeddedTracks: _tracks.subtitle,
        externalSubs: _externalSubs,
        fetchDownloadUrl: (itemId) =>
            ref.read(graphServiceProvider).getDownloadUrl(itemId),
      );
      await _player.setSubtitleTrack(track);
      if (!mounted) return;
      setState(() => _selectedSubtitleId = id);
      _syncDesktopChoices();
      if (persist) unawaited(_subtitlePref.save(_currentVideo.id, id));
    } catch (_) {
      if (!mounted || silent) return;
      _flash('Could not load subtitle');
    }
  }

  Future<void> _applySavedSubtitle() async {
    final savedId = await _subtitlePref.get(_currentVideo.id);
    if (!mounted || _disposed || _selectedSubtitleId != null) return;
    final picked = await pickInitialSubtitleChoice(
      savedId: savedId,
      video: _currentVideo,
      externalSubs: _externalSubs,
      matcher: _matcher,
      readEmbeddedTracks: () => _tracks.subtitle,
      waitForEmbeddedTracks: () async {
        try {
          await _player.stream.tracks
              .firstWhere((t) => t.subtitle.isNotEmpty)
              .timeout(const Duration(seconds: 5));
        } catch (_) {}
      },
      buildGroups: () => _subtitleGroups,
    );
    if (picked == null || !mounted || _disposed || _selectedSubtitleId != null) {
      return;
    }
    await _applySubtitleId(picked.id, silent: true, persist: picked.persist);
  }

  // ============================================================================
  // 倍速与生命周期销毁
  // ============================================================================

  void _setSpeed(double speed) {
    unawaited(_player.setRate(speed));
    setState(() => _speed = speed);
    _syncDesktopChoices();
  }

  void _stepSpeed(int direction) {
    final nextSpeed = stepPlaybackSpeed(_speed, direction, speedOptions);
    _setSpeed(nextSpeed);
    _flash('Speed ${nextSpeed == 1.0 ? 'Normal' : '${nextSpeed}x'}');
  }

  @override
  void dispose() {
    _disposed = true;
    _saveProgress();

    final windowService = DesktopWindowService.instance;
    if (windowService.isSupported) {
      if (windowService.state.isFullscreen) {
        unawaited(windowService.exitFullscreen());
      }
      WidgetsBinding.instance.addPostFrameCallback((_) {
        windowService.setPlayerChrome(active: false, owner: this);
      });
    }

    for (final sub in _subs) {
      unawaited(sub.cancel());
    }
    _desktopUi.dispose();
    unawaited(_player.dispose());
    super.dispose();
  }

  // ============================================================================
  // 界面构建（桌面端与移动端分支）
  // ============================================================================

  @override
  Widget build(BuildContext context) {
    final subtitleStyle = ref.watch(subtitleStyleProvider);
    final isDesktop = AppLayout.useDesktopPlayer(context);
    final windowService = DesktopWindowService.instance;

    Widget body;
    if (_error != null) {
      body = ErrorState(
        message: _error!.message,
        detail: _error!.detail,
        onRetry: _retry,
      );
    } else if (_loading) {
      body = const LoadingState(label: 'Opening video…');
    } else {
      final VideoControlsBuilder controlsBuilder;
      if (isDesktop) {
        controlsBuilder = desktopVideoControlsBuilder(
          uiState: _desktopUi,
          onClose: () => Navigator.of(context).pop(),
          onSelectVideo: _switchVideo,
          onSelectSpeed: _setSpeed,
          onSelectSubtitle: (id) => unawaited(_applySubtitleId(id)),
          onSelectAudio: (id) {
            if (id.startsWith('audio:')) {
              unawaited(_applyAudioTrackId(id.substring('audio:'.length)));
            }
          },
          onOpenSubtitleAppearance: () => unawaited(
            showSubtitleStyleEditor(context).whenComplete(() {
              if (!_disposed) _desktopUi.requestControlsFocus();
            }),
          ),
          onSeekBy: _seekBy,
          onNudgeVolume: _nudgeVolume,
          onToggleMute: _toggleMute,
          onStepSpeed: _stepSpeed,
          isLoadingOrError: () => _loading || _error != null,
        );
      } else {
        controlsBuilder = _locked
            ? (_) => const SizedBox.shrink()
            : subtitleVideoControlsBuilder(
                title: _currentVideo.name,
                onClose: () => Navigator.of(context).pop(),
                onSubtitleTap: () => unawaited(_showSubtitlePicker()),
                onSpeedTap: () => unawaited(
                  showSpeedPicker(
                    context,
                    currentSpeed: _speed,
                    onSelected: _setSpeed,
                  ),
                ),
                onAudioTap: _audioTracks.length > 1
                    ? () => unawaited(_showAudioPicker())
                    : null,
                onLockTap: () => setState(() => _locked = true),
                locked: _locked,
              );
      }

      body = Stack(
        children: [
          Positioned.fill(
            child: Video(
              key: _videoKey,
              controller: _controller,
              fill: AppTheme.playerSurface,
              filterQuality: FilterQuality.medium,
              controls: controlsBuilder,
              subtitleViewConfiguration: buildSubtitleViewConfig(subtitleStyle),
              onEnterFullscreen: windowService.isSupported
                  ? () => windowService.enterFullscreen()
                  : defaultEnterNativeFullscreen,
              onExitFullscreen: windowService.isSupported
                  ? () async {
                      await windowService.exitFullscreen();
                      if (!_disposed) _desktopUi.requestControlsFocus();
                    }
                  : defaultExitNativeFullscreen,
            ),
          ),
          if (!isDesktop && !_locked)
            Positioned.fill(
              child: PlayerGestureOverlay(
                player: _player,
                brightnessHelper: _brightnessHelper,
                volumeHelper: _volumeHelper,
              ),
            ),
          if (!isDesktop && _locked)
            Positioned.fill(
              child: PlayerLockOverlay(
                onUnlock: () => setState(() => _locked = false),
              ),
            ),
          if (!isDesktop && !_locked && _speed != 1.0)
            Positioned(
              bottom: 122,
              right: 16,
              child: PlayerSpeedBadge(speed: _speed),
            ),
        ],
      );
    }

    return PopScope(
      child: Scaffold(
        backgroundColor: AppTheme.playerSurface,
        body: Focus(
          autofocus: !isDesktop || _loading || _error != null,
          onKeyEvent: _onKeyEvent,
          child: Stack(
            children: [
              body,
              // 仅加载与错误态显示外层顶栏；起播后由各平台控制层自行托管并自动隐藏顶栏。
              if (_loading || _error != null)
                Positioned(
                  top: 0,
                  left: 0,
                  right: 0,
                  child: PlayerTopBar(
                    title: _currentVideo.name,
                    onClose: () => Navigator.of(context).pop(),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  List<AudioTrack> get _audioTracks =>
      filterSelectableAudioTracks(_tracks.audio);

  // ============================================================================
  // 键盘快捷键与静音/进度控制
  // ============================================================================

  KeyEventResult _onKeyEvent(FocusNode node, KeyEvent event) {
    if (event is! KeyDownEvent) return KeyEventResult.ignored;
    final key = event.logicalKey;

    if (key == LogicalKeyboardKey.escape) {
      if (_videoKey.currentState?.isFullscreen() ?? false) {
        unawaited(_videoKey.currentState?.exitFullscreen());
      } else {
        Navigator.of(context).pop();
      }
      return KeyEventResult.handled;
    }
    if (_loading || _error != null) return KeyEventResult.ignored;

    final action = mapPlayerShortcutKey(key);
    if (action == null) return KeyEventResult.ignored;
    switch (action) {
      case PlayerShortcutAction.togglePlayPause:
        unawaited(_player.playOrPause());
      case PlayerShortcutAction.seekBackward5:
        _seekBy(const Duration(seconds: -5));
      case PlayerShortcutAction.seekForward5:
        _seekBy(const Duration(seconds: 5));
      case PlayerShortcutAction.seekBackward10:
        _seekBy(const Duration(seconds: -10));
      case PlayerShortcutAction.seekForward10:
        _seekBy(const Duration(seconds: 10));
      case PlayerShortcutAction.volumeUp:
        _nudgeVolume(5);
      case PlayerShortcutAction.volumeDown:
        _nudgeVolume(-5);
      case PlayerShortcutAction.toggleMute:
        _toggleMute();
      case PlayerShortcutAction.toggleFullscreen:
        _togglePlayerFullscreen();
      case PlayerShortcutAction.openSubtitles:
        unawaited(_showSubtitlePicker());
      case PlayerShortcutAction.speedDown:
        _stepSpeed(-1);
      case PlayerShortcutAction.speedUp:
        _stepSpeed(1);
    }
    return KeyEventResult.handled;
  }

  void _togglePlayerFullscreen() {
    final state = _videoKey.currentState;
    if (state != null) {
      unawaited(state.toggleFullscreen());
    } else {
      unawaited(mk.toggleFullscreen(context));
    }
  }

  void _toggleMute() {
    final volume = _player.state.volume;
    if (volume > 0) {
      _lastNonZeroVolume = volume;
      unawaited(_player.setVolume(0));
      _flash('Muted');
    } else {
      final restored = _lastNonZeroVolume > 0 ? _lastNonZeroVolume : 100.0;
      unawaited(_player.setVolume(restored));
      _flash('Volume ${restored.round()}%');
    }
  }

  void _seekBy(Duration delta) {
    final target = clampSeekPosition(
      _player.state.position + delta,
      _player.state.duration,
    );
    unawaited(_player.seek(target));
    _flash(
      '${delta.isNegative ? '−' : '+'}${delta.inSeconds.abs()}s  '
      '${formatDuration(target)}',
    );
  }

  void _nudgeVolume(double delta) {
    final next = (_player.state.volume + delta).clamp(0.0, 100.0);
    unawaited(_player.setVolume(next));
    _flash('Volume ${next.round()}%');
  }

  void _flash(String text) {
    if (!mounted) return;
    showSToast(context, text, bottom: 118);
  }

  Future<void> _showSubtitlePicker() async {
    final result = await showChoiceDialog(
      context,
      title: 'Subtitles',
      groups: _subtitleGroups,
      selectedId: _selectedSubtitleId,
      appearanceLabel: 'Appearance',
    );
    if (!mounted || result == null) return;
    if (result == choiceDialogAppearance) {
      await showSubtitleStyleEditor(context);
      return;
    }
    await _applySubtitleId(result);
  }

  Future<void> _showAudioPicker() async {
    final result = await showChoiceDialog(
      context,
      title: 'Audio track',
      groups: buildAudioChoices([
        for (final t in _audioTracks)
          (id: t.id, title: t.title, language: t.language),
      ]),
      selectedId: audioChoiceId(_currentTrack.audio.id),
    );
    if (!mounted || result == null) return;
    if (result.startsWith('audio:')) {
      unawaited(_applyAudioTrackId(result.substring('audio:'.length)));
    }
  }

  Future<void> _applyAudioTrackId(String trackId) async {
    final track = findByTest(_audioTracks, (t) => t.id == trackId);
    if (track == null) {
      _flash('That audio track is no longer available');
      return;
    }
    try {
      await _player.setAudioTrack(track);
    } catch (_) {
      if (!mounted) return;
      _flash('Could not switch audio track');
    }
  }
}
