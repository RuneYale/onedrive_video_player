/**
 * [INPUT]: depends on View, Text, Image from nsh; depends on Badge, Button from nsh-ui; depends on localeStore from ../stores/localeStore; depends on THEME_PRESETS, shadcnThemeStore, uiAlpha, uiColors from ../theme/shadcn; depends on SGlyph from ./SGlyph
 * [OUTPUT]: exports MediaThumbnail, FolderRowCard, VideoRowCard, and ThemePresetSelector shared across mobile and desktop UI
 * [POS]: components/ cross-platform ELY NSH Shadcn media primitives enforcing Refactoring UI spacing/type scales and clean ellipsis truncation
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Image, Text, View } from "nsh";
import { Badge, Button } from "nsh-ui";
import { localeStore } from "../stores/localeStore";
import { THEME_PRESETS, shadcnThemeStore } from "../theme/shadcn";
import { GRadii, SPRING_SNAPPY, tonal } from "../theme/liquidGlass";
import { uiColors } from "../theme/shadcn";
import { ShapeBadge } from "./LiquidGlass";
import { SGlyph } from "./SGlyph";

// ============================================================================
// 16:9 Media Thumbnail (Shared across Browse, Recent, and Desktop/Mobile cards)
// ============================================================================

export interface MediaThumbnailProps {
  thumbnailUrl?: string;
  width: number;
  height: number;
  radius?: number;
  subtitleCount?: number;
  progressFraction?: number;
}

export function MediaThumbnail(props: MediaThumbnailProps) {
  return (
    <View
      style={{
        width: props.width,
        height: props.height,
        borderRadius: props.radius ?? 8,
        backgroundColor: uiColors().stageSurface,
        overflow: "hidden",
        position: "relative",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <If
        when={props.thumbnailUrl}
        else={<SGlyph name="film" size={22} color={uiColors().stageTextSubtle} />}
      >
        {(thumb) => (
          <Image
            src={thumb()}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        )}
      </If>

      <If when={(props.subtitleCount ?? 0) > 0}>
        <View style={{ position: "absolute", left: 6, top: 6 }}>
          <Badge variant="default">CC</Badge>
        </View>
      </If>

      <If when={(props.progressFraction ?? 0) > 0}>
        <View
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: 3,
            backgroundColor: uiColors().stagePillActive,
          }}
        >
          <View
            style={{
              width: `${Math.min(100, Math.round((props.progressFraction ?? 0) * 100))}%`,
              height: "100%",
              backgroundColor: tonal().primary,
            }}
          />
        </View>
      </If>
    </View>
  );
}

// ============================================================================
// Folder Row Card (Single-line ellipsis, crisp 56px touch row)
// ============================================================================

export interface FolderRowCardProps {
  name: string;
  onPress: () => void;
}

export function FolderRowCard(props: FolderRowCardProps) {
  return (
    <View
      role="button"
      accessibilityLabel={props.name}
      onPress={props.onPress}
      style={{
        height: 58,
        paddingHorizontal: 12,
        borderRadius: GRadii.md,
        borderCurve: "continuous",
        backgroundColor: tonal().card,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        transitionProperty: "background-color, transform",
        transitionTimingFunction: SPRING_SNAPPY,
      }}
      hoverStyle={{ backgroundColor: tonal().block }}
      activeStyle={{ backgroundColor: tonal().inset, transform: "scale(0.985)" }}
    >
      <ShapeBadge icon="folder" tone="tint" size={38} iconSize={18} />

      <View style={{ flex: 1, minWidth: 0 }}>
        <Text
          style={{
            fontSize: 14.5,
            fontWeight: "600",
            color: tonal().onSurface,
            numberOfLines: 1,
            textOverflow: "ellipsis",
            userSelect: "none",
          }}
        >
          {props.name}
        </Text>
      </View>

      <SGlyph name="caretRight" size={14} color={tonal().muted} />
    </View>
  );
}

// ============================================================================
// Video Row Card (2-line clamped title, single-line tabular metadata, action)
// ============================================================================

export interface VideoRowCardProps {
  title: string;
  thumbnailUrl?: string;
  subtitleCount?: number;
  progressFraction?: number;
  primaryMeta?: string;
  secondaryMeta?: string;
  accentMeta?: string;
  onPress: () => void;
  onMorePress?: () => void;
}

export function VideoRowCard(props: VideoRowCardProps) {
  return (
    <View
      style={{
        padding: 12,
        borderRadius: GRadii.lg,
        borderCurve: "continuous",
        backgroundColor: tonal().card,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        transitionProperty: "background-color, transform",
        transitionTimingFunction: SPRING_SNAPPY,
      }}
      hoverStyle={{ backgroundColor: tonal().block }}
      activeStyle={{ transform: "scale(0.99)" }}
    >
      <View
        onPress={props.onPress}
        style={{
          flex: 1,
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
        }}
      >
        <MediaThumbnail
          thumbnailUrl={props.thumbnailUrl}
          width={118}
          height={67}
          radius={GRadii.sm}
          subtitleCount={props.subtitleCount}
          progressFraction={props.progressFraction}
        />

        <View
          style={{
            flex: 1,
            minWidth: 0,
            justifyContent: "center",
            gap: 6,
          }}
        >
          <Text
            style={{
              fontSize: 14,
              fontWeight: "600",
              lineHeight: 20,
              color: tonal().onSurface,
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
              gap: 8,
              minWidth: 0,
            }}
          >
            <If when={props.accentMeta}>
              {(meta) => (
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "600",
                    color: tonal().primary,
                    fontVariant: ["tabular-nums"],
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                    userSelect: "none",
                  }}
                >
                  {meta()}
                </Text>
              )}
            </If>

            <If when={props.primaryMeta}>
              {(meta) => (
                <Text
                  style={{
                    fontSize: 12,
                    color: tonal().onSurfaceVariant,
                    fontVariant: ["tabular-nums"],
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                    userSelect: "none",
                  }}
                >
                  {meta()}
                </Text>
              )}
            </If>

            <If when={props.secondaryMeta}>
              {(meta) => (
                <Text
                  style={{
                    fontSize: 12,
                    color: tonal().muted,
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                    userSelect: "none",
                  }}
                >
                  {meta()}
                </Text>
              )}
            </If>
          </View>
        </View>
      </View>

      <If when={props.onMorePress}>
        {(onMore) => (
          <View
            onPress={onMore()}
            style={{
              width: 36,
              height: 44,
              borderRadius: GRadii.sm,
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            <SGlyph
              name="moreVertical"
              size={18}
              color={tonal().onSurfaceVariant}
            />
          </View>
        )}
      </If>
    </View>
  );
}

// ============================================================================
// Shared Theme Preset Selector (ELY NSH Shadcn Live Theme Switcher)
// ============================================================================

export function ThemePresetSelector(props: { onChanged?: () => void }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <Each of={THEME_PRESETS} key={(p) => p.id}>
        {(preset) => {
          const active = () => shadcnThemeStore.preset() === preset().id;
          return (
            <Button
              variant={active() ? "default" : "outline"}
              size="sm"
              onPress={() => {
                props.onChanged?.();
                void shadcnThemeStore.setPreset(preset().id);
              }}
            >
              {localeStore.locale() === "zh-CN"
                ? preset().labelZh
                : preset().labelEn}
            </Button>
          );
        }}
      </Each>
    </View>
  );
}
