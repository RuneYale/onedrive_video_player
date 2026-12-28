/**
 * [INPUT]: depends on View, Text, Overlay, signal from nsh; depends on palette, SRadii, SSpace, SHair from ../theme/smartisan; depends on SGlyph
 * [OUTPUT]: exports SPrimaryButton, SSecondaryButton, SIconButton, SSegmentedControl, SCardSection, SListRow, SStateView, toastStore, and ToastHost
 * [POS]: foundational Smartisan OS control kit in src/components/, shared across all desktop pages and modals
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Overlay, Text, View, signal } from "nsh";
import type { JSX, StyleProp, ViewStyle } from "nsh";
import type { SGlyphName } from "../theme/glyphs";
import { SHair, SRadii, SSpace, palette } from "../theme/smartisan";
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
              paddingHorizontal: 18,
              paddingVertical: 9,
              borderRadius: SRadii.pill,
              backgroundColor: palette().toastTop,
              backgroundImage: palette().toastGradient,
              borderWidth: SHair.base,
              borderColor: palette().toastBorder,
              boxShadow: palette().dialogShadow,
              maxWidth: 460,
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontWeight: "500",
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
          gap: 7,
          height: props.compact ? 30 : 36,
          paddingHorizontal: props.compact ? 12 : 18,
          borderRadius: SRadii.sm,
          backgroundColor: palette().accent,
          backgroundImage: palette().primaryGradient,
          borderWidth: SHair.base,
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
      }}
      disabledStyle={{
        opacity: 0.48,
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
          fontSize: props.compact ? 12.5 : 13.5,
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
    if (props.danger) return palette().red;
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
          gap: 6,
          height: props.compact ? 30 : 36,
          paddingHorizontal: props.compact ? 11 : 15,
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
          borderWidth: SHair.base,
          borderColor: props.dark
            ? props.active
              ? palette().accent
              : "rgba(255, 255, 255, 0.18)"
            : props.active
              ? palette().accent
              : props.danger
                ? palette().red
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
        opacity: 0.45,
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
          fontSize: props.compact ? 12.5 : 13.5,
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
    if (props.danger) return palette().red;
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
// Smartisan Recessed Segmented Control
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
          alignItems: "center",
          height: props.compact ? 30 : 32,
          padding: 2,
          borderRadius: SRadii.sm,
          backgroundColor: palette().tabFrameBottom,
          backgroundImage: `linear-gradient(180deg, ${palette().tabFrameTop} 0%, ${palette().tabFrameBottom} 100%)`,
          borderWidth: SHair.base,
          borderColor: palette().tabFrameBorder,
          gap: 2,
          flexShrink: 0,
        },
        props.style,
      ]}
    >
      <Each of={props.options} key={(o) => String(o.value)}>
        {(opt) => {
          const selected = () => props.value === opt().value;
          return (
            <View
              role="tab"
              accessibilityState={{ selected: selected() }}
              onPress={() => props.onChange(opt().value)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                height: props.compact ? 24 : 26,
                paddingHorizontal: opt().label ? (props.compact ? 9 : 11) : 8,
                borderRadius: SRadii.xs,
                backgroundColor: selected() ? palette().tabSelectedBg : "transparent",
                borderWidth: selected() ? SHair.thin : 0,
                borderColor: selected() ? palette().tabSelectedBorder : "transparent",
                boxShadow: selected() ? palette().buttonShadow : undefined,
                cursor: "pointer",
                flexShrink: 0,
              }}
            >
              <If when={opt().icon}>
                {(ic) => (
                  <SGlyph
                    name={ic()}
                    size={13}
                    color={selected() ? palette().accent : palette().tabText}
                  />
                )}
              </If>
              <If when={opt().label}>
                {(lbl) => (
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: selected() ? "600" : "500",
                      color: selected() ? palette().title : palette().tabText,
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
// ============================================================================

export interface SCardSectionProps {
  title?: string;
  trailing?: JSX.Element;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: JSX.Element;
}

export function SCardSection(props: SCardSectionProps) {
  return (
    <View style={[{ gap: 8 }, props.style]}>
      <If when={props.title || props.trailing}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 4,
          }}
        >
          <If when={props.title}>
            {(t) => (
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  letterSpacing: 0.4,
                  textTransform: "uppercase",
                  color: palette().subtitle,
                  userSelect: "none",
                }}
              >
                {t()}
              </Text>
            )}
          </If>
          {props.trailing}
        </View>
      </If>
      <View
        style={[
          {
            backgroundColor: palette().card,
            borderRadius: SRadii.lg,
            borderWidth: SHair.base,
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
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          paddingHorizontal: 16,
          paddingVertical: 12,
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
              width: 30,
              height: 30,
              borderRadius: SRadii.sm,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: props.danger ? palette().redTint : palette().page,
            }}
          >
            <SGlyph
              name={ic()}
              size={15}
              color={props.iconColor ?? (props.danger ? palette().red : palette().accent)}
            />
          </View>
        )}
      </If>
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{
            fontSize: 14,
            fontWeight: "500",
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
                fontSize: 12,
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

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        padding: SSpace.xxl,
        gap: 12,
      }}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: SRadii.xl,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor:
            props.kind === "error" ? palette().redTint : palette().card,
          borderWidth: SHair.base,
          borderColor:
            props.kind === "error" ? palette().red : palette().border,
        }}
      >
        <SGlyph
          name={resolvedIcon()}
          size={24}
          color={
            props.kind === "error"
              ? palette().red
              : props.kind === "loading"
                ? palette().accent
                : palette().icon
          }
          spin={props.kind === "loading"}
        />
      </View>
      <Text
        style={{
          fontSize: 15,
          fontWeight: "600",
          color: palette().title,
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
              fontSize: 13,
              lineHeight: 20,
              color: palette().subtitle,
              textAlign: "center",
              maxWidth: 420,
              userSelect: "none",
            }}
          >
            {msg()}
          </Text>
        )}
      </If>
      <If when={props.actionLabel && props.onAction}>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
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
