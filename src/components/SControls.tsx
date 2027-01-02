/**
 * [INPUT]: depends on View, Text, signal from nsh; depends on Button, Divider, EmptyState, IconButton, LoadingButton, Spinner, Toast, IconGlyph from ely/shadcn; depends on palette, SRadii, SSpace, SType, SHair from ../theme/smartisan; depends on SGlyph
 * [OUTPUT]: exports mapGlyphToEly, SPrimaryButton, SSecondaryButton, SIconButton, SSegmentedControl, SSectionTitle, SCardSection, SListRow, SStateView, toastStore, and ToastHost
 * [POS]: foundational UI control kit in src/components/ backed by ELY NSH Shadcn native Rust components, shared across desktop pages and modals
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, signal } from "nsh";
import type { JSX, StyleProp, ViewStyle } from "nsh";
import {
  Button,
  Divider,
  EmptyState,
  IconButton,
  LoadingButton,
  Spinner,
  Toast,
  type IconGlyph,
} from "ely/shadcn";
import type { SGlyphName } from "../theme/glyphs";
import { SHair, SRadii, SSpace, SType, palette } from "../theme/smartisan";
import { SGlyph } from "./SGlyph";

// ============================================================================
// SGlyphName -> ELY IconGlyph Bridge
// ============================================================================

const GLYPH_TO_ELY: Partial<Record<SGlyphName, IconGlyph>> = {
  home: "home",
  homeSimple: "home",
  user: "user",
  search: "search",
  arrowLeft: "arrowLeft",
  more: "more",
  moreVertical: "more",
  caretRight: "chevronRight",
  caretDown: "chevronDown",
  caretUp: "chevronUp",
  caretLeft: "chevronLeft",
  star: "star",
  clock: "clock",
  history: "clock",
  timer: "clock",
  download: "download",
  cloudDownload: "download",
  settings: "settings",
  play: "play",
  pause: "pause",
  playCircle: "play",
  tv: "screen",
  film: "image",
  filter: "sliders",
  sortAscending: "chevronUp",
  sortDescending: "chevronDown",
  trash: "trash",
  edit: "edit",
  close: "close",
  closeCircle: "close",
  add: "plus",
  minus: "minus",
  check: "check",
  checkCircle: "success",
  info: "info",
  warning: "warning",
  warningCircle: "alert",
  lock: "lock",
  eye: "eye",
  eyeSlash: "eyeOff",
  link: "link",
  openExternal: "arrowUpRight",
  image: "image",
  folder: "folder",
  cloud: "globe",
  refresh: "loop",
  undo: "undo",
  copy: "copy",
  bookmark: "bookmark",
  volume: "volume",
  mute: "volumeOff",
  fullscreen: "expand",
  fullscreenExit: "collapse",
  subtitles: "captions",
  sliders: "sliders",
  list: "menu",
  grid: "grid",
  calendar: "calendar",
  sun: "sun",
  moon: "moon",
  translate: "globe",
  desktop: "screen",
  signOut: "logOut",
  arrowsDownUp: "chevronsUpDown",
  repeat: "loop",
  skipNext: "next",
  skipPrevious: "previous",
  file: "file",
  loading: "loader",
};

export function mapGlyphToEly(icon?: SGlyphName): IconGlyph | undefined {
  if (!icon) return undefined;
  return GLYPH_TO_ELY[icon];
}

// ============================================================================
// Toast Store & Host (ELY NSH Shadcn Native Toast)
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
    <Toast
      open={toastMessage() !== null}
      title={toastMessage() ?? ""}
      onClose={() => toastStore.hide()}
    />
  );
}

// ============================================================================
// Primary & Secondary Buttons (ELY NSH Shadcn Button / LoadingButton)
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
  const size = () => (props.compact ? "small" : "default") as "small" | "default";
  const elyIcon = () => mapGlyphToEly(props.icon);

  return (
    <If
      when={props.loading}
      else={
        <Button
          label={props.label}
          icon={elyIcon()}
          variant="default"
          size={size()}
          disabled={props.disabled}
          onPress={props.onPress}
          style={[props.fullWidth ? { width: "100%" } : undefined, props.style]}
        />
      }
    >
      <LoadingButton
        label={props.label}
        icon={elyIcon()}
        loading={true}
        variant="default"
        size={size()}
        onPress={props.onPress}
        style={[props.fullWidth ? { width: "100%" } : undefined, props.style]}
      />
    </If>
  );
}

export interface SSecondaryButtonProps extends SButtonProps {
  danger?: boolean;
  active?: boolean;
  dark?: boolean;
}

export function SSecondaryButton(props: SSecondaryButtonProps) {
  const isDisabled = () => Boolean(props.disabled || props.loading);

  if (props.dark) {
    const fgColor = () =>
      props.active ? "#FFFFFF" : "rgba(255, 255, 255, 0.90)";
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
            backgroundColor: props.active
              ? "rgba(255, 255, 255, 0.22)"
              : "rgba(255, 255, 255, 0.10)",
            borderWidth: SHair.thin,
            borderColor: props.active
              ? "rgba(255, 255, 255, 0.45)"
              : "rgba(255, 255, 255, 0.18)",
            cursor: isDisabled() ? "not-allowed" : "pointer",
            ...(props.fullWidth ? { width: "100%" } : {}),
          },
          props.style,
        ]}
        hoverStyle={{ backgroundColor: "rgba(255, 255, 255, 0.18)" }}
        activeStyle={{ backgroundColor: "rgba(255, 255, 255, 0.26)" }}
        disabledStyle={{ opacity: 0.4 }}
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

  const size = () => (props.compact ? "small" : "default") as "small" | "default";
  const variant = () =>
    (props.danger
      ? "destructive"
      : props.active
        ? "secondary"
        : "outline") as "destructive" | "secondary" | "outline";

  return (
    <Button
      label={props.label}
      icon={mapGlyphToEly(props.icon)}
      variant={variant()}
      size={size()}
      disabled={isDisabled()}
      onPress={props.onPress}
      style={[props.fullWidth ? { width: "100%" } : undefined, props.style]}
    />
  );
}

// ============================================================================
// Compact Icon Button (ELY NSH Shadcn IconButton)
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
  const elyGlyph = () => mapGlyphToEly(props.icon);

  if (!props.dark && !props.spin && elyGlyph() !== undefined) {
    return (
      <IconButton
        glyph={elyGlyph()}
        label={props.label}
        variant={props.active ? "secondary" : "ghost"}
        size={props.size !== undefined && props.size <= 32 ? "small" : "default"}
        disabled={props.disabled}
        onPress={props.onPress}
        style={props.style}
      />
    );
  }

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
              ? "rgba(255,255,255,0.22)"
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
// Segmented Control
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
          height: props.compact ? 32 : 36,
          padding: 2,
          borderRadius: SRadii.md,
          backgroundColor: palette().tabFrameBottom,
          borderWidth: SHair.thin,
          borderColor: palette().tabFrameBorder,
          flexShrink: 0,
          gap: 2,
        },
        props.style,
      ]}
    >
      <Each of={props.options} key={(o) => String(o.value)}>
        {(opt) => {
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
                height: "100%",
                minWidth: opt().label ? 48 : 30,
                paddingHorizontal: opt().label ? SSpace.sm : SSpace.xs,
                borderRadius: SRadii.sm,
                backgroundColor: selected() ? palette().tabSelectedBg : "transparent",
                cursor: "pointer",
                flexShrink: 0,
              }}
              hoverStyle={selected() ? undefined : { backgroundColor: palette().cardHover }}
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
// Grouped Card Section & List Row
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
    <View>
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
      <If when={props.divider}>
        <Divider />
      </If>
    </View>
  );
}

// ============================================================================
// Unified Loading / Empty / Error State View (ELY NSH Shadcn Spinner / EmptyState)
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
  if (props.kind === "loading") {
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
        <Spinner label={props.title} size="large" />
        <Text
          style={{
            marginTop: SSpace.xs,
            fontSize: SType.body,
            fontWeight: "500",
            color: palette().subtitle,
            textAlign: "center",
            userSelect: "none",
          }}
        >
          {props.title}
        </Text>
      </View>
    );
  }

  const elyGlyph = (): IconGlyph => {
    const mapped = mapGlyphToEly(props.icon);
    if (mapped) return mapped;
    return props.kind === "error" ? "alert" : "folder";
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
      <EmptyState
        glyph={elyGlyph()}
        title={props.title}
        body={props.message}
        action={props.actionLabel}
        onAction={props.onAction}
      />
      <If when={props.secondaryLabel && props.onSecondary}>
        <Button
          label={props.secondaryLabel!}
          variant="outline"
          size="small"
          onPress={props.onSecondary}
        />
      </If>
    </View>
  );
}
