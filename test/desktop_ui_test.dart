import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:onedrive_video_player/core/models/drive_item.dart';
import 'package:onedrive_video_player/core/services/graph_service.dart';
import 'package:onedrive_video_player/core/services/playback_progress_service.dart';
import 'package:onedrive_video_player/core/services/token_storage.dart';
import 'package:onedrive_video_player/core/theme/app_theme.dart';
import 'package:onedrive_video_player/core/widgets/smartisan_extras.dart';
import 'package:onedrive_video_player/pages/browser_page.dart';
import 'package:onedrive_video_player/pages/desktop/desktop_browser_view.dart';
import 'package:onedrive_video_player/pages/folder_picker_page.dart';
import 'package:onedrive_video_player/pages/home_page.dart';
import 'package:onedrive_video_player/pages/login_page.dart';
import 'package:onedrive_video_player/pages/recent_page.dart';
import 'package:onedrive_video_player/pages/settings_page.dart';
import 'package:onedrive_video_player/providers/auth_provider.dart';
import 'package:onedrive_video_player/providers/desktop_ui_provider.dart';
import 'package:onedrive_video_player/providers/drive_provider.dart';
import 'package:onedrive_video_player/widgets/subtitle_style_editor.dart';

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

  Widget wrap(
    Widget home, {
    GraphService? graph,
    ThemeMode themeMode = ThemeMode.light,
  }) => ProviderScope(
    overrides: [
      tokenStorageProvider.overrideWithValue(
        TokenStorage(store: FakeSecretStore()),
      ),
      if (graph != null) graphServiceProvider.overrideWithValue(graph),
    ],
    child: MaterialApp(
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      themeMode: themeMode,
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

  test('filterAndSortDriveItems keeps folders first and sorts by field', () {
    final items = [
      DriveItem(
        id: 'v2',
        name: 'Zebra.mp4',
        isFolder: false,
        size: 100,
        lastModified: DateTime(2026, 1, 1),
      ),
      DriveItem(
        id: 'f2',
        name: 'Season 2',
        isFolder: true,
        lastModified: DateTime(2026, 2, 1),
      ),
      DriveItem(
        id: 'v1',
        name: 'Alpha.mkv',
        isFolder: false,
        size: 500,
        lastModified: DateTime(2026, 3, 1),
      ),
      DriveItem(
        id: 'f1',
        name: 'Season 1',
        isFolder: true,
        lastModified: DateTime(2026, 1, 1),
      ),
    ];

    final byName = filterAndSortDriveItems(
      items,
      query: '',
      sortField: BrowserSortField.name,
      ascending: true,
    );
    expect(byName.map((e) => e.id), ['f1', 'f2', 'v1', 'v2']);

    final bySizeDesc = filterAndSortDriveItems(
      items,
      query: '',
      sortField: BrowserSortField.size,
      ascending: false,
    );
    expect(bySizeDesc.map((e) => e.id), ['f2', 'f1', 'v1', 'v2']);

    final filtered = filterAndSortDriveItems(
      items,
      query: 'alpha',
      sortField: BrowserSortField.name,
      ascending: true,
    );
    expect(filtered.map((e) => e.id), ['v1']);
  });

  testWidgets('desktop shell uses left sidebar, collapses, and switches tabs', (
    tester,
  ) async {
    await useSize(tester, const Size(1280, 800));
    await tester.pumpWidget(wrap(const HomePage()));
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.byType(SGlyphBottomNav), findsNothing);
    expect(find.text('OneDrive Video'), findsOneWidget);
    expect(find.text('Videos'), findsWidgets);
    expect(find.text('Recent'), findsOneWidget);

    // 折叠与展开侧边栏不应引发任何渲染溢出。
    await tester.tap(find.byTooltip('Collapse sidebar'));
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(find.byTooltip('Expand sidebar'), findsOneWidget);

    await tester.tap(find.byTooltip('Expand sidebar'));
    await settle(tester);
    expect(tester.takeException(), isNull);
  });

  testWidgets('desktop browser supports breadcrumbs, inline search, and view toggle', (
    tester,
  ) async {
    final graph = _FakeGraph()
      ..listings['root'] = [
        DriveItem(id: 'sci', name: 'Sci-Fi', isFolder: true),
        DriveItem(id: 'v1', name: 'Arrival.mp4', isFolder: false, size: 1024),
        DriveItem(id: 'v2', name: 'Dune.mkv', isFolder: false, size: 2048),
        DriveItem(id: 's1', name: 'Dune.zh.srt', isFolder: false, size: 64),
      ]
      ..listings['sci'] = [
        DriveItem(id: 'v3', name: 'Interstellar.mp4', isFolder: false),
      ];

    await useSize(tester, const Size(1280, 800));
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

    expect(tester.takeException(), isNull);
    expect(find.text('Movies'), findsOneWidget);
    expect(find.text('Sci-Fi'), findsOneWidget);
    expect(find.text('Arrival.mp4'), findsOneWidget);
    expect(find.text('Dune.mkv'), findsOneWidget);

    // 内联搜索过滤。
    await tester.enterText(find.byType(TextField), 'dune');
    await tester.pump();
    expect(find.text('Dune.mkv'), findsOneWidget);
    expect(find.text('Arrival.mp4'), findsNothing);
    await tester.tap(find.text('Clear filter').first);
    await tester.pump();
    expect(find.text('Arrival.mp4'), findsOneWidget);

    // 切换列表视图并验证排序表头出现。
    await tester.tap(find.byTooltip('List view'));
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(find.text('Progress'), findsOneWidget);

    // 进入子目录后通过面包屑返回根目录。
    await tester.tap(find.text('Sci-Fi'));
    await settle(tester);
    expect(find.text('Interstellar.mp4'), findsOneWidget);

    await tester.tap(find.text('Movies'));
    await settle(tester);
    expect(find.text('Arrival.mp4'), findsOneWidget);
  });

  testWidgets('desktop recent view renders progress cards cleanly', (
    tester,
  ) async {
    final now = DateTime.now().toIso8601String();
    SharedPreferences.setMockInitialValues(<String, Object>{
      'odvp_playback_progress': jsonEncode(<String, dynamic>{
        'v': 1,
        'entries': <String, dynamic>{
          'item-1': PlaybackProgress(
            positionSeconds: 120,
            durationSeconds: 600,
            updatedAt: DateTime.parse(now),
            name: 'Blade Runner 2049.mkv',
          ).toMap(),
        },
      }),
    });

    await useSize(tester, const Size(1280, 800));
    await tester.pumpWidget(
      wrap(const Scaffold(body: RecentPage()), themeMode: ThemeMode.dark),
    );
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.text('Blade Runner 2049.mkv'), findsOneWidget);
    expect(find.text('2:00 / 10:00'), findsOneWidget);
    expect(find.text('Clear all'), findsOneWidget);
  });

  for (final size in const [Size(960, 640), Size(1280, 800)]) {
    testWidgets('desktop settings & login lay out cleanly at $size', (
      tester,
    ) async {
      await useSize(tester, size);
      await tester.pumpWidget(wrap(const Scaffold(body: SettingsPage())));
      await settle(tester);
      expect(tester.takeException(), isNull);
      expect(find.text('Subtitle appearance'), findsOneWidget);
      expect(find.text('Keyboard shortcuts'), findsOneWidget);
      expect(find.text('Reset to defaults'), findsOneWidget);
      expect(find.text('Sign out'), findsOneWidget);

      await tester.pumpWidget(wrap(const LoginPage()));
      await settle(tester);
      expect(tester.takeException(), isNull);
      expect(find.text('OneDrive Video'), findsOneWidget);
      expect(find.text('Sign in with Microsoft'), findsOneWidget);
    });
  }

  testWidgets('desktop folder picker opens as centered dialog', (tester) async {
    final graph = _FakeGraph()
      ..listings['root'] = [
        DriveItem(id: 'sub1', name: 'Documentaries', isFolder: true),
      ]
      ..listings['sub1'] = [];

    await useSize(tester, const Size(1280, 800));
    await tester.pumpWidget(
      wrap(
        Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: ElevatedButton(
                onPressed: () => unawaited(showFolderPicker(context)),
                child: const Text('Open picker'),
              ),
            ),
          ),
        ),
        graph: graph,
      ),
    );

    await tester.tap(find.text('Open picker'));
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(find.byType(DesktopFolderPickerDialog), findsOneWidget);
    expect(find.text('Choose Video Folder'), findsOneWidget);
    expect(find.text('Documentaries'), findsOneWidget);
    expect(find.text('Use this folder'), findsOneWidget);
  });

  testWidgets('desktop subtitle style editor opens as side-by-side dialog', (
    tester,
  ) async {
    await useSize(tester, const Size(1280, 800));
    await tester.pumpWidget(
      wrap(
        Builder(
          builder: (context) => Scaffold(
            body: Center(
              child: ElevatedButton(
                onPressed: () => unawaited(showSubtitleStyleEditor(context)),
                child: const Text('Open subtitle studio'),
              ),
            ),
          ),
        ),
      ),
    );

    await tester.tap(find.text('Open subtitle studio'));
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(find.text('Subtitle appearance'), findsOneWidget);
    expect(find.text('Done'), findsOneWidget);
  });
}
