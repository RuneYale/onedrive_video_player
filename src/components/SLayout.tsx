/**
 * [INPUT]: depends on View, Text, computed, windowSize from nsh; depends on InputRef type from nsh; depends on Input from nsh/base; depends on t from ../i18n; depends on desktopUiStore from ../stores/desktopUiStore; depends on palette, SHair, SRadii, SSize, SSpace, SType from ../theme/smartisan; depends on SGlyph
 * [OUTPUT]: exports SPageHeader, SPageTitle, SSearchField, sidebarWidth, and contentWidth
 * [POS]: desktop page scaffolding in src/components/. The Browse, Recent, and Settings tabs take one toolbar height, one title style, and one search field from here, so tab switches never shift the layout. DesktopShell and the grid pages read sidebarWidth / contentWidth instead of repeating sidebar pixel widths.
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, computed, windowSize } from "nsh";
import type { InputRef, JSX } from "nsh";
import { Input } from "nsh/base";
import { t } from "../i18n";
import { desktopUiStore } from "../stores/desktopUiStore";
import { SHair, SRadii, SSize, SSpace, SType, palette } from "../theme/smartisan";
import { SGlyph } from "./SGlyph";

// ============================================================================
// Shared Layout Metrics
// ============================================================================

/** Current sidebar width in px; follows the collapse toggle. */
export const sidebarWidth = computed<number>(() =>
  desktopUiStore.sidebarCollapsed() ? SSize.sidebarCollapsed : SSize.sidebarExpanded,
);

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
        height: SSize.toolbar,
        flexShrink: 0,
        paddingHorizontal: SSpace.md,
        backgroundColor: palette().appBar,
        borderBottomWidth: SHair.thin,
        borderBottomColor: palette().border,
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

/** Bold grey page title (Smartisan titles are never pure black) with an optional count pill. */
export function SPageTitle(props: SPageTitleProps) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: SSpace.xs }}>
      <Text
        style={{
          fontSize: SType.title,
          fontWeight: "600",
          color: palette().titleOther,
          userSelect: "none",
        }}
      >
        {props.title}
      </Text>
      <If when={props.count !== undefined}>
        <View
          style={{
            minWidth: 22,
            alignItems: "center",
            paddingHorizontal: SSpace.xs,
            paddingVertical: 1,
            borderRadius: SRadii.pill,
            backgroundColor: palette().page,
            borderWidth: SHair.thin,
            borderColor: palette().border,
          }}
        >
          <Text
            style={{
              fontSize: SType.micro,
              fontWeight: "600",
              color: palette().subtitle,
              fontVariant: ["tabular-nums"],
              userSelect: "none",
            }}
          >
            {props.count}
          </Text>
        </View>
      </If>
    </View>
  );
}

// ============================================================================
// Pill Search Field (Kit `.s-search-field`)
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
      style={{
        width: props.width ?? 200,
        minWidth: 120,
        flexShrink: 1,
        height: SSize.control,
        flexDirection: "row",
        alignItems: "center",
        gap: SSpace.xs,
        paddingHorizontal: SSpace.sm,
        borderRadius: SRadii.pill,
        backgroundColor: palette().page,
        borderWidth: SHair.base,
        borderColor: palette().borderStrong,
      }}
    >
      <SGlyph name="search" size={13} color={palette().icon} />
      <Input
        ref={(node) => props.inputRef?.(node)}
        value={props.value}
        placeholder={props.placeholder}
        onChange={(e) => props.onChange(e.value)}
        style={{
          flex: 1,
          height: 26,
          fontSize: SType.body,
          lineHeight: 16,
          color: palette().title,
          placeholderColor: palette().subtitleOther,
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
          <SGlyph name="close" size={11} color={palette().icon} />
        </View>
      </If>
    </View>
  );
}
