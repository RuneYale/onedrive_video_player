/**
 * [INPUT]: depends on View, Text, Overlay, signal from nsh; depends on palette, SRadii, SSpace, SType, SHair from ../theme/smartisan; depends on SGlyph
 * [OUTPUT]: exports SPrimaryButton, SSecondaryButton, SIconButton, SSegmentedControl, SSectionTitle, SCardSection, SListRow, SStateView, toastStore, and ToastHost
 * [POS]: foundational Smartisan OS control kit in src/components/, shared across all desktop pages and modals
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Overlay, Text, View, signal } from "nsh";
import type { JSX, StyleProp, ViewStyle } from "nsh";
import type { SGlyphName } from "../theme/glyphs";
import { SHair, SRadii, SSpace, SType, palette } from "../theme/smartisan";
import { SGlyph } from "./SGlyph";

// ============================================================================
// Toast Store & Host (Warm-Beige Smartisan Pill)
// ============================================================================

const toastMessage = signal<string | null>(null);
let toastTimer: number | undefined;

export const toastStore = {
  message: toastMessage,
  show(message: string, durationMs = 2400): void {
    if (toastTimer !== undefined) {
      clearTimeout(toastTimer);
      toastTimer = undefined;
    }
    toastMessage.set(message);
    toastTimer = setTimeout(() => {
      toastMessage.set(null);
      toastTimer = undefined;
    }, durationMs);
  },
  hide(): void {
    if (toastTimer !== undefined) {
      clearTimeout(toastTimer);
      toastTimer = undefined;
    }
    toastMessage.set(null);
  },
};

export function ToastHost() {
  return (
    <If when={toastMessage()}>
      {(msg) => (
        <Overlay
          style={{
            position: "fixed",
            left: 0,
            right: 0,
            bottom: 32,
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
          }}
        >
          <View
            style={{
              paddingHorizontal: SSpace.md,
              paddingVertical: SSpace.sm,
              borderRadius: SRadii.sm,
              backgroundColor: palette().toastTop,
              backgroundImage: palette().toastGradient,
              borderWidth: SHair.thin,
              borderColor: palette().toastBorder,
              boxShadow: palette().cardShadow,
              maxWidth: 460,
            }}
          >
            <Text
              style={{
                fontSize: SType.body,
                fontWeight: "600",
                color: palette().toastText,
                textAlign: "center",
                userSelect: "none",
                numberOfLines: 2,
                textOverflow: "ellipsis",
              }}
            >
              {msg()}
            </Text>
          </View>
        </Overlay>
      )}
    </If>
  );
}

// ============================================================================
// Primary & Secondary Smartisan Buttons (Subtle Gradient, Crisp Hairline, No Ripple)
// ============================================================================

export interface SButtonProps {
  label: string;
  icon?: SGlyphName;
  onPress?: () => void;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function SPrimaryButton(props: SButtonProps) {
  const isDisabled = () => Boolean(props.disabled || props.loading);
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      disabled={isDisabled()}
      onPress={() => {
        if (!isDisabled()) props.onPress?.();
      }}
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: SSpace.xs,
          height: props.compact ? 30 : 36,
          paddingHorizontal: props.compact ? SSpace.sm : SSpace.md,
          borderRadius: SRadii.sm,
          backgroundColor: palette().accent,
          backgroundImage: palette().primaryGradient,
          borderWidth: SHair.thin,
          borderColor: palette().accentBorder,
          boxShadow: palette().buttonShadow,
          cursor: isDisabled() ? "not-allowed" : "pointer",
          ...(props.fullWidth ? { width: "100%" } : {}),
        },
        props.style,
      ]}
      hoverStyle={{
        opacity: 0.95,
      }}
      activeStyle={{
        backgroundImage: palette().primaryPressedGradient,
        borderColor: palette().accentBorderPressed,
      }}
      disabledStyle={{
        opacity: 0.4,
      }}
    >
      <If when={props.loading}>
        <SGlyph name="loading" size={props.compact ? 13 : 14} color="#FFFFFF" spin />
      </If>
      <If when={props.loading ? null : props.icon}>
        {(ic) => <SGlyph name={ic()} size={props.compact ? 13 : 14} color="#FFFFFF" />}
      </If>
      <Text
        style={{
          fontSize: props.compact ? SType.body : SType.label,
          fontWeight: "600",
          color: "#FFFFFF",
          userSelect: "none",
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

export interface SSecondaryButtonProps extends SButtonProps {
  danger?: boolean;
  active?: boolean;
  dark?: boolean;
}

export function SSecondaryButton(props: SSecondaryButtonProps) {
  const isDisabled = () => Boolean(props.disabled || props.loading);
  const fgColor = () => {
    // Destructive actions stay calm at rest; confirmation dialogs own primary red emphasis.
    if (props.danger) return palette().titleOther;
    if (props.active) return props.dark ? "#FFFFFF" : palette().accentText;
    if (props.dark) return "rgba(255, 255, 255, 0.90)";
    return palette().title;
  };

  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      disabled={isDisabled()}
      onPress={() => {
        if (!isDisabled()) props.onPress?.();
      }}
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: SSpace.xs,
          height: props.compact ? 30 : 36,
          paddingHorizontal: props.compact ? SSpace.sm : SSpace.md,
          borderRadius: SRadii.sm,
          backgroundColor: props.dark
            ? props.active
              ? "rgba(91, 135, 235, 0.28)"
              : "rgba(255, 255, 255, 0.10)"
            : props.active
              ? palette().accentTint
              : palette().card,
          backgroundImage:
            props.active || props.dark ? undefined : palette().secondaryGradient,
          borderWidth: SHair.thin,
          borderColor: props.dark
            ? props.active
              ? palette().accent
              : "rgba(255, 255, 255, 0.18)"
            : props.active
              ? palette().accent
              : palette().borderButton,
          boxShadow: props.dark ? undefined : palette().buttonShadow,
          cursor: isDisabled() ? "not-allowed" : "pointer",
          ...(props.fullWidth ? { width: "100%" } : {}),
        },
        props.style,
      ]}
      hoverStyle={{
        backgroundColor: props.dark
          ? "rgba(255, 255, 255, 0.18)"
          : props.danger
            ? palette().redTint
            : props.active
              ? palette().accentTintStrong
              : palette().knobHoverBottom,
        borderColor: props.danger ? palette().red : undefined,
        backgroundImage:
          props.dark || props.danger || props.active
            ? "none"
            : `linear-gradient(180deg, ${palette().knobHoverTop} 0%, ${palette().knobHoverBottom} 100%)`,
      }}
      activeStyle={{
        backgroundColor: props.dark
          ? "rgba(255, 255, 255, 0.24)"
          : palette().knobPressedTop,
        backgroundImage:
          props.dark || props.danger || props.active
            ? "none"
            : `linear-gradient(180deg, ${palette().knobPressedTop} 0%, ${palette().knobPressedBottom} 100%)`,
      }}
      disabledStyle={{
        opacity: 0.4,
      }}
    >
      <If when={props.loading}>
        <SGlyph name="loading" size={props.compact ? 13 : 14} color={fgColor()} spin />
      </If>
      <If when={props.loading ? null : props.icon}>
        {(ic) => <SGlyph name={ic()} size={props.compact ? 13 : 14} color={fgColor()} />}
      </If>
      <Text
        style={{
          fontSize: props.compact ? SType.body : SType.label,
          fontWeight: "500",
          color: fgColor(),
          userSelect: "none",
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

// ============================================================================
// Compact Icon Button
// ============================================================================

export interface SIconButtonProps {
  icon: SGlyphName;
  label: string;
  size?: number;
  iconSize?: number;
  active?: boolean;
  danger?: boolean;
  dark?: boolean;
  disabled?: boolean;
  spin?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function SIconButton(props: SIconButtonProps) {
  const box = () => props.size ?? 30;
  const fg = () => {
    if (props.disabled) return props.dark ? "rgba(255,255,255,0.28)" : palette().iconDisabled;
    if (props.danger) return palette().icon;
    if (props.active) return props.dark ? "#FFFFFF" : palette().accent;
    return props.dark ? "rgba(255,255,255,0.88)" : palette().titleOther;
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
          width: box(),
          height: box(),
          borderRadius: SRadii.sm,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: props.active
            ? props.dark
              ? "rgba(91,135,235,0.32)"
              : palette().accentTint
            : "transparent",
          cursor: props.disabled ? "not-allowed" : "pointer",
        },
        props.style,
      ]}
      hoverStyle={{
        backgroundColor: props.dark
          ? "rgba(255,255,255,0.12)"
          : props.danger
            ? palette().redTint
            : palette().cardPressed,
      }}
      activeStyle={{
        backgroundColor: props.dark ? "rgba(255,255,255,0.20)" : palette().groove,
      }}
    >
      <SGlyph name={props.icon} size={props.iconSize ?? 15} color={fg()} spin={props.spin} />
    </View>
  );
}

// ============================================================================
// Smartisan Tab Bar (Segmented Control)
// ----------------------------------------------------------------------------
// Kit `.s-tabs`: white frame, hairline separators, and a recessed grey
// selected segment with white content. The accent color is not used here:
// one screen keeps one accent, and toolbars hold several of these controls.
// ============================================================================

export interface SegmentedOption<T> {
  value: T;
  label?: string;
  icon?: SGlyphName;
}

export interface SSegmentedControlProps<T> {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function SSegmentedControl<T>(props: SSegmentedControlProps<T>) {
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "stretch",
          height: props.compact ? 28 : 30,
          borderRadius: SRadii.sm,
          backgroundColor: palette().tabFrameBottom,
          backgroundImage: `linear-gradient(180deg, ${palette().tabFrameTop} 0%, ${palette().tabFrameBottom} 100%)`,
          borderWidth: SHair.thin,
          borderColor: palette().tabFrameBorder,
          overflow: "hidden",
          flexShrink: 0,
        },
        props.style,
      ]}
    >
      <Each of={props.options} key={(o) => String(o.value)}>
        {(opt, idx) => {
          const selected = () => props.value === opt().value;
          const fg = () => (selected() ? palette().tabSelectedText : palette().tabText);
          return (
            <View
              role="tab"
              accessibilityLabel={opt().label ?? String(opt().value)}
              accessibilityState={{ selected: selected() }}
              onPress={() => props.onChange(opt().value)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: SSpace.xxs,
                minWidth: opt().label ? 48 : 32,
                paddingHorizontal: opt().label ? SSpace.sm : SSpace.xs,
                backgroundColor: selected() ? palette().tabSelectedBg : "transparent",
                boxShadow: selected() ? palette().tabSelectedShadow : undefined,
                borderLeftWidth: idx() > 0 ? SHair.thin : 0,
                borderLeftColor: selected() ? palette().tabSelectedBorder : palette().tabSeparator,
                cursor: "pointer",
                flexShrink: 0,
              }}
              hoverStyle={selected() ? undefined : { backgroundColor: palette().cardHover }}
              activeStyle={selected() ? undefined : { backgroundColor: palette().cardPressed }}
            >
              <If when={opt().icon}>
                {(ic) => <SGlyph name={ic()} size={13} color={fg()} />}
              </If>
              <If when={opt().label}>
                {(lbl) => (
                  <Text
                    style={{
                      fontSize: SType.caption,
                      fontWeight: "600",
                      color: fg(),
                      userSelect: "none",
                    }}
                  >
                    {lbl()}
                  </Text>
                )}
              </If>
            </View>
          );
        }}
      </Each>
    </View>
  );
}

// ============================================================================
// Grouped Smartisan Card Section & List Row
// ----------------------------------------------------------------------------
// Kit grouped list: the group title sits above the card in bold grey
// (no uppercase), the card is white with a 0.8px hairline and a wide, faint
// shadow, and rows carry pale solid glyphs instead of tinted icon tiles.
// ============================================================================

export interface SSectionTitleProps {
  title: string;
  icon?: SGlyphName;
  trailing?: JSX.Element;
}

export function SSectionTitle(props: SSectionTitleProps) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: SSpace.xs,
        minHeight: 24,
        paddingHorizontal: SSpace.xs,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: SSpace.xs }}>
        <If when={props.icon}>
          {(ic) => <SGlyph name={ic()} size={13} color={palette().icon} />}
        </If>
        <Text
          style={{
            fontSize: SType.body,
            fontWeight: "600",
            color: palette().subtitle,
            userSelect: "none",
          }}
        >
          {props.title}
        </Text>
      </View>
      {props.trailing}
    </View>
  );
}

export interface SCardSectionProps {
  title?: string;
  icon?: SGlyphName;
  trailing?: JSX.Element;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: JSX.Element;
}

export function SCardSection(props: SCardSectionProps) {
  return (
    <View style={[{ gap: SSpace.xs }, props.style]}>
      <If when={props.title}>
        {(t) => <SSectionTitle title={t()} icon={props.icon} trailing={props.trailing} />}
      </If>
      <View
        style={[
          {
            backgroundColor: palette().card,
            borderRadius: SRadii.lg,
            borderWidth: SHair.thin,
            borderColor: palette().border,
            boxShadow: palette().cardShadow,
            overflow: "hidden",
          },
          props.contentStyle,
        ]}
      >
        {props.children}
      </View>
    </View>
  );
}

export interface SListRowProps {
  icon?: SGlyphName;
  iconColor?: string;
  title: string;
  subtitle?: string;
  trailing?: JSX.Element;
  showChevron?: boolean;
  danger?: boolean;
  divider?: boolean;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function SListRow(props: SListRowProps) {
  return (
    <View
      onPress={props.onPress}
      role={props.onPress ? "button" : undefined}
      accessibilityLabel={props.onPress ? props.title : undefined}
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: SSpace.sm,
          minHeight: 54,
          paddingHorizontal: SSpace.md,
          paddingVertical: SSpace.sm,
          borderBottomWidth: props.divider ? SHair.thin : 0,
          borderBottomColor: palette().divider,
          cursor: props.onPress ? "pointer" : "default",
        },
        props.style,
      ]}
      hoverStyle={props.onPress ? { backgroundColor: palette().cardHover } : undefined}
      activeStyle={props.onPress ? { backgroundColor: palette().cardPressed } : undefined}
    >
      <If when={props.icon}>
        {(ic) => (
          <View
            style={{
              width: 20,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <SGlyph
              name={ic()}
              size={18}
              color={props.iconColor ?? (props.danger ? palette().red : palette().icon)}
            />
          </View>
        )}
      </If>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text
          style={{
            fontSize: SType.label,
            fontWeight: "400",
            color: props.danger ? palette().red : palette().title,
            userSelect: "none",
            numberOfLines: 1,
            textOverflow: "ellipsis",
          }}
        >
          {props.title}
        </Text>
        <If when={props.subtitle}>
          {(sub) => (
            <Text
              style={{
                fontSize: SType.caption,
                color: palette().subtitle,
                userSelect: "none",
                numberOfLines: 2,
                textOverflow: "ellipsis",
              }}
            >
              {sub()}
            </Text>
          )}
        </If>
      </View>
      {props.trailing}
      <If when={props.showChevron}>
        <SGlyph name="caretRight" size={12} color={palette().chevron} />
      </If>
    </View>
  );
}

// ============================================================================
// Unified Loading / Empty / Error State View
// ----------------------------------------------------------------------------
// Kit `.s-empty`: a large pale glyph, a bold grey title, and a lighter hint,
// centred without a container box.
// ============================================================================

export interface SStateViewProps {
  kind: "loading" | "empty" | "error";
  icon?: SGlyphName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}

export function SStateView(props: SStateViewProps) {
  const resolvedIcon = (): SGlyphName => {
    if (props.icon) return props.icon;
    if (props.kind === "loading") return "loading";
    if (props.kind === "error") return "warningCircle";
    return "film";
  };

  const glyphColor = () => {
    if (props.kind === "error") return palette().red;
    if (props.kind === "loading") return palette().accent;
    return palette().iconDisabled;
  };

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: SSpace.lg,
        gap: SSpace.sm,
      }}
    >
      <SGlyph
        name={resolvedIcon()}
        size={props.kind === "loading" ? 28 : 48}
        color={glyphColor()}
        spin={props.kind === "loading"}
      />
      <Text
        style={{
          marginTop: SSpace.xs,
          fontSize: SType.title,
          fontWeight: "600",
          color: palette().titleOther,
          textAlign: "center",
          userSelect: "none",
        }}
      >
        {props.title}
      </Text>
      <If when={props.message}>
        {(msg) => (
          <Text
            style={{
              fontSize: SType.body,
              lineHeight: 20,
              color: palette().subtitle,
              textAlign: "center",
              maxWidth: 380,
              userSelect: "none",
            }}
          >
            {msg()}
          </Text>
        )}
      </If>
      <If when={props.actionLabel && props.onAction}>
        <View style={{ flexDirection: "row", gap: SSpace.sm, marginTop: SSpace.sm }}>
          <SPrimaryButton
            label={props.actionLabel!}
            onPress={props.onAction}
            compact
          />
          <If when={props.secondaryLabel && props.onSecondary}>
            <SSecondaryButton
              label={props.secondaryLabel!}
              onPress={props.onSecondary}
              compact
            />
          </If>
        </View>
      </If>
    </View>
  );
}
