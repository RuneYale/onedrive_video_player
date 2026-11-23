/// [INPUT]: depends on CachedNetworkImage and SPalette from ../theme/smartisan_kit.dart
/// [OUTPUT]: provides VideoThumb 16:9 thumbnail widget with optional bottom progress bar
/// [POS]: core/widgets shared thumbnail renderer used by browser, recent, search, and desktop cards
/// [PROTOCOL]: Update this header on change, then check GEMINI.md
library;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';

import '../theme/smartisan_kit.dart';

/// 16:9 视频缩略图：支持行内固定尺寸模式、桌面卡片铺满模式（[expand]）与底部播放进度条（[progress]）。
class VideoThumb extends StatelessWidget {
  const VideoThumb({
    super.key,
    this.url,
    this.width = 64,
    this.height = 36,
    this.glyph = SGlyphs.film,
    this.expand = false,
    this.borderRadius,
    this.cacheWidth,
    this.progress,
  });

  final String? url;
  final double width;
  final double height;
  final IconData glyph;
  final bool expand;
  final BorderRadius? borderRadius;
  final int? cacheWidth;
  final double? progress;

  @override
  Widget build(BuildContext context) {
    final p = context.sp;
    final radius =
        borderRadius ?? const BorderRadius.all(Radius.circular(SRadii.small));
    final hasImage = url != null && url!.isNotEmpty;
    final decodeWidth = cacheWidth ?? (expand ? 480 : (width * 3).round());
    final glyphWidget = _Glyph(glyph: glyph, size: expand ? 32 : 18);
    final media = hasImage
        ? CachedNetworkImage(
            imageUrl: url!,
            fit: BoxFit.cover,
            filterQuality: FilterQuality.medium,
            fadeInDuration: const Duration(milliseconds: 160),
            memCacheWidth: decodeWidth,
            placeholder: (_, _) => glyphWidget,
            errorWidget: (_, _, _) => glyphWidget,
          )
        : glyphWidget;
    final showProgress = progress != null && progress! > 0;

    return Container(
      width: expand ? null : width,
      height: expand ? null : height,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: p.pageStripe,
        borderRadius: radius,
        border: expand ? null : Border.all(color: p.border, width: SHair.xs),
      ),
      child: showProgress
          ? Stack(
              fit: StackFit.expand,
              children: [
                media,
                Positioned(
                  left: 0,
                  right: 0,
                  bottom: 0,
                  child: SizedBox(
                    height: 2.5,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: Colors.black.withValues(alpha: 0.45),
                      ),
                      child: FractionallySizedBox(
                        alignment: Alignment.centerLeft,
                        widthFactor: progress!.clamp(0.0, 1.0),
                        child: ColoredBox(color: p.accent),
                      ),
                    ),
                  ),
                ),
              ],
            )
          : media,
    );
  }
}

class _Glyph extends StatelessWidget {
  const _Glyph({required this.glyph, required this.size});

  final IconData glyph;
  final double size;

  @override
  Widget build(BuildContext context) =>
      Center(child: Icon(glyph, size: size, color: context.sp.iconDisabled));
}
