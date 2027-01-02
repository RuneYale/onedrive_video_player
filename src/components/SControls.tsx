/**
 * [INPUT]: depends on View, Text, signal from nsh; depends on Button, Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle, Separator, Spinner, Toaster, dismissToast, toast from nsh-ui; depends on palette, SRadii, SSpace, SType, SHair from ../theme/smartisan; depends on uiColors from ../theme/shadcn; depends on SGlyph
 * [OUTPUT]: exports mapGlyphToEly, SPrimaryButton, SSecondaryButton, SIconButton, SSegmentedControl, SSectionTitle, SCardSection, SListRow, SStateView, toastStore, and ToastHost
 * [POS]: foundational UI control kit in src/components/ backed by official nsh-ui native Rust components, shared across desktop pages and modals
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, signal } from "nsh";
import type { JSX, StyleProp, ViewStyle } from "nsh";
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Separator,
  Spinner,
  Toaster,
  dismissToast,
  toast,
} from "nsh-ui";
import type { SGlyphName } from "../theme/glyphs";
import { SHair, SRadii, SSpace, SType, palette } from "../theme/smartisan";
import { uiColors } from "../theme/shadcn";
import { SGlyph } from "./SGlyph";

// ============================================================================
// SGlyphName -> ELY IconGlyph Bridge
// ============================================================================

const GLYPH_TO_ELY: Partial<Record<SGlyphName, string>> = {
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

export function mapGlyphToEly(icon?: SGlyphName): string | undefined {
  if (!icon) return undefined;
  return GLYPH_TO_ELY[icon];
}

// ============================================================================
// Toast Store & Host (nsh-ui Native Toaster)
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
    void toast(message, { id: "odvp-toast", duration: durationMs }).catch(() => {});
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
    dismissToast("odvp-toast");
    toastMessage.set(null);
  },
};

export function ToastHost() {
  return <Toaster visibleToasts={1} />;
}

// ============================================================================
// Primary & Secondary Buttons (nsh-ui Button)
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
  const size = () => (props.compact ? "sm" : "md") as "sm" | "md";

  return (
    <Button
      variant="default"
      size={size()}
      loading={Boolean(props.loading)}
      disabled={Boolean(props.disabled)}
      onPress={props.onPress}
      style={[props.fullWidth ? { width: "100%" } : undefined, props.style]}
    >
      <If when={props.loading ? null : props.icon}>
        {(ic) => (
          <SGlyph
            name={ic()}
            size={props.compact ? 13 : 14}
            color={uiColors().primaryForeground}
          />
        )}
      </If>
      <Text>{props.label}</Text>
    </Button>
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
      props.active ? uiColors().stageText : uiColors().stageTextHigh;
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
              ? uiColors().stagePillActive
              : uiColors().stageDivider,
            borderWidth: SHair.thin,
            borderColor: props.active
              ? uiColors().stageAccentBorder
              : uiColors().stageBorder,
            cursor: isDisabled() ? "not-allowed" : "pointer",
            ...(props.fullWidth ? { width: "100%" } : {}),
          },
          props.style,
        ]}
        hoverStyle={{ backgroundColor: uiColors().stagePillHover }}
        activeStyle={{ backgroundColor: uiColors().stagePillActive }}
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

  const size = () => (props.compact ? "sm" : "md") as "sm" | "md";
  const variant = () =>
    (props.danger
      ? "destructive"
      : props.active
        ? "secondary"
        : "outline") as "destructive" | "secondary" | "outline";

  return (
    <Button
      variant={variant()}
      size={size()}
      loading={Boolean(props.loading)}
      disabled={Boolean(props.disabled)}
      onPress={props.onPress}
      style={[props.fullWidth ? { width: "100%" } : undefined, props.style]}
    >
      <If when={props.loading ? null : props.icon}>
        {(ic) => (
          <SGlyph
            name={ic()}
            size={props.compact ? 13 : 14}
            color={props.danger ? uiColors().destructiveForeground : uiColors().foreground}
          />
        )}
      </If>
      <Text>{props.label}</Text>
    </Button>
  );
}

// ============================================================================
// Compact Icon Button (nsh-ui Button iconOnly)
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
  if (!props.dark && !props.spin) {
    return (
      <Button
        iconOnly
        accessibilityLabel={props.label}
        variant={props.active ? "secondary" : "ghost"}
        size={props.size !== undefined && props.size <= 32 ? "sm" : "md"}
        selected={Boolean(props.active)}
        disabled={Boolean(props.disabled)}
        onPress={props.onPress}
        style={props.style}
      >
        <SGlyph
          name={props.icon}
          size={props.iconSize ?? (props.size !== undefined && props.size <= 32 ? 15 : 16)}
          color={props.danger ? palette().red : uiColors().foreground}
        />
      </Button>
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
        <Separator />
      </If>
    </View>
  );
}

// ============================================================================
// Unified Loading / Empty / Error State View (nsh-ui Spinner / Empty)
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
        <Spinner accessibilityLabel={props.title} size="lg" />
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

  const stateIcon = (): SGlyphName => {
    if (props.icon) return props.icon;
    return props.kind === "error" ? "warningCircle" : "folder";
  };

  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SGlyph name={stateIcon()} size={20} color={uiColors().mutedForeground} />
        </EmptyMedia>
        <EmptyTitle>{props.title}</EmptyTitle>
        <If when={props.message}>
          {(msg) => <EmptyDescription>{msg()}</EmptyDescription>}
        </If>
      </EmptyHeader>
      <If when={(props.actionLabel && props.onAction) || (props.secondaryLabel && props.onSecondary)}>
        <EmptyContent>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <If when={props.actionLabel && props.onAction}>
              <Button variant="default" size="sm" onPress={props.onAction}>
                <Text>{props.actionLabel!}</Text>
              </Button>
            </If>
            <If when={props.secondaryLabel && props.onSecondary}>
              <Button variant="outline" size="sm" onPress={props.onSecondary}>
                <Text>{props.secondaryLabel!}</Text>
              </Button>
            </If>
          </View>
        </EmptyContent>
      </If>
    </Empty>
  );
}
