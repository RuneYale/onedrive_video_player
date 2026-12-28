/**
 * [INPUT]: depends on Text, View, StyleProp, TextStyle from nsh; depends on GLYPH_FONT_FAMILY, SGlyphs, SGlyphName, and palette from ../theme/
 * [OUTPUT]: exports SGlyph icon component
 * [POS]: sole vector-glyph renderer in src/components/, used across navigation, toolbars, cards, and player controls
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View } from "nsh";
import type { StyleProp, TextStyle } from "nsh";
import { GLYPH_FONT_FAMILY, SGlyphs, type SGlyphName } from "../theme/glyphs";
import { palette } from "../theme/smartisan";

export interface SGlyphProps {
  name: SGlyphName;
  size?: number;
  color?: string;
  spin?: boolean;
  style?: StyleProp<TextStyle>;
}

export function SGlyph(props: SGlyphProps) {
  const box = () => props.size ?? 16;
  return (
    <View
      style={{
        width: box(),
        height: box(),
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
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
            ...(props.spin
              ? {
                  animationName: "spin" as const,
                  animationDuration: "900ms" as const,
                  animationIterationCount: "infinite" as const,
                  animationTimingFunction: "linear" as const,
                }
              : {}),
          },
          props.style,
        ]}
      >
        {SGlyphs[props.name]}
      </Text>
    </View>
  );
}
