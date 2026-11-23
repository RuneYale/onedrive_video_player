import 'dart:async';
import 'dart:ui' as ui;

import 'package:flutter/gestures.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:onedrive_video_player/core/models/drive_item.dart';
import 'package:onedrive_video_player/core/services/desktop_window_service.dart';
import 'package:onedrive_video_player/core/theme/app_theme.dart';
import 'package:onedrive_video_player/core/widgets/desktop_title_bar.dart';
import 'package:onedrive_video_player/core/widgets/video_thumb.dart';
import 'package:onedrive_video_player/pages/player/desktop_player_popovers.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  const channel = MethodChannel('odvp/window.test');
  late List<String> invokedMethods;
  late Map<String, Object?> nativeState;

  setUp(() {
    invokedMethods = [];
    nativeState = {
      'isMaximized': false,
      'isFullscreen': false,
      'isFocused': true,
    };
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async {
          invokedMethods.add(call.method);
          if (call.method == 'getState') {
            return Map<String, Object?>.from(nativeState);
          }
          return null;
        });
  });

  tearDown(() {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, null);
  });

  test('DesktopWindowService syncs state, commands, and player chrome', () async {
    final service = DesktopWindowService(
      channel: channel,
      supportedOverride: true,
    );

    nativeState['isMaximized'] = true;
    await service.initialize();
    expect(invokedMethods, ['getState']);
    expect(service.state.isMaximized, isTrue);
    expect(service.state.isFullscreen, isFalse);
    expect(service.state.isFocused, isTrue);

    await service.startDragging();
    await service.minimize();
    await service.toggleMaximize();
    await service.showSystemMenu();
    await service.enterFullscreen();
    expect(service.state.isFullscreen, isTrue);
    await service.exitFullscreen();
    expect(service.state.isFullscreen, isFalse);
    await service.close();

    expect(invokedMethods, [
      'getState',
      'startDragging',
      'minimize',
      'toggleMaximize',
      'showSystemMenu',
      'enterFullscreen',
      'exitFullscreen',
      'close',
    ]);

    // 模拟原生端通过 MethodChannel 推送焦点和最大化变化。
    final encoded = const StandardMethodCodec().encodeMethodCall(
      const MethodCall('onStateChanged', <String, Object?>{
        'isMaximized': false,
        'isFullscreen': false,
        'isFocused': false,
      }),
    );
    await TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .handlePlatformMessage(channel.name, encoded, (_) {});
    expect(service.state.isMaximized, isFalse);
    expect(service.state.isFocused, isFalse);

    final ownerA = Object();
    final ownerB = Object();
    service.setPlayerChrome(
      active: true,
      title: 'HDR Sample Movie.mkv',
      owner: ownerA,
    );
    expect(service.state.darkChrome, isTrue);
    expect(service.state.titleOverride, 'HDR Sample Movie.mkv');

    // 新页面接管后，旧页面延迟释放不应清除新页面标题栏状态。
    service.setPlayerChrome(
      active: true,
      title: 'Next Episode.mkv',
      owner: ownerB,
    );
    service.setPlayerChrome(active: false, owner: ownerA);
    expect(service.state.darkChrome, isTrue);
    expect(service.state.titleOverride, 'Next Episode.mkv');

    service.setPlayerChrome(active: false, owner: ownerB);
    expect(service.state.darkChrome, isFalse);
    expect(service.state.titleOverride, isNull);
  });

  testWidgets('DesktopWindowFrame bypasses chrome when unsupported', (
    tester,
  ) async {
    final service = DesktopWindowService(
      channel: channel,
      supportedOverride: false,
    );
    await service.initialize();

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: DesktopWindowFrame(
          service: service,
          child: const Scaffold(body: Center(child: Text('Body'))),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(find.byType(DesktopTitleBar), findsNothing);
    expect(find.text('Body'), findsOneWidget);
  });

  testWidgets(
    'DesktopTitleBar dispatches caption buttons, dark player chrome, and hides on fullscreen',
    (tester) async {
      final semantics = tester.ensureSemantics();
      try {
        final service = DesktopWindowService(
          channel: channel,
          supportedOverride: true,
        );
        await service.initialize();

        await tester.pumpWidget(
          MaterialApp(
            theme: AppTheme.light(),
            builder: (context, child) => DesktopWindowFrame(
              service: service,
              child: child ?? const SizedBox.shrink(),
            ),
            home: const Scaffold(body: Center(child: Text('Workspace'))),
          ),
        );
        await tester.pump();

        expect(tester.takeException(), isNull);
        expect(find.byType(DesktopTitleBar), findsOneWidget);
        expect(find.text('OneDrive Video'), findsOneWidget);

        await tester.tap(find.bySemanticsLabel('Minimize'));
        await tester.tap(find.bySemanticsLabel('Maximize'));
        await tester.tap(find.bySemanticsLabel('Close'));

        // 标题栏空白区域双击最大化、右键弹出系统菜单。
        final titlePos = tester.getCenter(find.text('OneDrive Video'));
        await tester.tapAt(titlePos);
        await tester.pump(kDoubleTapMinTime);
        await tester.tapAt(titlePos);
        await tester.pump(const Duration(milliseconds: 50));
        await tester.tapAt(titlePos, buttons: kSecondaryMouseButton);
        await tester.pump();

        expect(invokedMethods, containsAllInOrder([
          'getState',
          'minimize',
          'toggleMaximize',
          'close',
          'toggleMaximize',
          'showSystemMenu',
        ]));

        // 切换最大化后应显示 Restore 语义标签，切换播放器暗色栏应显示视频名。
        final maxPayload = const StandardMethodCodec().encodeMethodCall(
          const MethodCall('onStateChanged', <String, Object?>{
            'isMaximized': true,
            'isFullscreen': false,
            'isFocused': true,
          }),
        );
        await TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
            .handlePlatformMessage(channel.name, maxPayload, (_) {});
        service.setPlayerChrome(active: true, title: '4K HDR Demo.mp4');
        await tester.pump();

        expect(tester.takeException(), isNull);
        expect(find.bySemanticsLabel('Restore'), findsOneWidget);
        expect(find.text('4K HDR Demo.mp4'), findsOneWidget);

        // 进入原生全屏后自动隐藏自定义标题栏，退出后恢复显示。
        unawaited(service.enterFullscreen());
        await tester.pump();
        expect(find.byType(DesktopTitleBar), findsNothing);

        unawaited(service.exitFullscreen());
        await tester.pump();
        expect(find.byType(DesktopTitleBar), findsOneWidget);
      } finally {
        semantics.dispose();
      }
    },
  );

  testWidgets('DesktopPlayerUiState increments focusEpoch & VideoThumb renders', (
    tester,
  ) async {
    final uiState = DesktopPlayerUiState(
      video: DriveItem(id: 'v1', name: 'Test.mkv', isFolder: false),
      playableSiblings: [
        DriveItem(id: 'v1', name: 'Test.mkv', isFolder: false),
      ],
    );
    var notifications = 0;
    uiState.addListener(() => notifications++);
    final beforeEpoch = uiState.focusEpoch;
    uiState.requestControlsFocus();
    expect(uiState.focusEpoch, beforeEpoch + 1);
    expect(notifications, 1);

    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        home: const Scaffold(
          body: SizedBox(
            width: 320,
            child: AspectRatio(
              aspectRatio: 16 / 9,
              child: VideoThumb(expand: true, borderRadius: BorderRadius.zero),
            ),
          ),
        ),
      ),
    );
    expect(tester.takeException(), isNull);
    expect(ui.PlatformDispatcher.instance.views, isNotEmpty);
  });
}
