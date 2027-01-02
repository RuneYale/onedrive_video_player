/**
 * [INPUT]: depends on Image, List, Text, View, cleanup from nsh; depends on ContextMenuEvent from nsh; depends on formatRelativeTimeLocalized, t from ../i18n; depends on DriveItem, SortField from ../models/drive; depends on desktopUiStore, driveStore, playbackStore from ../stores/; depends on formatDuration, formatFileSize from ../utils/format; depends on palette, MEDIA_OVERLAY, PLAYER_SURFACE, SRadii, SSpace, SType, SHair from ../theme/smartisan; depends on SMediaCard, SMediaStage, SMediaBadge, SProgressRail, SMediaCaption from ./SMedia; depends on SGlyph
 * [OUTPUT]: exports VideoGridCard and BrowserListTable view renderers
 * [POS]: library presentation views in src/components/, rendered by BrowserPage in grid and list modes. The grid card composes the shared SMedia pieces that RecentPage also uses.
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Image, List, Text, View, cleanup } from "nsh";
import type { ContextMenuEvent } from "nsh";
import { formatRelativeTimeLocalized, t } from "../i18n";
import type { DriveItem, SortField } from "../models/drive";
import { desktopUiStore } from "../stores/desktopUiStore";
import { driveStore } from "../stores/driveStore";
import { playbackStore } from "../stores/playbackStore";
import { formatDuration, formatFileSize } from "../utils/format";
import {
  MEDIA_OVERLAY,
  PLAYER_SURFACE,
  SHair,
  SRadii,
  SSpace,
  SType,
  palette,
} from "../theme/smartisan";
import { GRadii, SPRING_SNAPPY, tonal } from "../theme/liquidGlass";
import { SGlyph } from "./SGlyph";
import { ShapeBadge } from "./LiquidGlass";
import {
  SMediaBadge,
  SMediaCaption,
  SMediaCard,
  SMediaStage,
  SProgressRail,
} from "./SMedia";

// ============================================================================
// Compact Horizontal Folder Card (Separates folders from 16:9 video posters)
// ============================================================================

export interface FolderGridCardProps {
  item: DriveItem;
  onPress: () => void;
}

export function FolderGridCard(props: FolderGridCardProps) {
  let prefetchTimer: number | undefined;
  const cancelPrefetch = () => {
    if (prefetchTimer !== undefined) {
      clearTimeout(prefetchTimer);
      prefetchTimer = undefined;
    }
  };
  cleanup(cancelPrefetch);

  const schedulePrefetch = () => {
    cancelPrefetch();
    const targetId = props.item.id;
    prefetchTimer = setTimeout(() => {
      prefetchTimer = undefined;
      driveStore.prefetchFolder(targetId);
    }, FOLDER_PREFETCH_DEBOUNCE_MS);
  };

  const meta = () => {
    const modified = props.item.lastModified
      ? formatRelativeTimeLocalized(props.item.lastModified)
      : null;
    return modified ? `${t("common.folder")} · ${modified}` : t("common.folder");
  };

  return (
    <View
      role="button"
      accessibilityLabel={props.item.name}
      onPress={props.onPress}
      onMouseEnter={schedulePrefetch}
      onMouseLeave={cancelPrefetch}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 12,
        paddingVertical: 11,
        borderRadius: GRadii.md,
        borderCurve: "continuous",
        backgroundColor: tonal().card,
        boxShadow: palette().cardShadow,
        cursor: "pointer",
        transitionProperty: "background-color, transform, box-shadow",
        transitionTimingFunction: SPRING_SNAPPY,
      }}
      hoverStyle={{
        backgroundColor: tonal().block,
        boxShadow: palette().cardShadowHover,
        transform: "translateY(-1px)",
      }}
      activeStyle={{
        backgroundColor: tonal().inset,
        transform: "scale(0.985)",
      }}
    >
      <ShapeBadge icon="folder" tone="tint" size={38} iconSize={18} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text
          style={{
            fontSize: 13.5,
            fontWeight: "600",
            color: tonal().onSurface,
            numberOfLines: 1,
            textOverflow: "ellipsis",
            userSelect: "none",
          }}
        >
          {props.item.name}
        </Text>
        <Text
          style={{
            fontSize: 11.5,
            color: tonal().muted,
            numberOfLines: 1,
            textOverflow: "ellipsis",
            userSelect: "none",
          }}
        >
          {meta()}
        </Text>
      </View>
      <SGlyph name="caretRight" size={13} color={tonal().muted} />
    </View>
  );
}

// ============================================================================
// Adaptive 16:9 Grid Card (Folder & Video)
// ============================================================================

export interface VideoGridCardProps {
  item: DriveItem;
  subtitleCount: number;
  onPress: () => void;
  onContextMenu: (e: ContextMenuEvent) => void;
}

const FOLDER_PREFETCH_DEBOUNCE_MS = 120;

export function VideoGridCard(props: VideoGridCardProps) {
  let prefetchTimer: number | undefined;
  const cancelPrefetch = () => {
    if (prefetchTimer !== undefined) {
      clearTimeout(prefetchTimer);
      prefetchTimer = undefined;
    }
  };
  cleanup(cancelPrefetch);

  const scheduleFolderPrefetch = () => {
    if (!props.item.isFolder) return;
    cancelPrefetch();
    const targetId = props.item.id;
    prefetchTimer = setTimeout(() => {
      prefetchTimer = undefined;
      driveStore.prefetchFolder(targetId);
    }, FOLDER_PREFETCH_DEBOUNCE_MS);
  };

  const progress = () =>
    props.item.isFolder ? undefined : playbackStore.getProgress(props.item.id);
  const progressRatio = () => {
    const p = progress();
    if (!p || p.duration <= 0) return 0;
    return Math.max(0, Math.min(1, p.position / p.duration));
  };

  const meta = () => {
    const kind = props.item.isFolder
      ? t("common.folder")
      : props.item.size != null
        ? formatFileSize(props.item.size)
        : t("common.video");
    const modified = props.item.lastModified
      ? formatRelativeTimeLocalized(props.item.lastModified)
      : null;
    return modified ? `${kind} · ${modified}` : kind;
  };

  return (
    <SMediaCard
      label={props.item.name}
      onPress={props.onPress}
      onContextMenu={props.onContextMenu}
      onMouseEnter={scheduleFolderPrefetch}
      onMouseLeave={cancelPrefetch}
    >
      <SMediaStage
        kind={props.item.isFolder ? "folder" : "video"}
        thumbnailUrl={props.item.thumbnailUrl}
      >
        <If when={!props.item.isFolder && props.subtitleCount > 0}>
          <SMediaBadge
            corner="topRight"
            icon="subtitles"
            text={String(props.subtitleCount)}
          />
        </If>
        <If when={progressRatio() > 0.01}>
          <SMediaBadge
            corner="bottomRight"
            text={formatDuration(progress()?.position ?? 0)}
          />
          <SProgressRail ratio={progressRatio()} />
        </If>
      </SMediaStage>
      <SMediaCaption title={props.item.name} meta={meta()} />
    </SMediaCard>
  );
}

// ============================================================================
// Multi-Column Sortable Table View (List Mode)
// ============================================================================

export interface BrowserListTableProps {
  items: readonly DriveItem[];
  subtitleCounts: Record<string, number>;
  onOpen: (item: DriveItem) => void;
  onContextMenu: (item: DriveItem, e: ContextMenuEvent) => void;
}

const COL_PROGRESS = 96;
const COL_MODIFIED = 120;
const COL_SIZE = 96;

export function BrowserListTable(props: BrowserListTableProps) {
  let rowPrefetchTimer: number | undefined;
  const cancelRowPrefetch = () => {
    if (rowPrefetchTimer !== undefined) {
      clearTimeout(rowPrefetchTimer);
      rowPrefetchTimer = undefined;
    }
  };
  cleanup(cancelRowPrefetch);

  const scheduleRowFolderPrefetch = (item: DriveItem) => {
    cancelRowPrefetch();
    if (!item.isFolder) return;
    const targetId = item.id;
    rowPrefetchTimer = setTimeout(() => {
      rowPrefetchTimer = undefined;
      driveStore.prefetchFolder(targetId);
    }, FOLDER_PREFETCH_DEBOUNCE_MS);
  };

  function SortColumnHeader(col: {
    field: SortField;
    label: string;
    width?: number;
    alignRight?: boolean;
  }) {
    const active = () => desktopUiStore.sortField() === col.field;
    return (
      <View
        role="button"
        accessibilityLabel={`Sort by ${col.label}`}
        onPress={() => void desktopUiStore.setSort(col.field)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: col.alignRight ? "flex-end" : "flex-start",
          gap: SSpace.xxs,
          ...(col.width ? { width: col.width, flexShrink: 0 } : { flex: 1, minWidth: 0 }),
          cursor: "pointer",
        }}
      >
        <Text
          style={{
            fontSize: SType.caption,
            fontWeight: "600",
            color: active() ? palette().titleOther : palette().subtitle,
            userSelect: "none",
          }}
        >
          {col.label}
        </Text>
        <If when={active()}>
          <SGlyph
            name={desktopUiStore.sortAscending() ? "caretUp" : "caretDown"}
            size={10}
            color={palette().titleOther}
          />
        </If>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, padding: SSpace.md }}>
      <View
        style={{
          flex: 1,
          backgroundColor: tonal().card,
          borderRadius: GRadii.lg,
          borderCurve: "continuous",
          boxShadow: palette().cardShadow,
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: SSpace.sm,
            height: 40,
            paddingHorizontal: SSpace.md,
            backgroundColor: tonal().block,
          }}
        >
          <SortColumnHeader field="name" label={t("browser.sortName")} />
          <View style={{ width: COL_PROGRESS, flexShrink: 0 }}>
            <Text
              style={{
                fontSize: SType.caption,
                fontWeight: "600",
                color: palette().subtitle,
                userSelect: "none",
              }}
            >
              {t("browser.colProgress")}
            </Text>
          </View>
          <SortColumnHeader
            field="modified"
            label={t("browser.sortModified")}
            width={COL_MODIFIED}
          />
          <SortColumnHeader
            field="size"
            label={t("browser.sortSize")}
            width={COL_SIZE}
            alignRight
          />
        </View>

        {/* Rows (virtualized) */}
        <List
          each={props.items}
          keyExtractor={(item) => item.id}
          estimatedItemSize={52}
          testID="browser-list-table"
          style={{ flex: 1 }}
        >
          {(item, idx) => {
              const prog = () =>
                item().isFolder
                  ? undefined
                  : playbackStore.getProgress(item().id);
              const subCount = () => props.subtitleCounts[item().id] ?? 0;
              const isLast = () => idx() === props.items.length - 1;

              return (
                <View
                  role="row"
                  accessibilityLabel={item().name}
                  onPress={() => props.onOpen(item())}
                  onContextMenu={(e) => props.onContextMenu(item(), e)}
                  onMouseEnter={() => scheduleRowFolderPrefetch(item())}
                  onMouseLeave={cancelRowPrefetch}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SSpace.sm,
                    minHeight: 48,
                    paddingHorizontal: SSpace.md,
                    paddingVertical: SSpace.xs,
                    borderBottomWidth: isLast() ? 0 : SHair.thin,
                    borderBottomColor: palette().divider,
                    cursor: "pointer",
                  }}
                  hoverStyle={{ backgroundColor: palette().cardHover }}
                  activeStyle={{ backgroundColor: palette().cardPressed }}
                >
                  {/* Name + Mini Preview */}
                  <View
                    style={{
                      flex: 1,
                      minWidth: 0,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: SSpace.sm,
                    }}
                  >
                    <View
                      style={{
                        width: 48,
                        height: 27,
                        flexShrink: 0,
                        borderRadius: SRadii.xs,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: item().isFolder
                          ? palette().pageStripe
                          : PLAYER_SURFACE,
                        overflow: "hidden",
                      }}
                    >
                      <If
                        when={item().isFolder}
                        else={
                          <If
                            when={item().thumbnailUrl}
                            else={
                              <SGlyph name="film" size={13} color={MEDIA_OVERLAY.glyph} />
                            }
                          >
                            {(url) => (
                              <Image
                                src={url()}
                                style={{
                                  width: "100%",
                                  height: "100%",
                                  objectFit: "cover",
                                }}
                              />
                            )}
                          </If>
                        }
                      >
                        <SGlyph name="folder" size={15} color={palette().icon} />
                      </If>
                    </View>

                    <Text
                      style={{
                        flex: 1,
                        fontSize: SType.body,
                        fontWeight: "500",
                        color: palette().title,
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                        userSelect: "none",
                      }}
                    >
                      {item().name}
                    </Text>

                    <If when={!item().isFolder && subCount() > 0}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SSpace.xxs,
                          paddingHorizontal: SSpace.xs,
                          paddingVertical: 1,
                          borderRadius: SRadii.xs,
                          backgroundColor: palette().page,
                          borderWidth: SHair.thin,
                          borderColor: palette().border,
                        }}
                      >
                        <SGlyph name="subtitles" size={11} color={palette().icon} />
                        <Text
                          style={{
                            fontSize: SType.micro,
                            fontWeight: "600",
                            color: palette().subtitle,
                            fontVariant: ["tabular-nums"],
                            userSelect: "none",
                          }}
                        >
                          {subCount()}
                        </Text>
                      </View>
                    </If>
                  </View>

                  {/* Progress Column */}
                  <View style={{ width: COL_PROGRESS, flexShrink: 0 }}>
                    <If
                      when={prog() && prog()!.duration > 0}
                      else={
                        <Text
                          style={{
                            fontSize: SType.caption,
                            color: palette().disabled,
                            userSelect: "none",
                          }}
                        >
                          —
                        </Text>
                      }
                    >
                      <View style={{ gap: SSpace.xxs }}>
                        <Text
                          style={{
                            fontSize: SType.micro,
                            color: palette().subtitle,
                            fontVariant: ["tabular-nums"],
                            userSelect: "none",
                          }}
                        >
                          {formatDuration(prog()!.position)}
                        </Text>
                        <View
                          style={{
                            height: 3,
                            borderRadius: 1.5,
                            backgroundColor: palette().groove,
                            overflow: "hidden",
                          }}
                        >
                          <View
                            style={{
                              height: 3,
                              width: `${Math.min(
                                100,
                                Math.round(
                                  (prog()!.position /
                                    Math.max(1, prog()!.duration)) *
                                    100,
                                ),
                              )}%`,
                              backgroundColor: palette().accent,
                            }}
                          />
                        </View>
                      </View>
                    </If>
                  </View>

                  {/* Modified */}
                  <Text
                    style={{
                      width: COL_MODIFIED,
                      flexShrink: 0,
                      fontSize: SType.caption,
                      color: palette().subtitle,
                      fontVariant: ["tabular-nums"],
                      userSelect: "none",
                    }}
                  >
                    {item().lastModified
                      ? formatRelativeTimeLocalized(item().lastModified!)
                      : "—"}
                  </Text>

                  {/* Size */}
                  <Text
                    style={{
                      width: COL_SIZE,
                      flexShrink: 0,
                      fontSize: SType.caption,
                      color: palette().subtitle,
                      textAlign: "right",
                      fontVariant: ["tabular-nums"],
                      userSelect: "none",
                    }}
                  >
                    {item().isFolder
                      ? t("common.folder")
                      : item().size != null
                        ? formatFileSize(item().size!)
                        : "—"}
                  </Text>
                </View>
              );
            }}
        </List>
      </View>
    </View>
  );
}
