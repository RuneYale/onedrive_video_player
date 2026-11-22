/// [INPUT]: depends on Player/Video from media_kit, AppLayout, DesktopWindowService, desktopVideoControlsBuilder, subtitleVideoControlsBuilder, and providers
/// [OUTPUT]: provides PlayerPage adaptive streaming video player with resume, subtitle/audio switching, and desktop/mobile controls
/// [POS]: pages/ media playback orchestrator hosting Video surface and platform-tailored controls
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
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
import 'player/player_mpv_helpers.dart';
import 'player/subtitle_choices.dart';

/// 自适应视频播放页：桌面端挂载悬浮控制栏、悬停进度条与播放列表，移动端保留手势层与锁屏交互。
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
  late final List<DriveItem> _playableSiblings = [
    for (final item in widget.siblings)
      if (item.isVideo) item,
  ];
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
  bool _wantsResume = false;
  bool _resumeSeekDone = false;
  bool _completed = false;
  bool _disposed = false;

  StreamSubscription<Duration>? _positionSub;
  StreamSubscription<Duration>? _durationSub;
  StreamSubscription<bool>? _completedSub;
  StreamSubscription<Tracks>? _tracksSub;
  StreamSubscription<Track>? _trackSub;
  StreamSubscription<String>? _errorSub;
  StreamSubscription<bool>? _playingSub;
  StreamSubscription<double>? _volumeSub;

  @override
  void initState() {
    super.initState();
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

  Future<void> _open() async {
    final gen = ++_openGen;
    try {
      _savedProgress = await _progress.get(_currentVideo.id);
      if (!mounted || _disposed || gen != _openGen) return;
      if (_savedProgress != null && _savedProgress!.isFinished) {
        await _progress.clear(_currentVideo.id);
        _savedProgress = null;
      }

      _externalSubs = _matcher.match(_currentVideo, widget.siblings);

      if (widget.siblings.isEmpty && _currentVideo.parentId != null) {
        try {
          final children = await ref
              .read(graphServiceProvider)
              .listChildren(_currentVideo.parentId!);
          _externalSubs = _matcher.match(_currentVideo, children);
        } catch (_) {
          // 最近播放入口允许外部字幕检索失败，继续播放内嵌音视频流。
        }
      }
      if (!mounted || _disposed || gen != _openGen) return;

      final url = await ref
          .read(graphServiceProvider)
          .getDownloadUrl(_currentVideo.id);
      if (!mounted || _disposed || gen != _openGen) return;

      if (_positionSub == null) {
        _positionSub = _player.stream.position.listen(_onPosition);
        _playingSub = _player.stream.playing.listen((playing) {
          if (!playing) _saveProgress();
        });
        _volumeSub = _player.stream.volume.listen((v) {
          if (v > 0) _lastNonZeroVolume = v;
        });
        _durationSub = _player.stream.duration.listen(_onDuration);
        _completedSub = _player.stream.completed.listen(_onCompleted);
        _tracksSub = _player.stream.tracks.listen((t) {
          if (!mounted) return;
          setState(() => _tracks = t);
          _syncDesktopChoices();
        });
        _tracks = _player.state.tracks;
        _trackSub = _player.stream.track.listen((t) {
          if (!mounted) return;
          setState(() => _currentTrack = t);
          _syncDesktopChoices();
        });
        _currentTrack = _player.state.track;
        _errorSub = _player.stream.error.listen((error) {
          if (!mounted || error.isEmpty) return;
          setState(() {
            _error = PlaybackFailure(detail: error);
            _loading = false;
          });
        });
      }

      await configureDesktopMpvDefaults(_player, isDisposed: () => _disposed);
      await applySubtitleStyleToMpv(
        _player,
        ref.read(subtitleStyleProvider),
        isDisposed: () => _disposed,
      );

      await _player.open(Media(url), play: false);
      if (!mounted || _disposed || gen != _openGen) return;

      if (_savedProgress != null) {
        _wantsResume = true;
        _resumeSeekDone = false;
        if (_player.state.duration > Duration.zero) {
          unawaited(_seekToSavedAndPlay());
        }
      } else {
        await _player.play();
        if ((_speed - 1.0).abs() >= 0.001) {
          await _player.setRate(_speed);
        }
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
    if (saved == null) {
      await _player.play();
      return;
    }
    final target = Duration(seconds: saved.positionSeconds.round());

    await _player.seek(target);

    const tolerance = Duration(seconds: 2);
    const timeout = Duration(seconds: 5);
    try {
      await _player.stream.position
          .firstWhere((p) => (p - target).abs() <= tolerance)
          .timeout(timeout);
    } catch (_) {
      // 超时后继续恢复播放。
    }

    if (_disposed || !mounted) return;
    await _player.play();
    if ((_speed - 1.0).abs() >= 0.001) {
      await _player.setRate(_speed);
    }
    if (!mounted) return;
    showSToast(
      context,
      'Resumed from ${formatDuration(target)}',
      bottom: 118,
    );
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

  bool _hasSubtitleChoice(String id) {
    for (final group in _subtitleGroups) {
      for (final choice in group.choices) {
        if (choice.id == id) return true;
      }
    }
    return false;
  }

  Future<void> _applySubtitleId(
    String id, {
    bool silent = false,
    bool persist = true,
  }) async {
    try {
      if (id == subtitleOffId) {
        await _player.setSubtitleTrack(SubtitleTrack.no());
      } else if (id == subtitleAutoId) {
        await _player.setSubtitleTrack(SubtitleTrack.auto());
      } else if (id.startsWith('embedded:')) {
        final target = id.substring('embedded:'.length);
        final track = _firstWhereOrNull(
          _tracks.subtitle,
          (t) => t.id == target,
        );
        if (track == null) {
          throw const PlaybackFailure(
            message: 'That subtitle track is no longer available.',
          );
        }
        await _player.setSubtitleTrack(track);
      } else if (id.startsWith('external:')) {
        final targetId = id.substring('external:'.length);
        final item = _firstWhereOrNull(_externalSubs, (s) => s.id == targetId);
        if (item == null) {
          throw const PlaybackFailure(
            message: 'That subtitle file is no longer available.',
          );
        }
        final url = await ref
            .read(graphServiceProvider)
            .getDownloadUrl(item.id);
        await _player.setSubtitleTrack(
          SubtitleTrack.uri(url, title: item.name),
        );
      }
      if (!mounted) return;
      setState(() => _selectedSubtitleId = id);
      _syncDesktopChoices();
      if (persist) {
        unawaited(_subtitlePref.save(_currentVideo.id, id));
      }
    } catch (_) {
      if (!mounted || silent) return;
      showSToast(context, 'Could not load subtitle', bottom: 118);
    }
  }

  Future<void> _applySavedSubtitle() async {
    final savedId = await _subtitlePref.get(_currentVideo.id);
    if (!mounted || _disposed || _selectedSubtitleId != null) return;

    if (savedId == null) {
      final auto = _matcher.pickForAutoLoad(_currentVideo, _externalSubs);
      if (auto != null) {
        await _applySubtitleId(
          externalChoiceId(auto.id),
          silent: true,
          persist: false,
        );
      }
      return;
    }

    if (savedId.startsWith('embedded:') && _tracks.subtitle.isEmpty) {
      try {
        await _player.stream.tracks
            .firstWhere((t) => t.subtitle.isNotEmpty)
            .timeout(const Duration(seconds: 5));
      } catch (_) {}
      if (!mounted || _disposed || _selectedSubtitleId != null) return;
    }

    if (isSubtitleChoiceId(savedId) && _hasSubtitleChoice(savedId)) {
      await _applySubtitleId(savedId, silent: true);
    }
  }

  T? _firstWhereOrNull<T>(Iterable<T> items, bool Function(T) test) {
    for (final item in items) {
      if (test(item)) return item;
    }
    return null;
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
    var idx = speedOptions.indexWhere((s) => (s - _speed).abs() < 0.001);
    if (idx < 0) idx = speedOptions.indexOf(1.0);
    final nextIdx = (idx + direction).clamp(0, speedOptions.length - 1);
    final nextSpeed = speedOptions[nextIdx];
    _setSpeed(nextSpeed);
    _flash('Speed ${nextSpeed == 1.0 ? 'Normal' : '${nextSpeed}x'}');
  }

  void _onSpeedTap() {
    unawaited(
      showSpeedPicker(
        context,
        currentSpeed: _speed,
        onSelected: _setSpeed,
      ),
    );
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

    unawaited(_positionSub?.cancel());
    unawaited(_durationSub?.cancel());
    unawaited(_completedSub?.cancel());
    unawaited(_tracksSub?.cancel());
    unawaited(_trackSub?.cancel());
    unawaited(_playingSub?.cancel());
    unawaited(_volumeSub?.cancel());
    unawaited(_errorSub?.cancel());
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
                onSubtitleTap: () => unawaited(_showSubtitlePicker()),
                onSpeedTap: _onSpeedTap,
                onAudioTap: _audioTracks.length > 1
                    ? () => unawaited(_showAudioPicker())
                    : null,
                onLockTap: () {
                  setState(() => _locked = true);
                },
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
                onUnlock: () {
                  setState(() => _locked = false);
                },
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
              if (!isDesktop || _loading || _error != null)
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
      _tracks.audio.where((t) => t.id != 'auto' && t.id != 'no').toList();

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

    final VoidCallback? action = switch (key) {
      LogicalKeyboardKey.space ||
      LogicalKeyboardKey.keyK => () => unawaited(_player.playOrPause()),
      LogicalKeyboardKey.arrowLeft => () => _seekBy(const Duration(seconds: -5)),
      LogicalKeyboardKey.arrowRight => () => _seekBy(const Duration(seconds: 5)),
      LogicalKeyboardKey.keyJ => () => _seekBy(const Duration(seconds: -10)),
      LogicalKeyboardKey.keyL => () => _seekBy(const Duration(seconds: 10)),
      LogicalKeyboardKey.arrowUp => () => _nudgeVolume(5),
      LogicalKeyboardKey.arrowDown => () => _nudgeVolume(-5),
      LogicalKeyboardKey.keyM => _toggleMute,
      LogicalKeyboardKey.keyF => _togglePlayerFullscreen,
      LogicalKeyboardKey.keyC => () => unawaited(_showSubtitlePicker()),
      LogicalKeyboardKey.bracketLeft => () => _stepSpeed(-1),
      LogicalKeyboardKey.bracketRight => () => _stepSpeed(1),
      _ => null,
    };
    if (action == null) return KeyEventResult.ignored;
    action();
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
    final duration = _player.state.duration;
    var target = _player.state.position + delta;
    if (target < Duration.zero) target = Duration.zero;
    if (duration > Duration.zero && target > duration) target = duration;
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
    final track = _firstWhereOrNull(_audioTracks, (t) => t.id == trackId);
    if (track == null) {
      showSToast(context, 'That audio track is no longer available', bottom: 118);
      return;
    }
    try {
      await _player.setAudioTrack(track);
    } catch (_) {
      if (!mounted) return;
      showSToast(context, 'Could not switch audio track', bottom: 118);
    }
  }
}
