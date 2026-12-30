/**
 * [INPUT]: depends on View, Text, Scroll, Image, signal, computed, keymap, windowSize from nsh; depends on AlertDialog, Input from nsh/base; depends on Menu from nsh/desktop; depends on formatRelativeTimeLocalized, t from ../i18n; depends on RecentPlayItem from ../models/playback; depends on playbackStore, desktopUiStore from ../stores/; depends on formatDuration from ../utils/format; depends on palette, PLAYER_SURFACE, SRadii, SHair from ../theme/smartisan; depends on SGlyph, SControls from ../components/
 * [OUTPUT]: exports RecentPage watch history card grid with inline filter, resume playback, and Clear all confirmation
 * [POS]: watch history tab in src/pages/, mounted inside DesktopShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import {
  Image,
  Scroll,
  Text,
  View,
  computed,
  keymap,
  signal,
  windowSize,
} from "nsh";
import type { ContextMenuEvent, InputRef } from "nsh";
import { AlertDialog, Input } from "nsh/base";
import { Menu, focusedWindow } from "nsh/desktop";
import { formatRelativeTimeLocalized, t } from "../i18n";
import type { RecentPlayItem } from "../models/playback";
import { desktopUiStore } from "../stores/desktopUiStore";
import { playbackStore } from "../stores/playbackStore";
import { formatDuration } from "../utils/format";
import { PLAYER_SURFACE, SHair, SRadii, palette } from "../theme/smartisan";
import {
  SIconButton,
  SSecondaryButton,
  SStateView,
  toastStore,
} from "../components/SControls";
import { SGlyph } from "../components/SGlyph";

export interface RecentPageProps {
  active?: boolean;
  modalOpen?: boolean;
  onPlayRecent: (item: RecentPlayItem, fromBeginning?: boolean) => void;
  onBrowse?: () => void;
}

export function RecentPage(props: RecentPageProps) {
  const query = signal("");
  let searchRef: InputRef | null = null;

  keymap.bind(
    "mod+f",
    () => {
      if (
        props.active === false ||
        props.modalOpen ||
        (focusedWindow()?.id ?? "").startsWith("player")
      )
        return;
      searchRef?.focus();
    },
    { when: "always" },
  );

  keymap.bind(
    "escape",
    () => {
      if (
        props.active === false ||
        props.modalOpen ||
        (focusedWindow()?.id ?? "").startsWith("player")
      )
        return;
      if (query().length > 0) {
        query.set("");
        searchRef?.blur();
      }
    },
    { when: "always" },
  );

  const filtered = computed<RecentPlayItem[]>(() => {
    const q = query().trim().toLowerCase();
    const list = playbackStore.recentItems();
    if (!q) return list;
    return list.filter((entry) =>
      (entry.name ?? entry.id).toLowerCase().includes(q),
    );
  });

  const gridColumns = computed<number>(() => {
    const sidebarW = desktopUiStore.sidebarCollapsed() ? 68 : 228;
    const avail = Math.max(420, windowSize().width - sidebarW - 44);
    return Math.max(2, Math.min(5, Math.floor((avail + 14) / 256)));
  });

  async function confirmClearAll() {
    const res = await AlertDialog.show({
      title: t("recent.clearAllConfirmTitle"),
      description: t("recent.clearAllConfirmDesc"),
      actions: [
        { id: "cancel", label: t("common.cancel"), role: "cancel" },
        { id: "clear", label: t("common.clearAll"), role: "destructive" },
      ],
    });
    if (res.action === "clear") {
      await playbackStore.clearAllProgress();
      toastStore.show(t("recent.toastHistoryCleared"));
    }
  }

  function removeOne(item: RecentPlayItem) {
    void playbackStore.clearProgress(item.id);
    toastStore.show(t("recent.toastRemoved"));
  }

  function showContextMenu(item: RecentPlayItem, e: ContextMenuEvent) {
    void Menu.popup(
      [
        {
          label: t("browser.resumePlayback"),
          onSelect: () => props.onPlayRecent(item, false),
        },
        {
          label: t("browser.playFromBeginning"),
          onSelect: () => props.onPlayRecent(item, true),
        },
        { type: "separator" },
        {
          label: t("recent.removeFromHistory"),
          onSelect: () => removeOne(item),
        },
      ],
      e.pagePosition,
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette().page, minWidth: 0 }}>
      {/* Top Toolbar */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          paddingHorizontal: 18,
          paddingVertical: 11,
          backgroundColor: palette().card,
          borderBottomWidth: SHair.base,
          borderBottomColor: palette().border,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text
            style={{
              fontSize: 15,
              fontWeight: "600",
              color: palette().title,
              userSelect: "none",
            }}
          >
            {t("recent.title")}
          </Text>
          <View
            style={{
              paddingHorizontal: 7,
              paddingVertical: 2,
              borderRadius: SRadii.pill,
              backgroundColor: palette().page,
              borderWidth: SHair.thin,
              borderColor: palette().border,
            }}
          >
            <Text
              style={{
                fontSize: 11.5,
                fontWeight: "600",
                color: palette().subtitle,
                fontVariant: ["tabular-nums"],
                userSelect: "none",
              }}
            >
              {playbackStore.recentItems().length}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          {/* Inline Filter */}
          <View
            style={{
              width: 220,
              height: 30,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 9,
              borderRadius: SRadii.sm,
              backgroundColor: palette().page,
              borderWidth: SHair.base,
              borderColor: palette().border,
            }}
          >
            <SGlyph name="search" size={13} color={palette().icon} />
            <Input
              ref={(node) => {
                searchRef = node;
              }}
              value={query()}
              placeholder={t("recent.filterPlaceholder")}
              onChange={(e) => query.set(e.value)}
              style={{
                flex: 1,
                height: 26,
                fontSize: 12.5,
                lineHeight: 16,
                color: palette().title,
                placeholderColor: palette().subtitleOther,
                backgroundColor: "transparent",
                padding: 0,
              }}
            />
            <If when={query().length > 0}>
              <View
                role="button"
                accessibilityLabel={t("common.clearSearch")}
                onPress={() => query.set("")}
                style={{ cursor: "pointer", padding: 2 }}
              >
                <SGlyph name="close" size={11} color={palette().icon} />
              </View>
            </If>
          </View>

          <If when={playbackStore.recentItems().length > 0}>
            <SSecondaryButton
              label={t("common.clearAll")}
              icon="trash"
              danger
              compact
              onPress={() => void confirmClearAll()}
            />
          </If>
        </View>
      </View>

      {/* Content */}
      <If
        when={filtered().length > 0}
        else={
          <SStateView
            kind="empty"
            icon={query().trim() ? "search" : "history"}
            title={
              query().trim()
                ? t("recent.emptyNoMatchTitle")
                : t("recent.emptyNoHistoryTitle")
            }
            message={
              query().trim()
                ? t("recent.emptyNoMatchMessage", { query: query().trim() })
                : t("recent.emptyNoHistoryMessage")
            }
            actionLabel={
              query().trim()
                ? t("common.clearFilter")
                : props.onBrowse
                  ? t("recent.browseLibrary")
                  : undefined
            }
            onAction={query().trim() ? () => query.set("") : props.onBrowse}
          />
        }
      >
        <Scroll style={{ flex: 1 }} contentStyle={{ padding: 20 }}>
          <View
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${gridColumns()}, minmax(0, 1fr))`,
              gap: 14,
            }}
          >
            <Each of={filtered()} key={(entry) => entry.id}>
              {(entry) => {
                const ratio = () => {
                  const e = entry();
                  if (e.duration <= 0) return 0;
                  return Math.max(0, Math.min(1, e.position / e.duration));
                };

                return (
                  <View
                    role="button"
                    onPress={() => props.onPlayRecent(entry(), false)}
                    onContextMenu={(e) => showContextMenu(entry(), e)}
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
                    {/* 16:9 Preview */}
                    <View
                      style={{
                        width: "100%",
                        aspectRatio: "16 / 9",
                        backgroundColor: PLAYER_SURFACE,
                        alignItems: "center",
                        justifyContent: "center",
                        position: "relative",
                        overflow: "hidden",
                      }}
                    >
                      <If
                        when={entry().thumbnailUrl}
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
                            style={{
                              width: "100%",
                              height: "100%",
                              objectFit: "cover",
                            }}
                          />
                        )}
                      </If>

                      {/* Play Circle Overlay */}
                      <View
                        style={{
                          position: "absolute",
                          width: 38,
                          height: 38,
                          borderRadius: 19,
                          backgroundColor: "rgba(11, 11, 15, 0.66)",
                          borderWidth: SHair.base,
                          borderColor: "rgba(255, 255, 255, 0.24)",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <SGlyph name="play" size={16} color="#FFFFFF" />
                      </View>

                      {/* Timestamp Pill */}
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
                          {entry().duration > 0
                            ? `${formatDuration(entry().position)} / ${formatDuration(entry().duration)}`
                            : formatDuration(entry().position)}
                        </Text>
                      </View>

                      {/* Progress Bar */}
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
                            width: `${Math.round(ratio() * 100)}%`,
                            backgroundColor: palette().accent,
                          }}
                        />
                      </View>
                    </View>

                    {/* Footer */}
                    <View
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        gap: 6,
                      }}
                    >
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
                        {entry().name ?? entry().id}
                      </Text>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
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
                          {formatRelativeTimeLocalized(entry().updatedAt)}
                        </Text>
                        <SIconButton
                          icon="trash"
                          label={t("recent.removeFromHistory")}
                          size={26}
                          iconSize={13}
                          danger
                          onPress={() => removeOne(entry())}
                        />
                      </View>
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>
        </Scroll>
      </If>
    </View>
  );
}
