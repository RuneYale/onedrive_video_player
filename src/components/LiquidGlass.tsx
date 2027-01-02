/**
 * [INPUT]: depends on View, Text, signal from nsh; depends on StyleProp, ViewStyle, JSX from nsh; depends on SGlyphName from ../theme/glyphs; depends on GRadii, LiquidGlassVariant, SPRING_MORPH, SPRING_SNAPPY, liquidGlassStyle, tonal from ../theme/liquidGlass; depends on SGlyph from ./SGlyph
 * [OUTPUT]: exports LiquidGlassPane, GlassIconPill, ConnectedSegmentGroup, LiquidLensSwitch, and ShapeBadge
 * [POS]: reusable FlClash Liquid Glass component primitives in src/components/, backed by NSH native glassEffect, continuous corners, and spring transitions
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View } from "nsh";
import type { JSX, StyleProp, ViewStyle } from "nsh";
import type { SGlyphName } from "../theme/glyphs";
import {
  GRadii,
  type LiquidGlassVariant,
  SPRING_MORPH,
  SPRING_SNAPPY,
  liquidGlassStyle,
  tonal,
} from "../theme/liquidGlass";
import { SGlyph } from "./SGlyph";

// ============================================================================
// 1. Native Liquid Glass Surface Container
// ============================================================================

export interface LiquidGlassPaneProps {
  variant?: LiquidGlassVariant;
  interactive?: boolean;
  tint?: string;
  radius?: number;
  style?: StyleProp<ViewStyle>;
  children?: JSX.Element;
}

export function LiquidGlassPane(props: LiquidGlassPaneProps) {
  return (
    <View
      style={[
        liquidGlassStyle({
          variant: props.variant ?? "pill",
          interactive: props.interactive,
          tint: props.tint,
          radius: props.radius,
        }),
        props.style,
      ]}
    >
      {props.children}
    </View>
  );
}

// ============================================================================
// 2. Glass Icon Pill Button (Floating AppBars & Player OSD)
// ============================================================================

export interface GlassIconPillProps {
  icon: SGlyphName;
  label: string;
  text?: string;
  size?: number;
  iconSize?: number;
  active?: boolean;
  dark?: boolean;
  disabled?: boolean;
  spin?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function GlassIconPill(props: GlassIconPillProps) {
  const height = () => props.size ?? 32;
  const fg = () => {
    if (props.disabled) {
      return props.dark ? "rgba(255,255,255,0.34)" : tonal().muted;
    }
    if (props.active) return tonal().onPrimary;
    return props.dark ? "rgba(255,255,255,0.92)" : tonal().onSurface;
  };

  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      disabled={props.disabled}
      onPress={() => {
        if (!props.disabled) props.onPress?.();
      }}
      style={[
        {
          height: height(),
          minWidth: height(),
          paddingHorizontal: props.text ? 12 : 0,
          borderRadius: GRadii.pill,
          borderCurve: "continuous",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          backgroundColor: props.active ? tonal().primary : "transparent",
          opacity: props.disabled ? 0.42 : 1,
          cursor: props.disabled ? "not-allowed" : "pointer",
          transitionProperty: "background-color, transform, opacity",
          transitionTimingFunction: SPRING_SNAPPY,
        },
        props.style,
      ]}
      hoverStyle={
        props.disabled || props.active
          ? undefined
          : {
              backgroundColor: props.dark
                ? "rgba(255, 255, 255, 0.14)"
                : tonal().isDark
                  ? "rgba(255, 255, 255, 0.10)"
                  : "rgba(20, 28, 48, 0.06)",
              transform: "scale(1.04)",
            }
      }
      activeStyle={
        props.disabled
          ? undefined
          : {
              transform: "scale(0.95)",
            }
      }
    >
      <SGlyph
        name={props.icon}
        size={props.iconSize ?? 15}
        color={fg()}
        spin={props.spin}
      />
      <If when={props.text}>
        {(txt) => (
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: "600",
              color: fg(),
              userSelect: "none",
              numberOfLines: 1,
            }}
          >
            {txt()}
          </Text>
        )}
      </If>
    </View>
  );
}

// ============================================================================
// 3. FlClash ConnectedButtonGroup (Morphing Corner-Radius Segments)
// ============================================================================

export interface ConnectedSegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: SGlyphName;
}

export interface ConnectedSegmentGroupProps<T extends string> {
  options: readonly ConnectedSegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function ConnectedSegmentGroup<T extends string>(
  props: ConnectedSegmentGroupProps<T>,
) {
  const height = () => (props.compact ? 32 : 36);
  const px = () => (props.compact ? 11 : 14);

  return (
    <View
      role="tablist"
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 3,
        },
        props.style,
      ]}
    >
      <Each of={props.options} key={(o) => o.value}>
        {(opt, idx) => {
          const selected = () => props.value === opt().value;
          const isFirst = () => idx() === 0;
          const isLast = () => idx() === props.options.length - 1;
          const innerR = () => (props.compact ? 8 : 10);
          const outerR = () => (props.compact ? 16 : 18);

          return (
            <View
              role="tab"
              accessibilityLabel={opt().label}
              accessibilityState={{ selected: selected() }}
              onPress={() => props.onChange(opt().value)}
              style={{
                height: height(),
                paddingHorizontal: px(),
                borderCurve: "continuous",
                borderTopLeftRadius: selected() || isFirst() ? outerR() : innerR(),
                borderBottomLeftRadius: selected() || isFirst() ? outerR() : innerR(),
                borderTopRightRadius: selected() || isLast() ? outerR() : innerR(),
                borderBottomRightRadius: selected() || isLast() ? outerR() : innerR(),
                backgroundColor: selected() ? tonal().primary : tonal().block,
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                cursor: "pointer",
                transitionProperty: "background-color, border-radius, transform",
                transitionTimingFunction: SPRING_MORPH,
              }}
              hoverStyle={
                selected()
                  ? undefined
                  : {
                      backgroundColor: tonal().inset,
                      transform: "scale(1.03)",
                    }
              }
              activeStyle={{ transform: "scale(0.96)" }}
            >
              <If when={opt().icon}>
                {(ic) => (
                  <SGlyph
                    name={ic()}
                    size={props.compact ? 13 : 14}
                    color={selected() ? tonal().onPrimary : tonal().onSurfaceVariant}
                  />
                )}
              </If>
              <Text
                style={{
                  fontSize: props.compact ? 12 : 12.5,
                  fontWeight: "600",
                  color: selected() ? tonal().onPrimary : tonal().onSurfaceVariant,
                  userSelect: "none",
                  numberOfLines: 1,
                }}
              >
                {opt().label}
              </Text>
            </View>
          );
        }}
      </Each>
    </View>
  );
}

// ============================================================================
// 4. FlClash / iOS 26 Liquid Lens Switch (52x32 track + lifted clear glass thumb)
// ============================================================================

export interface LiquidLensSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label?: string;
}

export function LiquidLensSwitch(props: LiquidLensSwitchProps) {
  return (
    <View
      role="switch"
      accessibilityLabel={props.label}
      accessibilityState={{ checked: props.checked, disabled: props.disabled }}
      disabled={props.disabled}
      onPress={() => {
        if (!props.disabled) props.onChange(!props.checked);
      }}
      style={{
        width: 52,
        height: 32,
        borderRadius: 16,
        borderCurve: "continuous",
        backgroundColor: props.checked ? tonal().primary : tonal().inset,
        justifyContent: "center",
        padding: 4,
        opacity: props.disabled ? 0.45 : 1,
        cursor: props.disabled ? "not-allowed" : "pointer",
        position: "relative",
        transitionProperty: "background-color, transform",
        transitionTimingFunction: SPRING_SNAPPY,
      }}
      activeStyle={props.disabled ? undefined : { transform: "scale(0.96)" }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 999,
          position: "absolute",
          top: 4,
          left: props.checked ? 24 : 4,
          backgroundColor: props.checked
            ? tonal().onPrimary
            : tonal().onSurfaceVariant,
          glassEffect: "clear interactive",
          glassTintColor: props.checked
            ? tonal().onPrimary
            : tonal().onSurfaceVariant,
          boxShadow:
            "inset 0 1px 0.6px rgba(255,255,255,0.48), 0 2px 6px rgba(0, 0, 0, 0.22)",
          transitionProperty: "left, background-color, transform",
          transitionTimingFunction: SPRING_SNAPPY,
        }}
      />
    </View>
  );
}

// ============================================================================
// 5. FlClash ShapeBadge (Continuous squircle icon container)
// ============================================================================

export interface ShapeBadgeProps {
  icon: SGlyphName;
  tone?: "default" | "primary" | "tint" | "danger" | "success";
  size?: number;
  iconSize?: number;
  style?: StyleProp<ViewStyle>;
}

export function ShapeBadge(props: ShapeBadgeProps) {
  const box = () => props.size ?? 38;
  const tone = () => props.tone ?? "default";

  const bg = () => {
    switch (tone()) {
      case "primary":
        return tonal().primary;
      case "tint":
        return tonal().primaryContainer;
      case "danger":
        return tonal().dangerContainer;
      case "success":
        return tonal().successContainer;
      default:
        return tonal().block;
    }
  };

  const fg = () => {
    switch (tone()) {
      case "primary":
        return tonal().onPrimary;
      case "tint":
        return tonal().onPrimaryContainer;
      case "danger":
        return tonal().danger;
      case "success":
        return tonal().success;
      default:
        return tonal().onSurfaceVariant;
    }
  };

  return (
    <View
      style={[
        {
          width: box(),
          height: box(),
          borderRadius: Math.round(box() * 0.34),
          borderCurve: "continuous",
          backgroundColor: bg(),
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          transitionProperty: "background-color",
          transitionDuration: 200,
        },
        props.style,
      ]}
    >
      <SGlyph name={props.icon} size={props.iconSize ?? Math.round(box() * 0.48)} color={fg()} />
    </View>
  );
}
