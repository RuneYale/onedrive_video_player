/**
 * [INPUT]: depends on Text, View, StyleProp, TextStyle from nsh; depends on GLYPH_FONT_FAMILY, SGlyphs, SGlyphName, and palette from ../theme/
 * [OUTPUT]: exports SGlyph icon component and SSpinner geometric circular loading indicator
 * [POS]: sole vector-glyph & spinner renderer in src/components/, used across navigation, toolbars, cards, and player controls
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View } from "nsh";
import type { StyleProp, TextStyle } from "nsh";
import { GLYPH_FONT_FAMILY, SGlyphs, type SGlyphName } from "../theme/glyphs";
import { palette } from "../theme/smartisan";

export interface SSpinnerProps {
  size?: number;
  color?: string;
  spin?: boolean;
}

export interface SGlyphProps {
  name: SGlyphName;
  size?: number;
  color?: string;
  spin?: boolean;
  style?: StyleProp<TextStyle>;
}

/** Derives a subtle ring track color from a foreground hex/rgb(a) color. */
function withAlpha(color: string, alpha: number): string {
  const trimmed = color.trim();
  if (trimmed.startsWith("#")) {
    const hex = trimmed.slice(1);
    if (hex.length === 3) {
      const r = parseInt(hex[0]! + hex[0]!, 16);
      const g = parseInt(hex[1]! + hex[1]!, 16);
      const b = parseInt(hex[2]! + hex[2]!, 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
    } else if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return `rgba(${r}, ${g}, ${b}, ${alpha})`;
      }
    }
  }
  const rgb = trimmed.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgb) {
    return `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${alpha})`;
  }
  return `rgba(128, 128, 128, ${alpha})`;
}

/**
 * Pure geometric circular spinner rendered with native Direct2D ring borders.
 * Avoids the filled-disc Phosphor `circle-notch-fill` glyph and guarantees
 * exact center-axis rotation at every size.
 */
export function SSpinner(props: SSpinnerProps) {
  const size = () => props.size ?? 16;
  const stroke = () => Math.max(1.5, Math.min(3, Math.round(size() * 0.13 * 2) / 2));
  const fg = () => props.color ?? palette().accent;
  const spinning = () => props.spin ?? true;

  return (
    <View
      style={{
        width: size(),
        height: size(),
        flexShrink: 0,
        borderRadius: size() / 2,
        borderWidth: stroke(),
        borderColor: withAlpha(fg(), 0.22),
        borderTopColor: fg(),
        transformOrigin: "50% 50%",
        animationName: spinning() ? "spin" : "none",
        animationDuration: "800ms",
        animationIterationCount: "infinite",
        animationTimingFunction: "linear",
      }}
    />
  );
}

export function SGlyph(props: SGlyphProps) {
  const box = () => props.size ?? 16;
  // In smartisan_glyphs.ttf (256 UPM), `play` (U+E025) spans x=[64,240] (cx=152 vs 128),
  // leaving 4x more space on the left than the right. Shift left by 20/256 so the
  // triangle sits optically centered inside circular and square play buttons.
  const playOffsetX = () =>
    props.name === "play" ? Math.round((box() * 20) / 256 * 2) / 2 : 0;

  return (
    <If
      when={props.name === "loading"}
      else={
        <View
          style={{
            width: box(),
            height: box(),
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            transformOrigin: "50% 50%",
            animationName: props.spin ? "spin" : "none",
            animationDuration: "850ms",
            animationIterationCount: "infinite",
            animationTimingFunction: "linear",
          }}
        >
          <Text
            allowFontScaling={false}
            style={[
              {
                fontFamily: GLYPH_FONT_FAMILY,
                fontSize: box(),
                lineHeight: box(),
                color: props.color ?? palette().icon,
                textAlign: "center",
                userSelect: "none",
                ...(playOffsetX() > 0
                  ? { marginLeft: -playOffsetX(), marginRight: playOffsetX() }
                  : {}),
              },
              props.style,
            ]}
          >
            {SGlyphs[props.name]}
          </Text>
        </View>
      }
    >
      <SSpinner
        size={box()}
        color={props.color ?? palette().icon}
        spin={props.spin ?? true}
      />
    </If>
  );
}
