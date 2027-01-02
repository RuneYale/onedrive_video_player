/**
 * [INPUT]: depends on View, Scroll, computed, keymap, signal from nsh; depends on ContextMenuEvent, InputRef from nsh; depends on AlertDialog from nsh/base; depends on Menu, focusedWindow from nsh/desktop; depends on formatRelativeTimeLocalized, t from ../i18n; depends on RecentPlayItem from ../models/playback; depends on playbackStore from ../stores/; depends on formatDuration from ../utils/format; depends on palette, SHair, SSpace from ../theme/smartisan; depends on SGlyph, SControls, SLayout, SMedia from ../components/
 * [OUTPUT]: exports RecentPage watch history card grid with inline filter, resume playback, and Clear all confirmation
 * [POS]: watch history tab in src/pages/, mounted inside DesktopShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, View, computed, keymap, signal } from "nsh";
import type { ContextMenuEvent, InputRef } from "nsh";
import { AlertDialog } from "nsh/base";
import { Menu } from "nsh/desktop";
import { formatRelativeTimeLocalized, t } from "../i18n";
import { isDesktopPlatform, isDesktopPlayerWindowFocused } from "../utils/platform";
import type { RecentPlayItem } from "../models/playback";
import { playbackStore } from "../stores/playbackStore";
import { formatDuration } from "../utils/format";
import { SSpace } from "../theme/smartisan";
import { tonal } from "../theme/liquidGlass";
import {
  SIconButton,
  SSecondaryButton,
  SStateView,
  toastStore,
} from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import {
  SPageHeader,
  SPageTitle,
  SSearchField,
  contentWidth,
} from "../components/SLayout";
import {
  SMediaBadge,
  SMediaCaption,
  SMediaCard,
  SMediaStage,
  SProgressRail,
} from "../components/SMedia";

export interface RecentPageProps {
  active?: boolean;
  modalOpen?: boolean;
  onPlayRecent: (item: RecentPlayItem, fromBeginning?: boolean) => void;
  onBrowse?: () => void;
}

export function RecentPage(props: RecentPageProps) {
  const query = signal("");
  let searchRef: InputRef | null = null;

  if (isDesktopPlatform()) {
    keymap.bind(
      "mod+f",
      () => {
        if (
          props.active === false ||
          props.modalOpen ||
          isDesktopPlayerWindowFocused()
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
          isDesktopPlayerWindowFocused()
        )
          return;
        if (query().length > 0) {
          query.set("");
          searchRef?.blur();
        }
      },
      { when: "always" },
    );
  }

  const filtered = computed<RecentPlayItem[]>(() => {
    const q = query().trim().toLowerCase();
    const list = playbackStore.recentItems();
    if (!q) return list;
    return list.filter((entry) =>
      (entry.name ?? entry.id).toLowerCase().includes(q),
    );
  });

  const gridColumns = computed<number>(() => {
    const raw = contentWidth() - SSpace.md * 2;
    if (raw < 420) return 1;
    return Math.max(2, Math.min(5, Math.floor((raw + SSpace.sm) / 256)));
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
    <View style={{ flex: 1, backgroundColor: tonal().page, minWidth: 0 }}>
      {/* Unified 48px Top Toolbar */}
      <SPageHeader>
        <SPageTitle
          title={t("recent.title")}
          count={playbackStore.recentItems().length}
        />
        <View style={{ flex: 1 }} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: SSpace.sm }}>
          <SSearchField
            value={query()}
            onChange={(val) => query.set(val)}
            placeholder={t("recent.filterPlaceholder")}
            width={220}
            inputRef={(node) => {
              searchRef = node;
            }}
          />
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
      </SPageHeader>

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
        <Scroll style={{ flex: 1 }} contentStyle={{ padding: SSpace.md }}>
          <View
            style={{
              display: "grid",
              gridTemplateColumns: `repeat(${gridColumns()}, minmax(0, 1fr))`,
              gap: SSpace.sm,
            }}
          >
            <Each of={filtered()} key={(entry) => entry.id}>
              {(entry) => {
                const ratio = () => {
                  const e = entry();
                  if (e.duration <= 0) return 0;
                  return Math.max(0, Math.min(1, e.position / e.duration));
                };
                const timeBadge = () => {
                  const e = entry();
                  return e.duration > 0
                    ? `${formatDuration(e.position)} / ${formatDuration(e.duration)}`
                    : formatDuration(e.position);
                };

                return (
                  <SMediaCard
                    label={entry().name ?? entry().id}
                    onPress={() => props.onPlayRecent(entry(), false)}
                    onContextMenu={(e) => showContextMenu(entry(), e)}
                  >
                    <SMediaStage kind="video" thumbnailUrl={entry().thumbnailUrl}>
                      {/* Native Liquid Glass Play Circle Overlay */}
                      <View
                        style={{
                          position: "absolute",
                          width: 40,
                          height: 40,
                          borderRadius: 20,
                          glassEffect: "clear interactive",
                          glassTintColor: "rgba(18, 20, 28, 0.48)",
                          backdropFilter: "blur(12px) saturate(180%)",
                          backgroundColor: "rgba(18, 20, 28, 0.48)",
                          boxShadow:
                            "inset 0 1px 0.6px rgba(255, 255, 255, 0.42), 0 6px 18px rgba(0, 0, 0, 0.36)",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <SGlyph name="play" size={15} color="#FFFFFF" />
                      </View>
                      <SMediaBadge corner="bottomRight" text={timeBadge()} />
                      <SProgressRail ratio={ratio()} />
                    </SMediaStage>
                    <SMediaCaption
                      title={entry().name ?? entry().id}
                      meta={formatRelativeTimeLocalized(entry().updatedAt)}
                      trailing={
                        <SIconButton
                          icon="trash"
                          label={t("recent.removeFromHistory")}
                          size={24}
                          iconSize={12}
                          danger
                          onPress={() => removeOne(entry())}
                        />
                      }
                    />
                  </SMediaCard>
                );
              }}
            </Each>
          </View>
        </Scroll>
      </If>
    </View>
  );
}
