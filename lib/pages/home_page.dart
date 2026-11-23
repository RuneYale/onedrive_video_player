/// [INPUT]: depends on AppLayout, showFolderPicker, DesktopShell, driveProvider, folderProvider, and tab pages
/// [OUTPUT]: provides HomePage adaptive app shell routing between desktop sidebar and mobile bottom nav with nested folder PopScope
/// [POS]: pages/ top-level authenticated workspace shell
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/layout/app_layout.dart';
import '../core/theme/smartisan_kit.dart';
import '../core/widgets/smartisan_extras.dart';
import '../core/widgets/states.dart';
import '../providers/drive_provider.dart';
import '../providers/folder_provider.dart';
import 'browser_page.dart';
import 'desktop/desktop_shell.dart';
import 'folder_picker_page.dart';
import 'recent_page.dart';
import 'settings_page.dart';

/// 应用主壳：桌面端切换为左侧导航栏工作区，移动端保留底部三栏导航。
class HomePage extends ConsumerStatefulWidget {
  const HomePage({super.key});

  @override
  ConsumerState<HomePage> createState() => _HomePageState();
}

class _HomePageState extends ConsumerState<HomePage> {
  int _index = 0;

  Future<void> _pickFolder() async {
    final picked = await showFolderPicker(context);
    if (picked == true && mounted) {
      showSToast(context, 'Video folder updated');
    }
  }

  @override
  Widget build(BuildContext context) {
    final folder = ref.watch(folderProvider);

    if (AppLayout.useDesktopLayout(context)) {
      return DesktopShell(
        selectedIndex: _index,
        onSelectTab: (i) => setState(() => _index = i),
        folder: folder,
        onPickFolder: () => unawaited(_pickFolder()),
      );
    }

    final canGoBackInBrowser =
        _index == 0 &&
        folder != null &&
        ref.watch(driveProvider.select((s) => s.canGoBack));

    return PopScope(
      canPop: !canGoBackInBrowser,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && canGoBackInBrowser) {
          unawaited(ref.read(driveProvider.notifier).goBack());
        }
      },
      child: Scaffold(
        backgroundColor: context.sp.page,
        body: IndexedStack(
          index: _index,
          children: [
            if (folder == null)
              _FolderPrompt(onPick: () => unawaited(_pickFolder()))
            else
              const BrowserPage(),
            RecentPage(onBrowseVideos: () => setState(() => _index = 0)),
            const SettingsPage(),
          ],
        ),
        bottomNavigationBar: Container(
          color: context.sp.card,
          child: SafeArea(
            top: false,
            child: SGlyphBottomNav(
              currentIndex: _index,
              onTap: (i) => setState(() => _index = i),
              items: const [
                SNavGlyphItem('Videos', SGlyphs.film),
                SNavGlyphItem('Recent', SGlyphs.history),
                SNavGlyphItem('Settings', SGlyphs.settings),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 移动端尚未选定媒体库目录时的空态引导。
class _FolderPrompt extends StatelessWidget {
  const _FolderPrompt({required this.onPick});

  final VoidCallback onPick;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      SafeArea(bottom: false, child: const SAppBar(title: 'Videos')),
      Expanded(
        child: EmptyState(
          icon: SGlyphs.folder,
          title: 'Select a video folder',
          message:
              'Choose a folder from your OneDrive to use as your video library.',
          actionLabel: 'Pick a folder',
          onAction: onPick,
        ),
      ),
    ],
  );
}
