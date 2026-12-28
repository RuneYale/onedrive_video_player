/**
 * [INPUT]: depends on View, Text, Scroll, Image from nsh; depends on ContextMenuEvent from nsh; depends on DriveItem, SortField from ../models/drive; depends on desktopUiStore, playbackStore from ../stores/; depends on formatDuration, formatFileSize, formatRelativeTime from ../utils/format; depends on palette, PLAYER_SURFACE, SRadii, SHair from ../theme/smartisan; depends on SGlyph
 * [OUTPUT]: exports VideoGridCard and BrowserListTable view renderers
 * [POS]: library presentation views in src/components/, rendered by BrowserPage in grid and list modes
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Image, Scroll, Text, View } from "nsh";
import type { ContextMenuEvent } from "nsh";
import type { DriveItem, SortField } from "../models/drive";
import { desktopUiStore } from "../stores/desktopUiStore";
import { playbackStore } from "../stores/playbackStore";
import {
  formatDuration,
  formatFileSize,
  formatRelativeTime,
} from "../utils/format";
import { PLAYER_SURFACE, SHair, SRadii, palette } from "../theme/smartisan";
import { SGlyph } from "./SGlyph";

// ============================================================================
// Adaptive 16:9 Grid Card (Folder & Video)
// ============================================================================

export interface VideoGridCardProps {
  item: DriveItem;
  subtitleCount: number;
  onPress: () => void;
  onContextMenu: (e: ContextMenuEvent) => void;
}

export function VideoGridCard(props: VideoGridCardProps) {
  const progress = () =>
    props.item.isFolder ? undefined : playbackStore.getProgress(props.item.id);
  const progressRatio = () => {
    const p = progress();
    if (!p || p.duration <= 0) return 0;
    return Math.max(0, Math.min(1, p.position / p.duration));
  };

  return (
    <View
      role="button"
      onPress={props.onPress}
      onContextMenu={props.onContextMenu}
      style={{
        backgroundColor: palette().card,
        borderRadius: SRadii.lg,
        borderWidth: SHair.base,
        borderColor: palette().border,
        boxShadow: palette().cardShadow,
        overflow: "hidden",
        cursor: "pointer",
      }}
      hoverStyle={{ borderColor: palette().accent }}
      activeStyle={{ backgroundColor: palette().cardPressed }}
    >
      {/* 16:9 Media Stage */}
      <View
        style={{
          width: "100%",
          aspectRatio: "16 / 9",
          backgroundColor: props.item.isFolder
            ? palette().pageStripe
            : PLAYER_SURFACE,
          alignItems: "center",
          justifyContent: "center",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <If
          when={props.item.isFolder}
          else={
            <If
              when={props.item.thumbnailUrl}
              else={
                <SGlyph
                  name="film"
                  size={34}
                  color="rgba(255, 255, 255, 0.24)"
                />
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
              width: 52,
              height: 52,
              borderRadius: SRadii.xl,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: palette().accentTint,
            }}
          >
            <SGlyph name="folder" size={28} color={palette().accent} />
          </View>
        </If>

        {/* Subtitle Match Count Badge */}
        <If when={!props.item.isFolder && props.subtitleCount > 0}>
          <View
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              flexDirection: "row",
              alignItems: "center",
              gap: 3,
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: SRadii.xs,
              backgroundColor: "rgba(11, 11, 15, 0.78)",
              borderWidth: SHair.thin,
              borderColor: "rgba(255, 255, 255, 0.16)",
            }}
          >
            <SGlyph name="subtitles" size={11} color="#FFFFFF" />
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: "600",
                color: "#FFFFFF",
                fontVariant: ["tabular-nums"],
                userSelect: "none",
              }}
            >
              {props.subtitleCount}
            </Text>
          </View>
        </If>

        {/* Resume Timestamp Badge */}
        <If when={progressRatio() > 0.01}>
          <View
            style={{
              position: "absolute",
              right: 8,
              bottom: 10,
              paddingHorizontal: 6,
              paddingVertical: 2,
              borderRadius: SRadii.xs,
              backgroundColor: "rgba(11, 11, 15, 0.80)",
            }}
          >
            <Text
              style={{
                fontSize: 10.5,
                fontWeight: "600",
                color: "#FFFFFF",
                fontVariant: ["tabular-nums"],
                userSelect: "none",
              }}
            >
              {formatDuration(progress()?.position ?? 0)}
            </Text>
          </View>
        </If>

        {/* Bottom Progress Rail */}
        <If when={progressRatio() > 0.01}>
          <View
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              bottom: 0,
              height: 3.5,
              backgroundColor: "rgba(255, 255, 255, 0.22)",
            }}
          >
            <View
              style={{
                height: 3.5,
                width: `${Math.round(progressRatio() * 100)}%`,
                backgroundColor: palette().accent,
              }}
            />
          </View>
        </If>
      </View>

      {/* Card Footer */}
      <View style={{ paddingHorizontal: 12, paddingVertical: 10, gap: 4 }}>
        <Text
          style={{
            fontSize: 13,
            fontWeight: "500",
            lineHeight: 18,
            color: palette().title,
            numberOfLines: 2,
            textOverflow: "ellipsis",
            userSelect: "none",
          }}
        >
          {props.item.name}
        </Text>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
          }}
        >
          <Text
            style={{
              fontSize: 11.5,
              color: palette().subtitle,
              fontVariant: ["tabular-nums"],
              userSelect: "none",
            }}
          >
            {props.item.isFolder
              ? "Folder"
              : props.item.size != null
                ? formatFileSize(props.item.size)
                : "Video"}
          </Text>
          <If when={props.item.lastModified}>
            {(dt) => (
              <Text
                style={{
                  fontSize: 11,
                  color: palette().subtitleOther,
                  fontVariant: ["tabular-nums"],
                  userSelect: "none",
                }}
              >
                {formatRelativeTime(dt())}
              </Text>
            )}
          </If>
        </View>
      </View>
    </View>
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

export function BrowserListTable(props: BrowserListTableProps) {
  function SortColumnHeader(col: {
    field: SortField;
    label: string;
    width?: number;
    alignRight?: boolean;
  }) {
    const active = () => desktopUiStore.sortField() === col.field;
    return (
      <View
        onPress={() => void desktopUiStore.setSort(col.field)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: col.alignRight ? "flex-end" : "flex-start",
          gap: 5,
          ...(col.width ? { width: col.width, flexShrink: 0 } : { flex: 1, minWidth: 0 }),
          cursor: "pointer",
        }}
      >
        <Text
          style={{
            fontSize: 11.5,
            fontWeight: "600",
            letterSpacing: 0.3,
            color: active() ? palette().accentText : palette().subtitle,
            userSelect: "none",
          }}
        >
          {col.label}
        </Text>
        <If when={active()}>
          <SGlyph
            name={desktopUiStore.sortAscending() ? "caretUp" : "caretDown"}
            size={10}
            color={palette().accent}
          />
        </If>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, padding: 18 }}>
      <View
        style={{
          flex: 1,
          backgroundColor: palette().card,
          borderRadius: SRadii.lg,
          borderWidth: SHair.base,
          borderColor: palette().border,
          boxShadow: palette().cardShadow,
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 14,
            paddingHorizontal: 16,
            paddingVertical: 10,
            backgroundColor: palette().dialogHeader,
            borderBottomWidth: SHair.base,
            borderBottomColor: palette().border,
          }}
        >
          <SortColumnHeader field="name" label="Name" />
          <View style={{ width: 96, flexShrink: 0 }}>
            <Text
              style={{
                fontSize: 11.5,
                fontWeight: "600",
                color: palette().subtitle,
                userSelect: "none",
              }}
            >
              Progress
            </Text>
          </View>
          <SortColumnHeader field="modified" label="Modified" width={120} />
          <SortColumnHeader field="size" label="Size" width={96} alignRight />
        </View>

        {/* Rows */}
        <Scroll style={{ flex: 1 }}>
          <Each of={props.items} key={(item) => item.id}>
            {(item) => {
              const prog = () =>
                item().isFolder
                  ? undefined
                  : playbackStore.getProgress(item().id);
              const subCount = () => props.subtitleCounts[item().id] ?? 0;

              return (
                <View
                  role="row"
                  onPress={() => props.onOpen(item())}
                  onContextMenu={(e) => props.onContextMenu(item(), e)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 14,
                    paddingHorizontal: 16,
                    paddingVertical: 10,
                    borderBottomWidth: SHair.thin,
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
                      gap: 11,
                    }}
                  >
                    <View
                      style={{
                        width: 44,
                        height: 26,
                        flexShrink: 0,
                        borderRadius: SRadii.xs,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: item().isFolder
                          ? palette().accentTint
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
                              <SGlyph
                                name="film"
                                size={13}
                                color="rgba(255,255,255,0.48)"
                              />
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
                        <SGlyph name="folder" size={14} color={palette().accent} />
                      </If>
                    </View>

                    <Text
                      style={{
                        flex: 1,
                        fontSize: 13.5,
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
                          gap: 3,
                          paddingHorizontal: 6,
                          paddingVertical: 2,
                          borderRadius: SRadii.xs,
                          backgroundColor: palette().accentTint,
                        }}
                      >
                        <SGlyph name="subtitles" size={11} color={palette().accent} />
                        <Text
                          style={{
                            fontSize: 10.5,
                            fontWeight: "600",
                            color: palette().accentText,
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
                  <View style={{ width: 96, flexShrink: 0 }}>
                    <If
                      when={prog() && prog()!.duration > 0}
                      else={
                        <Text
                          style={{
                            fontSize: 12,
                            color: palette().subtitleOther,
                            userSelect: "none",
                          }}
                        >
                          —
                        </Text>
                      }
                    >
                      <View style={{ gap: 3 }}>
                        <Text
                          style={{
                            fontSize: 11,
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
                      width: 120,
                      flexShrink: 0,
                      fontSize: 12,
                      color: palette().subtitle,
                      fontVariant: ["tabular-nums"],
                      userSelect: "none",
                    }}
                  >
                    {item().lastModified
                      ? formatRelativeTime(item().lastModified!)
                      : "—"}
                  </Text>

                  {/* Size */}
                  <Text
                    style={{
                      width: 96,
                      flexShrink: 0,
                      fontSize: 12,
                      color: palette().subtitle,
                      textAlign: "right",
                      fontVariant: ["tabular-nums"],
                      userSelect: "none",
                    }}
                  >
                    {item().isFolder
                      ? "Folder"
                      : item().size != null
                        ? formatFileSize(item().size!)
                        : "—"}
                  </Text>
                </View>
              );
            }}
          </Each>
        </Scroll>
      </View>
    </View>
  );
}
