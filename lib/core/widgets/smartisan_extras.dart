/// [INPUT]: depends on SMotion, SPalette, SRadii/SHair, SDivider, and SPressable from smartisan/
/// [OUTPUT]: provides SBarGlyphButton, SNavGlyphItem, SGlyphBottomNav, SCardList, and SCard
/// [POS]: core/widgets/ Smartisan app-level extensions bridging SGlyphs and lazy list chrome without editing vendored smartisan/
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'package:material_ui/material_ui.dart';

import '../../smartisan/smartisan_motion.dart' show SMotion;
import '../../smartisan/smartisan_palette.dart';
import '../../smartisan/smartisan_theme.dart' show SRadii, SHair;
import '../../smartisan/smartisan_widgets.dart' show SDivider, SPressable;

/// Bar icon button for the `SGlyphs` font — the kit's [SIconButtonPlain]
/// behaviour (resting tint, darkens and springs to 1.33x while held, no
/// background highlight) for the solid glyphs this app uses in app bars.
class SBarGlyphButton extends StatelessWidget {
  const SBarGlyphButton({
    super.key,
    required this.icon,
    required this.onTap,
    this.size = 24,
    this.color,
    this.semanticLabel,
  });

  final IconData icon;
  final VoidCallback onTap;
  final double size;
  final Color? color;

  /// Screen-reader label (icon-only buttons have no text of their own).
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final base = color ?? IconTheme.of(context).color ?? context.sp.icon;
    final light = base.computeLuminance() > .6;
    return Semantics(
      button: true,
      label: semanticLabel,
      child: SPressable(
        onTap: onTap,
        builder: (context, p) => AnimatedScale(
          scale: p ? SMotion.barIconScale : 1,
          duration: SMotion.barIconSpring,
          curve: Curves.easeOutBack,
          child: ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 34, minHeight: 40),
            child: ColoredBox(
              color: Colors.transparent,
              child: Center(
                widthFactor: 1,
                heightFactor: 1,
                child: Icon(
                  icon,
                  size: size,
                  color: !p
                      ? base
                      : light
                      ? base.withValues(alpha: .7)
                      : Color.lerp(base, const Color(0xFF000000), .35),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// One item of [SGlyphBottomNav].
class SNavGlyphItem {
  const SNavGlyphItem(this.label, this.icon);
  final String label;
  final IconData icon;
}

/// Bottom navigation (54dp) for glyph icons: selected 28dp #636363 / others
/// 22dp pale grey, exactly like the kit's [SBottomNav] — which only accepts its
/// own vector [SIcons].
class SGlyphBottomNav extends StatelessWidget {
  const SGlyphBottomNav({
    super.key,
    required this.items,
    required this.currentIndex,
    required this.onTap,
  });

  final List<SNavGlyphItem> items;
  final int currentIndex;
  final ValueChanged<int> onTap;

  @override
  Widget build(BuildContext context) => Container(
    height: 54,
    color: context.sp.card,
    child: Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        for (var i = 0; i < items.length; i++) ...[
          if (i > 0) const SizedBox(width: 24),
          Semantics(
            button: true,
            selected: i == currentIndex,
            label: items[i].label,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () => onTap(i),
              child: SizedBox(
                width: 72,
                height: 48,
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    SizedBox(
                      height: 28,
                      child: Center(
                        child: Icon(
                          items[i].icon,
                          size: i == currentIndex ? 28 : 22,
                          color: i == currentIndex
                              ? context.sp.titleOther
                              : context.sp.iconDisabled,
                        ),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      items[i].label,
                      maxLines: 1,
                      softWrap: false,
                      overflow: TextOverflow.visible,
                      style: TextStyle(
                        fontSize: 10,
                        height: 1.15,
                        color: i == currentIndex
                            ? context.sp.titleOther
                            : context.sp.subtitleOther,
                        fontFamilyFallback: const [
                          'Smartisan Compact',
                          'Inter',
                          'Noto Sans CJK SC',
                          'Microsoft YaHei',
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ],
    ),
  );
}

/// Grouped-list card around a lazy list: the [SListGroup] chrome (white
/// surface, 0.8dp hairline border, 10dp radius, the kit's soft card shadow and
/// hairline row dividers) for folders that can hold hundreds of videos — the
/// kit's own group builds every row up front.
class SCardList extends StatelessWidget {
  const SCardList({
    super.key,
    required this.itemCount,
    required this.itemBuilder,
    this.controller,
    this.physics,
    this.storageKey,
    this.padding = const EdgeInsets.fromLTRB(12, 8, 12, 24),
    this.maxWidth = 720,
  });

  final int itemCount;
  final NullableIndexedWidgetBuilder itemBuilder;
  final ScrollController? controller;
  final ScrollPhysics? physics;

  /// Identifies the list for [PageStorage]: every folder remembers its own
  /// scroll offset, so switching folders starts at the top while going back
  /// restores where you were.
  final String? storageKey;
  final EdgeInsetsGeometry padding;

  /// Cards stay phone-sized and centred on a desktop window instead of
  /// stretching a row across the whole screen.
  final double maxWidth;

  @override
  Widget build(BuildContext context) {
    const radius = BorderRadius.all(Radius.circular(SRadii.button));
    return Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: Padding(
          padding: padding,
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: radius,
              boxShadow: context.sp.cardShadow,
            ),
            child: Material(
              color: context.sp.card,
              clipBehavior: Clip.antiAlias,
              shape: RoundedRectangleBorder(
                borderRadius: radius,
                side: BorderSide(color: context.sp.border, width: SHair.md),
              ),
              child: ListView.separated(
                key: storageKey == null
                    ? null
                    : PageStorageKey<String>(storageKey!),
                controller: controller,
                physics: physics,
                padding: EdgeInsets.zero,
                itemCount: itemCount,
                itemBuilder: itemBuilder,
                separatorBuilder: (_, _) => const SDivider(),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// A card with side padding and the kit's shadow/border, for arbitrary content
/// (grids, previews) that isn't a list of rows.
class SCard extends StatelessWidget {
  const SCard({
    super.key,
    required this.child,
    this.padding = EdgeInsets.zero,
    this.maxWidth = 720,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final double maxWidth;

  @override
  Widget build(BuildContext context) {
    const radius = BorderRadius.all(Radius.circular(SRadii.button));
    return Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: Padding(
          padding: padding,
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: radius,
              boxShadow: context.sp.cardShadow,
            ),
            child: Material(
              color: context.sp.card,
              clipBehavior: Clip.antiAlias,
              shape: RoundedRectangleBorder(
                borderRadius: radius,
                side: BorderSide(color: context.sp.border, width: SHair.md),
              ),
              child: child,
            ),
          ),
        ),
      ),
    );
  }
}
