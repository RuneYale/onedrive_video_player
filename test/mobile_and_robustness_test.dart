import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:onedrive_video_player/core/models/drive_item.dart';
import 'package:onedrive_video_player/core/services/graph_service.dart';
import 'package:onedrive_video_player/core/services/playback_progress_service.dart';
import 'package:onedrive_video_player/core/services/token_storage.dart';
import 'package:onedrive_video_player/core/theme/app_theme.dart';
import 'package:onedrive_video_player/core/widgets/video_thumb.dart';
import 'package:onedrive_video_player/pages/browser_page.dart';
import 'package:onedrive_video_player/pages/folder_picker_page.dart';
import 'package:onedrive_video_player/pages/home_page.dart';
import 'package:onedrive_video_player/pages/player/player_chrome.dart';
import 'package:onedrive_video_player/pages/player/player_gesture_helpers.dart';
import 'package:onedrive_video_player/pages/player/player_playback_utils.dart';
import 'package:onedrive_video_player/pages/recent_page.dart';
import 'package:onedrive_video_player/providers/auth_provider.dart';
import 'package:onedrive_video_player/providers/drive_provider.dart';

import 'support/fake_secret_store.dart';

class _FakeGraph extends GraphService {
  _FakeGraph() : super(Dio());

  final Map<String, List<DriveItem>> listings = {};

  @override
  Future<List<DriveItem>> listChildren(String itemId) async {
    return listings[itemId] ?? const [];
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  Widget wrap(Widget home, {GraphService? graph}) => ProviderScope(
    overrides: [
      tokenStorageProvider.overrideWithValue(
        TokenStorage(store: FakeSecretStore()),
      ),
      if (graph != null) graphServiceProvider.overrideWithValue(graph),
    ],
    child: MaterialApp(
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      debugShowCheckedModeBanner: false,
      home: home,
    ),
  );

  Future<void> useSize(WidgetTester tester, Size size) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
  }

  Future<void> settle(WidgetTester tester) async {
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 80));
    }
  }

  test('player_playback_utils clamp, step speed, and filter helpers', () {
    expect(
      clampSeekPosition(const Duration(seconds: -5), const Duration(minutes: 2)),
      Duration.zero,
    );
    expect(
      clampSeekPosition(const Duration(minutes: 5), const Duration(minutes: 2)),
      const Duration(minutes: 2),
    );
    expect(
      clampSeekPosition(const Duration(seconds: 40), Duration.zero),
      const Duration(seconds: 40),
    );

    const speeds = [0.5, 1.0, 1.25, 1.5, 2.0];
    expect(stepPlaybackSpeed(1.0, 1, speeds), 1.25);
    expect(stepPlaybackSpeed(2.0, 1, speeds), 2.0);
    expect(stepPlaybackSpeed(0.5, -1, speeds), 0.5);

    final items = [
      DriveItem(id: 'f1', name: 'Season 1', isFolder: true),
      DriveItem(id: 'v1', name: 'Ep01.mkv', isFolder: false),
      DriveItem(id: 's1', name: 'Ep01.srt', isFolder: false),
    ];
    final videos = filterPlayableVideos(items);
    expect(videos.map((e) => e.id), ['v1']);
    expect(resolveExternalSubtitleItem([items[2]], 's1')?.name, 'Ep01.srt');
    expect(resolveExternalSubtitleItem([items[2]], 'missing'), isNull);
  });

  test('AndroidBrightnessHelper & AndroidVolumeHelper wire MethodChannels', () async {
    const brightnessCh = MethodChannel('test/brightness');
    const volumeCh = MethodChannel('test/volume');
    final recorded = <(String, Object?)>[];

    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMethodCallHandler(brightnessCh, (call) async {
      recorded.add(('brightness:${call.method}', call.arguments));
      if (call.method == 'getBrightness') return 0.72;
      return null;
    });
    messenger.setMockMethodCallHandler(volumeCh, (call) async {
      recorded.add(('volume:${call.method}', call.arguments));
      if (call.method == 'getVolume') return 0.35;
      return null;
    });
    addTearDown(() {
      messenger.setMockMethodCallHandler(brightnessCh, null);
      messenger.setMockMethodCallHandler(volumeCh, null);
    });

    final brightness = AndroidBrightnessHelper(channel: brightnessCh);
    final volume = AndroidVolumeHelper(channel: volumeCh);
    await pumpEventQueue();

    expect(brightness.current, closeTo(0.72, 0.001));
    expect(volume.current, closeTo(0.35, 0.001));

    await brightness.set(1.4);
    await volume.set(-0.2);

    expect(brightness.current, 1.0);
    expect(volume.current, 0.0);
    expect(recorded.map((e) => e.$1).toList(), [
      'brightness:getBrightness',
      'volume:getVolume',
      'brightness:setBrightness',
      'volume:setVolume',
    ]);
    expect(recorded[2].$2, equals({'value': 1.0}));
    expect(recorded[3].$2, equals({'value': 0.0}));

    expect(createPlatformGestureHelpers(platform: TargetPlatform.windows), (
      null,
      null,
    ));
  });

  testWidgets('PlayerLockOverlay ignores unlock taps while hidden', (
    tester,
  ) async {
    var unlockCalls = 0;
    await useSize(tester, const Size(432, 900));
    await tester.pumpWidget(
      wrap(
        Scaffold(
          body: PlayerLockOverlay(onUnlock: () => unlockCalls++),
        ),
      ),
    );

    // 等待 3 秒计时器自动隐藏解锁按钮。
    await tester.pump(const Duration(seconds: 4));

    // 隐藏状态下点击“Unlock”按钮位置只能唤醒覆盖层，不得直接触发解锁。
    await tester.tap(find.text('Unlock'), warnIfMissed: false);
    await tester.pump();
    expect(unlockCalls, 0);

    // 唤醒后再点击“Unlock”才触发解锁。
    await tester.tap(find.text('Unlock'));
    await tester.pump();
    expect(unlockCalls, 1);
  });

  testWidgets('VideoThumb with progress renders cleanly', (tester) async {
    await useSize(tester, const Size(360, 740));
    await tester.pumpWidget(
      wrap(
        const Scaffold(
          body: Center(child: VideoThumb(progress: 0.45)),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.byType(FractionallySizedBox), findsOneWidget);
  });

  testWidgets(
    'mobile HomePage PopScope goes back inside nested folder instead of popping app',
    (tester) async {
      final graph = _FakeGraph()
        ..listings['root'] = [
          DriveItem(id: 'sub', name: 'Sci-Fi', isFolder: true),
          DriveItem(id: 'v1', name: 'Arrival.mp4', isFolder: false),
        ]
        ..listings['sub'] = [
          DriveItem(id: 'v2', name: 'Interstellar.mp4', isFolder: false),
        ];

      SharedPreferences.setMockInitialValues(<String, Object>{
        'odvp_selected_folder': jsonEncode({'id': 'root', 'name': 'Movies'}),
      });

      await useSize(tester, const Size(360, 740));
      await tester.pumpWidget(
        wrap(
          Consumer(
            builder: (context, ref, _) {
              final drive = ref.watch(driveProvider);
              if (!drive.isReady) {
                WidgetsBinding.instance.addPostFrameCallback((_) {
                  unawaited(
                    ref
                        .read(driveProvider.notifier)
                        .setRoot(const DriveFolder('root', 'Movies')),
                  );
                });
              }
              return const HomePage();
            },
          ),
          graph: graph,
        ),
      );
      await settle(tester);

      expect(tester.takeException(), isNull);
      expect(find.text('Arrival.mp4'), findsOneWidget);

      await tester.tap(find.text('Sci-Fi'));
      await settle(tester);
      expect(find.text('Interstellar.mp4'), findsOneWidget);

      // 触发系统返回：应在站内退回上一级目录，而不是退出 HomePage。
      await tester.binding.handlePopRoute();
      await settle(tester);

      expect(find.byType(HomePage), findsOneWidget);
      expect(find.text('Arrival.mp4'), findsOneWidget);
      expect(find.text('Interstellar.mp4'), findsNothing);
    },
  );

  testWidgets(
    'mobile BrowserPage supports breadcrumbs, RefreshIndicator, and sorting at 360dp',
    (tester) async {
      final now = DateTime.now().toIso8601String();
      SharedPreferences.setMockInitialValues(<String, Object>{
        'odvp_playback_progress': jsonEncode(<String, dynamic>{
          'v': 1,
          'entries': <String, dynamic>{
            'v2': PlaybackProgress(
              positionSeconds: 120,
              durationSeconds: 600,
              updatedAt: DateTime.parse(now),
              name: 'Zebra.mp4',
            ).toMap(),
          },
        }),
      });

      final graph = _FakeGraph()
        ..listings['root'] = [
          DriveItem(id: 'sub', name: 'Season 1', isFolder: true),
        ]
        ..listings['sub'] = [
          DriveItem(id: 'v1', name: 'Alpha.mkv', isFolder: false, size: 1000),
          DriveItem(id: 'v2', name: 'Zebra.mp4', isFolder: false, size: 5000),
        ];

      await useSize(tester, const Size(360, 740));
      await tester.pumpWidget(
        wrap(
          Consumer(
            builder: (context, ref, _) {
              final drive = ref.watch(driveProvider);
              if (!drive.isReady) {
                WidgetsBinding.instance.addPostFrameCallback((_) {
                  unawaited(
                    ref
                        .read(driveProvider.notifier)
                        .setRoot(const DriveFolder('root', 'Movies')),
                  );
                });
              }
              return const Scaffold(body: BrowserPage());
            },
          ),
          graph: graph,
        ),
      );
      await settle(tester);

      await tester.tap(find.text('Season 1'));
      await settle(tester);

      expect(tester.takeException(), isNull);
      expect(find.byType(RefreshIndicator), findsOneWidget);
      expect(find.text('Movies'), findsOneWidget);
      expect(find.text('Alpha.mkv'), findsOneWidget);
      expect(find.text('Zebra.mp4'), findsOneWidget);

      await tester.tap(find.bySemanticsLabel('More actions'));
      await settle(tester);
      expect(find.text('Refresh folder'), findsOneWidget);
      expect(find.textContaining('Sort by size'), findsOneWidget);

      await tester.tap(find.textContaining('Sort by size'));
      await settle(tester);
      expect(tester.takeException(), isNull);
    },
  );

  testWidgets('mobile RecentPage exposes Clear all action when populated', (
    tester,
  ) async {
    final now = DateTime.now().toIso8601String();
    SharedPreferences.setMockInitialValues(<String, Object>{
      'odvp_playback_progress': jsonEncode(<String, dynamic>{
        'v': 1,
        'entries': <String, dynamic>{
          'item-1': PlaybackProgress(
            positionSeconds: 90,
            durationSeconds: 600,
            updatedAt: DateTime.parse(now),
            name: 'Dune Part Two.mkv',
          ).toMap(),
        },
      }),
    });

    await useSize(tester, const Size(360, 740));
    await tester.pumpWidget(
      wrap(Scaffold(body: RecentPage(onBrowseVideos: () {}))),
    );
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.text('Dune Part Two.mkv'), findsOneWidget);
    expect(find.bySemanticsLabel('Clear all recent plays'), findsOneWidget);
  });

  testWidgets(
    'mobile FolderPickerPage renders single Use this folder button when empty',
    (tester) async {
      final graph = _FakeGraph()..listings['root'] = const [];

      await useSize(tester, const Size(360, 740));
      await tester.pumpWidget(wrap(const FolderPickerPage(), graph: graph));
      await settle(tester);

      expect(tester.takeException(), isNull);
      expect(find.text('No folders here'), findsOneWidget);
      expect(find.text('Use this folder'), findsOneWidget);
    },
  );
}
