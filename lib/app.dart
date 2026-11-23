/// [INPUT]: depends on MaterialUiCompatibilityBridge from material_ui, AppTheme, AppLayout, DesktopWindowFrame, auth/drive/folder providers, HomePage, and LoginPage
/// [OUTPUT]: provides OneDriveVideoApp root MaterialApp with platform-aware scroll behavior, custom desktop titlebar, and auth gate
/// [POS]: lib/ root widget mounting theme, scroll physics, desktop chrome, and authentication router
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'core/layout/app_layout.dart';
import 'core/theme/app_theme.dart';
import 'core/widgets/desktop_title_bar.dart';
import 'pages/home_page.dart';
import 'pages/login_page.dart';
import 'providers/auth_provider.dart';
import 'providers/drive_provider.dart';
import 'providers/folder_provider.dart';
import 'smartisan/smartisan_motion.dart';

class OneDriveVideoApp extends ConsumerWidget {
  const OneDriveVideoApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return MaterialApp(
      title: 'OneDrive Video',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      themeMode: ThemeMode.system,
      // 桌面端使用标准滚轮/滚动条交互；移动端保留 Smartisan 弹性过界滚动。
      scrollBehavior: AppLayout.isDesktopPlatform
          ? const _DesktopScrollBehavior()
          : const SmartisanScrollBehavior(),
      // Rows and bars have fixed heights by design (56/48/54dp). Text still
      // honours the system font scale, but capping it keeps very large
      // accessibility sizes from overflowing those rows.
      builder: (context, child) =>
          // 桥接仍依赖 legacy flutter/material.dart 的 media_kit_video（SubtitleView / fullscreen），
          // 待 media_kit_video 迁移至 material_ui 后可移除。
          // ignore: deprecated_member_use
          MaterialUiCompatibilityBridge(
        child: MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.3,
          child: DesktopWindowFrame(
            child: child ?? const SizedBox.shrink(),
          ),
        ),
      ),
      home: const _AuthGate(),
    );
  }
}

/// 桌面端滚动行为：保留滚动条并禁用鼠标左键拖拽滚动。
class _DesktopScrollBehavior extends MaterialScrollBehavior {
  const _DesktopScrollBehavior();

  @override
  ScrollPhysics getScrollPhysics(BuildContext context) =>
      const ClampingScrollPhysics();
}

class _AuthGate extends ConsumerWidget {
  const _AuthGate();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    return switch (auth) {
      Authenticated() => const _PostAuthInitializer(),
      AuthUnauthenticated() ||
      AuthError() ||
      AuthAuthenticating() ||
      AuthInitial() ||
      AuthRestoring() =>
        const LoginPage(),
    };
  }
}

/// Waits for the [FolderNotifier] to load the persisted folder choice, then
/// initializes the drive root exactly once before showing [HomePage].
class _PostAuthInitializer extends ConsumerStatefulWidget {
  const _PostAuthInitializer();

  @override
  ConsumerState<_PostAuthInitializer> createState() =>
      _PostAuthInitializerState();
}

class _PostAuthInitializerState extends ConsumerState<_PostAuthInitializer> {
  bool _initialized = false;

  @override
  Widget build(BuildContext context) {
    final folder = ref.watch(folderProvider);
    if (folder != null && !_initialized) {
      _initialized = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        final drive = ref.read(driveProvider);
        if (!drive.isReady) {
          unawaited(ref.read(driveProvider.notifier).setRoot(
                DriveFolder(folder.id, folder.name),
              ));
        }
      });
    }
    return const HomePage();
  }
}
