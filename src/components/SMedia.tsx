/**
 * [INPUT]: depends on View, Text, Image from nsh; depends on ContextMenuEvent and JSX types from nsh; depends on SGlyphName from ../theme/glyphs; depends on palette, MEDIA_OVERLAY, PLAYER_SURFACE, SHair, SRadii, SSpace, SType from ../theme/smartisan; depends on SGlyph
 * [OUTPUT]: exports SMediaCard, SMediaStage, SMediaBadge, SProgressRail, and SMediaCaption
 * [POS]: poster-card building blocks in src/components/. BrowserViews (library grid) and RecentPage (history grid) compose them, so both grids share one card shell, one 16:9 stage, one badge style, and one resume rail.
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Image, Text, View } from "nsh";
import type { ContextMenuEvent, JSX } from "nsh";
import type { SGlyphName } from "../theme/glyphs";
import {
  MEDIA_OVERLAY,
  PLAYER_SURFACE,
  SSpace,
  SType,
  palette,
} from "../theme/smartisan";
import { GRadii, SPRING_SNAPPY, tonal } from "../theme/liquidGlass";
import { SGlyph } from "./SGlyph";

// ============================================================================
// Card Shell (Borderless FlClash Tonal Card with Spring Hover Lift)
// ============================================================================

export interface SMediaCardProps {
  label: string;
  onPress: () => void;
  onContextMenu?: (e: ContextMenuEvent) => void;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  children?: JSX.Element;
}

export function SMediaCard(props: SMediaCardProps) {
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      onPress={props.onPress}
      onContextMenu={props.onContextMenu}
      onMouseEnter={props.onMouseEnter}
      onMouseLeave={props.onMouseLeave}
      style={{
        backgroundColor: tonal().card,
        borderRadius: GRadii.lg,
        borderCurve: "continuous",
        overflow: "hidden",
        cursor: "pointer",
        boxShadow: palette().cardShadow,
        transitionProperty: "transform, background-color, box-shadow",
        transitionTimingFunction: SPRING_SNAPPY,
      }}
      hoverStyle={{
        backgroundColor: tonal().block,
        boxShadow: palette().cardShadowHover,
        transform: "translateY(-2px)",
      }}
      activeStyle={{
        backgroundColor: tonal().inset,
        transform: "scale(0.985)",
      }}
    >
      {props.children}
    </View>
  );
}

// ============================================================================
// 16:9 Stage
// ============================================================================

export interface SMediaStageProps {
  /** `video` draws a dark stage with the thumbnail; `folder` draws a pale stage with a folder glyph. */
  kind: "video" | "folder";
  thumbnailUrl?: string;
  children?: JSX.Element;
}

export function SMediaStage(props: SMediaStageProps) {
  return (
    <View
      style={{
        width: "100%",
        aspectRatio: "16 / 9",
        backgroundColor: props.kind === "folder" ? palette().pageStripe : PLAYER_SURFACE,
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <If
        when={props.kind === "folder"}
        else={
          <If
            when={props.thumbnailUrl}
            else={
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: "rgba(255, 255, 255, 0.08)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <SGlyph name="film" size={22} color={MEDIA_OVERLAY.glyph} />
              </View>
            }
          >
            {(url) => (
              <Image
                src={url()}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            )}
          </If>
        }
      >
        <View
          style={{
            width: 48,
            height: 48,
            borderRadius: 16,
            borderCurve: "continuous",
            backgroundColor: tonal().primaryContainer,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <SGlyph name="folder" size={22} color={tonal().onPrimaryContainer} />
        </View>
      </If>
      {props.children}
      {/* Subtle inset edge so bright thumbnails stay crisp against light card borders */}
      <View
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          boxShadow: "inset 0 0 0 1px rgba(0, 0, 0, 0.08)",
          pointerEvents: "none",
        }}
      />
    </View>
  );
}

// ============================================================================
// Overlay Badge & Resume Rail
// ============================================================================

export interface SMediaBadgeProps {
  text: string;
  icon?: SGlyphName;
  corner: "topRight" | "bottomRight";
}

export function SMediaBadge(props: SMediaBadgeProps) {
  return (
    <View
      style={{
        position: "absolute",
        right: SSpace.xs,
        ...(props.corner === "topRight" ? { top: SSpace.xs } : { bottom: SSpace.sm }),
        flexDirection: "row",
        alignItems: "center",
        gap: SSpace.xxs,
        paddingHorizontal: 7,
        paddingVertical: 3,
        borderRadius: GRadii.pill,
        borderCurve: "continuous",
        glassEffect: "clear",
        glassTintColor: "rgba(14, 16, 22, 0.56)",
        backdropFilter: "blur(10px) saturate(160%)",
        backgroundColor: "rgba(14, 16, 22, 0.56)",
        boxShadow: "inset 0 0.8px 0.4px rgba(255, 255, 255, 0.28)",
      }}
    >
      <If when={props.icon}>
        {(ic) => <SGlyph name={ic()} size={11} color={MEDIA_OVERLAY.text} />}
      </If>
      <Text
        style={{
          fontSize: SType.micro,
          fontWeight: "600",
          color: MEDIA_OVERLAY.text,
          fontVariant: ["tabular-nums"],
          userSelect: "none",
        }}
      >
        {props.text}
      </Text>
    </View>
  );
}

export interface SProgressRailProps {
  /** Watched fraction in [0, 1]. */
  ratio: number;
}

export function SProgressRail(props: SProgressRailProps) {
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        height: 3,
        backgroundColor: MEDIA_OVERLAY.rail,
      }}
    >
      <View
        style={{
          height: 3,
          width: `${Math.round(Math.max(0, Math.min(1, props.ratio)) * 100)}%`,
          backgroundColor: palette().accent,
        }}
      />
    </View>
  );
}

// ============================================================================
// Caption (Title + Meta Row)
// ============================================================================

export interface SMediaCaptionProps {
  title: string;
  meta: string;
  trailing?: JSX.Element;
}

export function SMediaCaption(props: SMediaCaptionProps) {
  return (
    <View
      style={{
        paddingHorizontal: SSpace.sm,
        paddingTop: SSpace.sm,
        paddingBottom: SSpace.sm,
        gap: SSpace.xs,
      }}
    >
      <Text
        style={{
          fontSize: SType.body,
          fontWeight: "500",
          lineHeight: 18,
          color: palette().title,
          numberOfLines: 2,
          textOverflow: "ellipsis",
          userSelect: "none",
        }}
      >
        {props.title}
      </Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: SSpace.xs,
          minHeight: 18,
        }}
      >
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            fontSize: SType.caption,
            color: palette().subtitle,
            fontVariant: ["tabular-nums"],
            numberOfLines: 1,
            textOverflow: "ellipsis",
            userSelect: "none",
          }}
        >
          {props.meta}
        </Text>
        {props.trailing}
      </View>
    </View>
  );
}
