/**
 * [INPUT]: depends on View, Text, computed, windowSize from nsh; depends on InputRef type from nsh; depends on Input from nsh/base; depends on Badge from nsh-ui; depends on t from ../i18n; depends on desktopUiStore from ../stores/desktopUiStore; depends on palette, SHair, SRadii, SSize, SSpace, SType from ../theme/smartisan; depends on SGlyph
 * [OUTPUT]: exports SPageHeader, SPageTitle, SSearchField, sidebarWidth, and contentWidth
 * [POS]: desktop page scaffolding in src/components/. The Browse, Recent, and Settings tabs take one toolbar height, one title style, and one search field from here, so tab switches never shift the layout. DesktopShell and the grid pages read sidebarWidth / contentWidth instead of repeating sidebar pixel widths.
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, computed, windowSize } from "nsh";
import type { InputRef, JSX } from "nsh";
import { Input } from "nsh/base";
import { Badge } from "nsh-ui";
import { t } from "../i18n";
import { desktopUiStore } from "../stores/desktopUiStore";
import { isDesktopPlatform } from "../utils/platform";
import { SSize, SSpace, SType } from "../theme/smartisan";
import { GRadii, liquidGlassStyle, tonal } from "../theme/liquidGlass";
import { SGlyph } from "./SGlyph";

// ============================================================================
// Shared Layout Metrics
// ============================================================================

/** Current sidebar width in px; 0 on mobile where TabBar replaces the sidebar. */
export const sidebarWidth = computed<number>(() => {
  if (!isDesktopPlatform()) return 0;
  return desktopUiStore.sidebarCollapsed()
    ? SSize.sidebarCollapsed
    : SSize.sidebarExpanded;
});

/** Width of the tab viewport to the right of the sidebar. */
export const contentWidth = computed<number>(() =>
  Math.max(0, windowSize().width - sidebarWidth()),
);

// ============================================================================
// Page Toolbar
// ----------------------------------------------------------------------------
// Fixed 48px bar (Kit App Bar height). Children lay out left to right; put a
// `flex: 1` element between the leading and trailing groups.
// ============================================================================

export interface SPageHeaderProps {
  children?: JSX.Element;
}

export function SPageHeader(props: SPageHeaderProps) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: SSpace.xs,
        height: 54,
        flexShrink: 0,
        paddingHorizontal: SSpace.md,
        backgroundColor: tonal().page,
      }}
    >
      {props.children}
    </View>
  );
}

export interface SPageTitleProps {
  title: string;
  count?: number;
}

/** Crisp title with optional tonal count pill. */
export function SPageTitle(props: SPageTitleProps) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <Text
        style={{
          fontSize: 18,
          fontWeight: "700",
          letterSpacing: -0.3,
          color: tonal().onSurface,
          userSelect: "none",
        }}
      >
        {props.title}
      </Text>
      <If when={props.count !== undefined}>
        <Badge variant="secondary">{String(props.count)}</Badge>
      </If>
    </View>
  );
}

// ============================================================================
// Liquid Glass Pill Search Field
// ============================================================================

export interface SSearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  width?: number;
  inputRef?: (node: InputRef | null) => void;
}

export function SSearchField(props: SSearchFieldProps) {
  return (
    <View
      style={[
        liquidGlassStyle({ variant: "pill", radius: GRadii.pill }),
        {
          width: props.width ?? 216,
          minWidth: 120,
          flexShrink: 1,
          height: 34,
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          paddingHorizontal: 12,
        },
      ]}
    >
      <SGlyph name="search" size={13} color={tonal().onSurfaceVariant} />
      <Input
        ref={(node) => props.inputRef?.(node)}
        value={props.value}
        placeholder={props.placeholder}
        onChange={(e) => props.onChange(e.value)}
        style={{
          flex: 1,
          height: 28,
          fontSize: SType.body,
          lineHeight: 16,
          color: tonal().onSurface,
          placeholderColor: tonal().muted,
          backgroundColor: "transparent",
          padding: 0,
        }}
      />
      <If when={props.value.length > 0}>
        <View
          role="button"
          accessibilityLabel={t("common.clearSearch")}
          onPress={() => props.onChange("")}
          style={{ cursor: "pointer", padding: 2 }}
        >
          <SGlyph name="close" size={11} color={tonal().onSurfaceVariant} />
        </View>
      </If>
    </View>
  );
}
