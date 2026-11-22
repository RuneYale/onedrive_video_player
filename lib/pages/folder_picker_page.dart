/// [INPUT]: depends on AppLayout, DesktopDialogFrame/DesktopHoverRow/DesktopIconButton, DriveItem, GraphService, driveProvider, and folderProvider
/// [OUTPUT]: provides showFolderPicker adaptive entry, FolderPickerPage (mobile), and DesktopFolderPickerDialog (desktop)
/// [POS]: pages/ modal or dialog folder-tree picker for choosing the OneDrive video library root
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/errors/app_failure.dart';
import '../core/layout/app_layout.dart';
import '../core/models/drive_item.dart';
import '../core/theme/smartisan_kit.dart';
import '../core/widgets/desktop_widgets.dart';
import '../core/widgets/smartisan_extras.dart';
import '../core/widgets/states.dart';
import '../providers/drive_provider.dart';
import '../providers/folder_provider.dart';

// ============================================================================
// 自适应入口：桌面端弹出居中对话框，移动端维持全屏上推页
// ============================================================================

/// 打开 OneDrive 目录选择器，返回用户是否确认更换了媒体库目录。
Future<bool?> showFolderPicker(BuildContext context) {
  if (AppLayout.useDesktopLayout(context)) {
    final rootNav = Navigator.of(context, rootNavigator: true);
    final themes = InheritedTheme.capture(from: context, to: rootNav.context);
    return rootNav.push<bool>(
      SDialogRoute<bool>(
        barrierColor: context.sp.scrim,
        builder: (ctx) => themes.wrap(const DesktopFolderPickerDialog()),
      ),
    );
  }
  return Navigator.of(context).push<bool>(
    SModalPageRoute<bool>(builder: (_) => const FolderPickerPage()),
  );
}

// ============================================================================
// 目录选择器共享状态逻辑
// ============================================================================

class _PickerFolder {
  const _PickerFolder(this.id, this.name);
  final String id;
  final String name;
}

mixin _FolderPickerMixin<T extends ConsumerStatefulWidget>
    on ConsumerState<T> {
  final List<_PickerFolder> stack = [];
  List<DriveItem> items = const [];
  bool loading = true;
  AppFailure? error;
  int _loadGen = 0;

  bool get canGoBack => stack.length > 1;

  void initPicker() {
    stack.add(const _PickerFolder('root', 'OneDrive'));
    unawaited(loadFolders());
  }

  Future<void> loadFolders() async {
    final gen = ++_loadGen;
    setState(() {
      loading = true;
      error = null;
    });
    try {
      final graph = ref.read(graphServiceProvider);
      final fetched = await graph.listChildren(stack.last.id);
      if (!mounted || gen != _loadGen) return;
      setState(() {
        items = fetched.where((i) => i.isFolder).toList();
        loading = false;
      });
    } catch (e) {
      if (!mounted || gen != _loadGen) return;
      setState(() {
        error = AppFailure.from(e);
        loading = false;
      });
    }
  }

  void openFolder(DriveItem item) {
    stack.add(_PickerFolder(item.id, item.name));
    unawaited(loadFolders());
  }

  void goBack() {
    if (!canGoBack) return;
    stack.removeLast();
    unawaited(loadFolders());
  }

  void jumpTo(int index) {
    if (index < 0 || index >= stack.length - 1) return;
    stack.removeRange(index + 1, stack.length);
    unawaited(loadFolders());
  }

  Future<void> confirmSelection() async {
    final folder = stack.last;
    await ref
        .read(folderProvider.notifier)
        .select(SelectedFolder(id: folder.id, name: folder.name));
    await ref
        .read(driveProvider.notifier)
        .setRoot(DriveFolder(folder.id, folder.name));
    if (!mounted) return;
    Navigator.of(context).pop(true);
  }
}

// ============================================================================
// 桌面端对话框实现
// ============================================================================

/// 桌面端弹窗式目录选择器：面包屑导航 + 紧凑悬停列表 + 底部确认栏。
class DesktopFolderPickerDialog extends ConsumerStatefulWidget {
  const DesktopFolderPickerDialog({super.key});

  @override
  ConsumerState<DesktopFolderPickerDialog> createState() =>
      _DesktopFolderPickerDialogState();
}

class _DesktopFolderPickerDialogState
    extends ConsumerState<DesktopFolderPickerDialog>
    with _FolderPickerMixin {
  @override
  void initState() {
    super.initState();
    initPicker();
  }

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return DesktopDialogFrame(
      title: 'Choose Video Folder',
      maxWidth: 560,
      flushBody: true,
      onClose: () => Navigator.of(context).pop(false),
      body: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            height: 44,
            padding: const EdgeInsets.symmetric(horizontal: 10),
            decoration: BoxDecoration(
              color: p.card,
              border: Border(
                bottom: BorderSide(color: p.divider, width: SHair.md),
              ),
            ),
            child: Row(
              children: [
                DesktopIconButton(
                  icon: SGlyphs.arrowLeft,
                  size: 15,
                  boxSize: 28,
                  tooltip: 'Up one folder',
                  onTap: canGoBack ? goBack : null,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        for (var i = 0; i < stack.length; i++) ...[
                          if (i > 0)
                            Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 4,
                              ),
                              child: Icon(
                                SGlyphs.caretRight,
                                size: 11,
                                color: p.chevron,
                              ),
                            ),
                          _DialogBreadcrumbSegment(
                            label: stack[i].name,
                            isCurrent: i == stack.length - 1,
                            onTap: i == stack.length - 1
                                ? null
                                : () => jumpTo(i),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                const SizedBox(width: 6),
                DesktopIconButton(
                  icon: SGlyphs.refresh,
                  size: 15,
                  boxSize: 28,
                  tooltip: 'Refresh',
                  onTap: loading ? null : () => unawaited(loadFolders()),
                ),
              ],
            ),
          ),
          SizedBox(height: 336, child: _buildListBody(p)),
        ],
      ),
      actions: [
        Expanded(
          child: Text(
            'Library root: ${stack.last.name}',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: 12, color: p.subtitle),
          ),
        ),
        const SizedBox(width: 12),
        DesktopToolbarButton(
          label: 'Cancel',
          onTap: () => Navigator.of(context).pop(false),
        ),
        DesktopToolbarButton(
          label: 'Use this folder',
          primary: true,
          onTap: () => unawaited(confirmSelection()),
        ),
      ],
    );
  }

  Widget _buildListBody(SPalette p) {
    if (loading) return const LoadingState(label: 'Loading folders…');
    if (error != null) {
      return ErrorState(
        message: error!.message,
        detail: error!.detail,
        onRetry: () => unawaited(loadFolders()),
      );
    }
    if (items.isEmpty) {
      return const EmptyState(
        icon: SGlyphs.folder,
        title: 'No sub-folders here',
        message:
            'This folder contains no sub-folders. Click "Use this folder" below to select it.',
      );
    }
    return ListView.separated(
      padding: const EdgeInsets.symmetric(vertical: 4),
      itemCount: items.length,
      separatorBuilder: (_, _) =>
          Divider(height: SHair.md, thickness: SHair.md, color: p.divider),
      itemBuilder: (context, index) {
        final item = items[index];
        return DesktopHoverRow(
          minHeight: 44,
          padding: const EdgeInsets.symmetric(horizontal: 14),
          onTap: () => openFolder(item),
          builder: (context, hovered) => Row(
            children: [
              Icon(SGlyphs.folder, size: 18, color: p.accent),
              const SizedBox(width: 12),
              Expanded(
                child: Text(
                  item.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 14, color: p.title),
                ),
              ),
              Icon(
                SGlyphs.caretRight,
                size: 14,
                color: hovered ? p.titleOther : p.chevron,
              ),
            ],
          ),
        );
      },
    );
  }
}

class _DialogBreadcrumbSegment extends StatefulWidget {
  const _DialogBreadcrumbSegment({
    required this.label,
    required this.isCurrent,
    this.onTap,
  });

  final String label;
  final bool isCurrent;
  final VoidCallback? onTap;

  @override
  State<_DialogBreadcrumbSegment> createState() =>
      _DialogBreadcrumbSegmentState();
}

class _DialogBreadcrumbSegmentState extends State<_DialogBreadcrumbSegment> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    if (widget.isCurrent || widget.onTap == null) {
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 3),
        child: Text(
          widget.label,
          style: TextStyle(
            fontSize: 13,
            fontWeight: FontWeight.w600,
            color: p.title,
          ),
        ),
      );
    }
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: GestureDetector(
        onTap: widget.onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 3),
          decoration: BoxDecoration(
            color: _hovered ? p.cardPressed : Colors.transparent,
            borderRadius: BorderRadius.circular(SRadii.small),
          ),
          child: Text(
            widget.label,
            style: TextStyle(
              fontSize: 13,
              color: _hovered ? p.accent : p.subtitle,
            ),
          ),
        ),
      ),
    );
  }
}

// ============================================================================
// 移动端全屏页面实现（保留 Smartisan 原生交互）
// ============================================================================

/// 移动端全屏浏览 OneDrive 目录树并选定视频库根目录。
class FolderPickerPage extends ConsumerStatefulWidget {
  const FolderPickerPage({super.key});

  @override
  ConsumerState<FolderPickerPage> createState() => _FolderPickerPageState();
}

class _FolderPickerPageState extends ConsumerState<FolderPickerPage>
    with _FolderPickerMixin {
  @override
  void initState() {
    super.initState();
    initPicker();
  }

  @override
  Widget build(BuildContext context) => PopScope(
    // 系统返回键先逐级返回上级目录，根目录时才退出选择器。
    canPop: !canGoBack,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) goBack();
    },
    child: Scaffold(
      backgroundColor: context.sp.page,
      body: Column(
        children: [
          SafeArea(
            bottom: false,
            child: SAppBar(
              title: stack.last.name,
              onBack: () =>
                  canGoBack ? goBack() : Navigator.of(context).maybePop(),
            ),
          ),
          Expanded(child: _body()),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
              child: SButton(
                'Use this folder',
                onPressed: () => unawaited(confirmSelection()),
              ),
            ),
          ),
        ],
      ),
    ),
  );

  Widget _body() {
    if (loading) return const LoadingState(label: 'Loading folders…');
    if (error != null) {
      return ErrorState(
        message: error!.message,
        detail: error!.detail,
        onRetry: () => unawaited(loadFolders()),
      );
    }
    if (items.isEmpty) {
      return EmptyState(
        icon: SGlyphs.folder,
        title: 'No folders here',
        message:
            'This folder has no sub-folders. Pick another one, or use this '
            'folder as your video library.',
        actionLabel: 'Use this folder',
        onAction: () => unawaited(confirmSelection()),
      );
    }
    return SCardList(
      itemCount: items.length,
      itemBuilder: (context, index) {
        final item = items[index];
        return SmartisanTile(
          leading: const Icon(SGlyphs.folder),
          title: Text(item.name, maxLines: 1, overflow: TextOverflow.ellipsis),
          onTap: () => openFolder(item),
        );
      },
    );
  }
}
