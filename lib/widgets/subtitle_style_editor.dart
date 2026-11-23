/// [INPUT]: depends on AppLayout, DesktopDialogFrame, SubtitleStyle, AppTheme, and subtitleStyleProvider
/// [OUTPUT]: provides SubtitleStyleStudio embeddable live editor, SubtitleStyleEditorPage, and showSubtitleStyleEditor
/// [POS]: widgets/ real-time subtitle appearance studio shared by desktop Settings, player dialog, and mobile page
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/layout/app_layout.dart';
import '../core/models/subtitle_style.dart';
import '../core/theme/app_theme.dart';
import '../core/theme/smartisan_kit.dart';
import '../core/widgets/desktop_widgets.dart';
import '../providers/subtitle_style_provider.dart';

// ============================================================================
// 自适应入口：桌面端弹窗、移动端推入整页
// ============================================================================

/// 打开字幕外观编辑器，调整即时生效到播放器并自动持久化。
Future<void> showSubtitleStyleEditor(BuildContext context) {
  if (AppLayout.useDesktopLayout(context)) {
    final rootNav = Navigator.of(context, rootNavigator: true);
    final themes = InheritedTheme.capture(from: context, to: rootNav.context);
    return rootNav.push<void>(
      SDialogRoute<void>(
        barrierColor: context.sp.scrim,
        builder: (ctx) => themes.wrap(
          DesktopDialogFrame(
            title: 'Subtitle appearance',
            maxWidth: 860,
            maxHeight: 580,
            body: const SubtitleStyleStudio(sideBySide: true),
            actions: [
              DesktopToolbarButton(
                label: 'Done',
                primary: true,
                onTap: () => Navigator.of(ctx).pop(),
              ),
            ],
          ),
        ),
      ),
    );
  }
  return Navigator.of(context).push<void>(
    SModalPageRoute<void>(builder: (_) => const SubtitleStyleEditorPage()),
  );
}

// ============================================================================
// 可复用字幕外观工作室组件（支持分栏弹窗 / 设置页嵌入 / 移动端竖排）
// ============================================================================

class SubtitleStyleStudio extends ConsumerWidget {
  const SubtitleStyleStudio({
    super.key,
    this.sideBySide = false,
    this.embedded = false,
  });

  /// 桌面弹窗内使用左右分栏（左侧固定 16:9 实时预览，右侧滚动调节项）。
  final bool sideBySide;

  /// 嵌入设置页时去除多余外边距并提升预览高度。
  final bool embedded;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final style = ref.watch(subtitleStyleProvider);
    final notifier = ref.read(subtitleStyleProvider.notifier);

    if (sideBySide) {
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 340,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                AspectRatio(
                  aspectRatio: 16 / 9,
                  child: _Preview(style: style, height: null),
                ),
                const SizedBox(height: 10),
                Text(
                  'Live preview applies to plain-text subtitles (SRT/VTT). ASS/SSA files retain their embedded styles.',
                  style: TextStyle(
                    fontSize: 12,
                    height: 1.45,
                    color: context.sp.subtitle,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 20),
          Expanded(
            child: SingleChildScrollView(
              child: _ControlsColumn(
                style: style,
                notifier: notifier,
                sectionMargin: EdgeInsets.zero,
                sectionMaxWidth: double.infinity,
              ),
            ),
          ),
        ],
      );
    }

    final margin = embedded
        ? EdgeInsets.zero
        : const EdgeInsets.symmetric(horizontal: 12);
    final maxWidth = embedded ? double.infinity : 720.0;

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: margin,
          child: _Preview(style: style, height: embedded ? 156 : 120),
        ),
        const SizedBox(height: 14),
        _ControlsColumn(
          style: style,
          notifier: notifier,
          sectionMargin: margin,
          sectionMaxWidth: maxWidth,
        ),
      ],
    );
  }
}

class _ControlsColumn extends StatelessWidget {
  const _ControlsColumn({
    required this.style,
    required this.notifier,
    required this.sectionMargin,
    required this.sectionMaxWidth,
  });

  final SubtitleStyle style;
  final SubtitleStyleNotifier notifier;
  final EdgeInsetsGeometry sectionMargin;
  final double sectionMaxWidth;

  @override
  Widget build(BuildContext context) {
    void update(SubtitleStyle next) => unawaited(notifier.update(next));

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SmartisanListSection(
          header: 'Text',
          margin: sectionMargin,
          maxWidth: sectionMaxWidth,
          children: [
            _SliderTile(
              label: 'Size',
              valueText: style.fontSize.toStringAsFixed(0),
              value: style.fontSize,
              min: 12,
              max: 64,
              onChanged: (v) => update(style.copyWith(fontSize: v)),
            ),
            _SliderTile(
              label: 'Line height',
              valueText: style.lineHeight.toStringAsFixed(2),
              value: style.lineHeight,
              min: 1,
              max: 2.5,
              onChanged: (v) => update(style.copyWith(lineHeight: v)),
            ),
            _WeightTile(
              value: style.fontWeight,
              onChanged: (w) => update(style.copyWith(fontWeight: w)),
            ),
            _ColorTile(
              label: 'Text color',
              color: style.color,
              onColor: (c) => update(style.copyWith(color: c)),
            ),
          ],
        ),
        const SizedBox(height: 14),
        SmartisanListSection(
          header: 'Background',
          margin: sectionMargin,
          maxWidth: sectionMaxWidth,
          children: [
            SmartisanTile(
              title: const Text('Show background'),
              trailing: SSwitch(
                value: style.showBackground,
                onChanged: (v) => update(style.copyWith(showBackground: v)),
              ),
            ),
            if (style.showBackground)
              _ColorTile(
                label: 'Background color',
                color: style.backgroundColor,
                onColor: (c) => update(style.copyWith(backgroundColor: c)),
              ),
          ],
        ),
        const SizedBox(height: 14),
        SmartisanListSection(
          header: 'Outline',
          margin: sectionMargin,
          maxWidth: sectionMaxWidth,
          children: [
            SmartisanTile(
              title: const Text('Enable outline'),
              trailing: SSwitch(
                value: style.outlineEnabled,
                onChanged: (v) => update(style.copyWith(outlineEnabled: v)),
              ),
            ),
            if (style.outlineEnabled) ...[
              _SliderTile(
                label: 'Outline width',
                valueText: style.outlineWidth.toStringAsFixed(1),
                value: style.outlineWidth,
                min: 0.5,
                max: 6,
                onChanged: (v) => update(style.copyWith(outlineWidth: v)),
              ),
              _ColorTile(
                label: 'Outline color',
                color: style.outlineColor,
                onColor: (c) => update(style.copyWith(outlineColor: c)),
              ),
            ],
          ],
        ),
        const SizedBox(height: 18),
        SmartisanListSection(
          margin: sectionMargin,
          maxWidth: sectionMaxWidth,
          children: [
            SmartisanTile(
              title: const Text('Reset to defaults'),
              showChevron: false,
              onTap: () {
                unawaited(notifier.reset());
                showSToast(context, 'Subtitle style reset');
              },
            ),
          ],
        ),
      ],
    );
  }
}

// ============================================================================
// 移动端整页字幕编辑器（保留路由与测试兼容性）
// ============================================================================

class SubtitleStyleEditorPage extends StatelessWidget {
  const SubtitleStyleEditorPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: context.sp.page,
      body: Column(
        children: [
          SafeArea(
            bottom: false,
            child: SAppBar(
              title: 'Subtitle appearance',
              onBack: () => unawaited(Navigator.of(context).maybePop()),
              actions: [
                SButton(
                  'Done',
                  kind: SButtonKind.small,
                  expand: false,
                  onPressed: () => unawaited(Navigator.of(context).maybePop()),
                ),
              ],
            ),
          ),
          Expanded(
            child: ListView(
              padding: const EdgeInsets.only(top: 12, bottom: 30),
              children: const [SubtitleStyleStudio()],
            ),
          ),
        ],
      ),
    );
  }
}

// ============================================================================
// 预览板与控件单元
// ============================================================================

class _Preview extends StatelessWidget {
  const _Preview({required this.style, required this.height});

  final SubtitleStyle style;
  final double? height;

  @override
  Widget build(BuildContext context) => Container(
    height: height,
    clipBehavior: Clip.antiAlias,
    decoration: BoxDecoration(
      color: AppTheme.playerSurface,
      borderRadius: BorderRadius.circular(SRadii.md),
      border: Border.all(color: context.sp.border, width: SHair.md),
    ),
    child: Stack(
      children: [
        Center(
          child: Icon(
            SGlyphs.film,
            size: 64,
            color: Colors.white.withValues(alpha: .06),
          ),
        ),
        Align(
          alignment: Alignment.bottomCenter,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(14, 0, 14, 12),
            child: _StyledText(
              text: 'This is how your subtitles will look.',
              style: style,
            ),
          ),
        ),
      ],
    ),
  );
}

class _StyledText extends StatelessWidget {
  const _StyledText({required this.text, required this.style});

  final String text;
  final SubtitleStyle style;

  @override
  Widget build(BuildContext context) {
    final base = TextStyle(
      fontSize: style.fontSize,
      fontWeight: style.fontWeight,
      color: style.color,
      height: style.lineHeight,
      background: style.showBackground
          ? (Paint()..color = style.backgroundColor)
          : null,
    );
    if (!style.outlineEnabled) {
      return Text(
        text,
        textAlign: TextAlign.center,
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: base,
      );
    }
    final shadows = <Shadow>[
      for (final o in const [
        Offset(1, 0),
        Offset(-1, 0),
        Offset(0, 1),
        Offset(0, -1),
        Offset(1, 1),
        Offset(-1, -1),
        Offset(1, -1),
        Offset(-1, 1),
      ])
        Shadow(
          color: style.outlineColor,
          offset: o * style.outlineWidth,
          blurRadius: 0,
        ),
    ];
    return Text(
      text,
      textAlign: TextAlign.center,
      maxLines: 2,
      overflow: TextOverflow.ellipsis,
      style: base.copyWith(shadows: shadows),
    );
  }
}

class _SliderTile extends StatelessWidget {
  const _SliderTile({
    required this.label,
    required this.valueText,
    required this.value,
    required this.min,
    required this.max,
    required this.onChanged,
  });

  final String label;
  final String valueText;
  final double value;
  final double min;
  final double max;
  final ValueChanged<double> onChanged;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  style: TextStyle(fontSize: 16, color: p.title),
                ),
              ),
              Text(
                valueText,
                style: TextStyle(
                  fontSize: 13,
                  color: p.subtitleOther,
                  fontFeatures: AppTheme.tabularFigures,
                ),
              ),
            ],
          ),
          const SizedBox(height: 4),
          SSlider(
            value: ((value - min) / (max - min)).clamp(0.0, 1.0),
            onChanged: (v) => onChanged(min + v * (max - min)),
          ),
        ],
      ),
    );
  }
}

class _WeightTile extends StatelessWidget {
  const _WeightTile({required this.value, required this.onChanged});

  final FontWeight value;
  final ValueChanged<FontWeight> onChanged;

  static const _options = <(FontWeight, String)>[
    (FontWeight.w400, 'Regular'),
    (FontWeight.w500, 'Medium'),
    (FontWeight.w600, 'Semi'),
    (FontWeight.w700, 'Bold'),
  ];

  @override
  Widget build(BuildContext context) {
    final index = _options.indexWhere((o) => o.$1 == value);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      child: Row(
        children: [
          Expanded(
            child: Text(
              'Weight',
              style: TextStyle(fontSize: 16, color: context.sp.title),
            ),
          ),
          STabs(
            labels: [for (final o in _options) o.$2],
            selected: index < 0 ? 2 : index,
            tabWidth: 62,
            onChanged: (i) => onChanged(_options[i].$1),
          ),
        ],
      ),
    );
  }
}

class _ColorTile extends StatelessWidget {
  const _ColorTile({
    required this.label,
    required this.color,
    required this.onColor,
  });

  final String label;
  final Color color;
  final ValueChanged<Color> onColor;

  static const swatches = <Color>[
    Color(0xFFFFFFFF),
    Color(0xFF000000),
    Color(0xFFFFEB3B),
    Color(0xFFFFC107),
    Color(0xFFFF5722),
    Color(0xFFE91E63),
    Color(0xFF2196F3),
    Color(0xFF4CAF50),
    Color(0x00000000),
    Color(0xB3000000),
    Color(0x80000000),
  ];

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: TextStyle(fontSize: 16, color: p.title)),
          const SizedBox(height: 10),
          Wrap(
            spacing: 10,
            runSpacing: 10,
            children: [
              for (final c in swatches)
                _Swatch(
                  color: c,
                  selected: c.toARGB32() == color.toARGB32(),
                  onTap: () => onColor(c),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _Swatch extends StatefulWidget {
  const _Swatch({
    required this.color,
    required this.selected,
    required this.onTap,
  });

  final Color color;
  final bool selected;
  final VoidCallback onTap;

  @override
  State<_Swatch> createState() => _SwatchState();
}

class _SwatchState extends State<_Swatch> {
  bool _hovered = false;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final shown = Color.alphaBlend(widget.color, p.card);
    return MouseRegion(
      cursor: SystemMouseCursors.click,
      onEnter: (_) => setState(() => _hovered = true),
      onExit: (_) => setState(() => _hovered = false),
      child: GestureDetector(
        onTap: widget.onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 100),
          width: 28,
          height: 28,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: shown,
            border: Border.all(
              color: widget.selected
                  ? p.accent
                  : _hovered
                  ? p.titleOther
                  : p.border,
              width: widget.selected
                  ? 2.2
                  : _hovered
                  ? 1.4
                  : SHair.md,
            ),
          ),
        ),
      ),
    );
  }
}
