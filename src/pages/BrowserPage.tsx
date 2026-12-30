/**
 * [INPUT]: depends on View, Text, Scroll, signal, computed, keymap, windowSize from nsh; depends on Input from nsh/base; depends on Menu from nsh/desktop; depends on localizeAppError, t from ../i18n; depends on DriveFolder, DriveItem, SortField, ViewMode, isVideoFile, sortDriveItems from ../models/drive; depends on computeSubtitleMatchCounts from ../services/subtitleService; depends on driveStore, folderStore, playbackStore, desktopUiStore from ../stores/; depends on palette, SRadii, SHair from ../theme/smartisan; depends on BrowserListTable, VideoGridCard, SGlyph, SControls from ../components/
 * [OUTPUT]: exports BrowserPage OneDrive library browser with breadcrumb toolbar, inline search, adaptive 2-6 column grid, and sortable table list view
 * [POS]: primary library browsing tab in src/pages/, mounted inside DesktopShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import {
  Scroll,
  Text,
  View,
  computed,
  keymap,
  signal,
  windowSize,
} from "nsh";
import type { ContextMenuEvent, InputRef } from "nsh";
import { Input } from "nsh/base";
import { Menu } from "nsh/desktop";
import type { MenuItem } from "nsh/desktop";
import { localizeAppError, t } from "../i18n";
import { isVideoFile, sortDriveItems } from "../models/drive";
import type { DriveFolder, DriveItem, SortField, ViewMode } from "../models/drive";
import { computeSubtitleMatchCounts } from "../services/subtitleService";
import { desktopUiStore } from "../stores/desktopUiStore";
import { driveStore } from "../stores/driveStore";
import { folderStore } from "../stores/folderStore";
import { playbackStore } from "../stores/playbackStore";
import { SHair, SRadii, palette } from "../theme/smartisan";
import { BrowserListTable, VideoGridCard } from "../components/BrowserViews";
import {
  SIconButton,
  SSegmentedControl,
  SStateView,
  toastStore,
} from "../components/SControls";
import { SGlyph } from "../components/SGlyph";

const VIEW_MODE_OPTIONS: readonly { value: ViewMode; icon: "grid" | "list" }[] = [
  { value: "grid", icon: "grid" },
  { value: "list", icon: "list" },
];

const getSortOptions = (): readonly { value: SortField; label: string }[] => [
  { value: "name", label: t("browser.sortName") },
  { value: "modified", label: t("browser.sortDate") },
  { value: "size", label: t("browser.sortSize") },
];

export interface BrowserPageProps {
  active?: boolean;
  modalOpen?: boolean;
  onPlayVideo: (
    video: DriveItem,
    playlist: DriveItem[],
    allFolderItems: DriveItem[],
    fromBeginning?: boolean,
  ) => void;
  onOpenFolderPicker: () => void;
}

export function BrowserPage(props: BrowserPageProps) {
  const query = signal("");
  let searchRef: InputRef | null = null;

  keymap.bind(
    "mod+f",
    () => {
      if (props.active === false || props.modalOpen) return;
      searchRef?.focus();
    },
    { when: "always" },
  );
  keymap.bind(
    "escape",
    () => {
      if (props.active === false || props.modalOpen) return;
      if (query().length > 0) {
        query.set("");
        searchRef?.blur();
      }
    },
    { when: "always" },
  );

  const breadcrumbs = computed<DriveFolder[]>(() =>
    driveStore.stack().map((snap) => snap.folder),
  );

  const subtitleCounts = computed<Record<string, number>>(() =>
    computeSubtitleMatchCounts(driveStore.items()),
  );

  const sortedMediaItems = computed<DriveItem[]>(() => {
    const mediaOnly = driveStore
      .items()
      .filter((item) => item.isFolder || isVideoFile(item.name));
    return sortDriveItems(
      mediaOnly,
      desktopUiStore.sortField(),
      desktopUiStore.sortAscending(),
    );
  });

  const visibleItems = computed<DriveItem[]>(() => {
    const q = query().trim().toLowerCase();
    const sorted = sortedMediaItems();
    if (!q) return sorted;
    return sorted.filter((item) => item.name.toLowerCase().includes(q));
  });

  const videoPlaylist = computed<DriveItem[]>(() =>
    visibleItems().filter((item) => !item.isFolder && isVideoFile(item.name)),
  );

  const gridColumns = computed<number>(() => {
    const sidebarW = desktopUiStore.sidebarCollapsed() ? 68 : 228;
    const avail = Math.max(420, windowSize().width - sidebarW - 44);
    return Math.max(2, Math.min(6, Math.floor((avail + 14) / 234)));
  });

  function handleOpenItem(item: DriveItem, fromBeginning = false) {
    if (item.isFolder) {
      query.set("");
      void driveStore.openFolder(item);
      return;
    }
    props.onPlayVideo(item, videoPlaylist(), driveStore.items(), fromBeginning);
  }

  function showVideoContextMenu(item: DriveItem, e: ContextMenuEvent) {
    if (item.isFolder) return;
    const prog = playbackStore.getProgress(item.id);
    const items: (MenuItem | false)[] = [
      {
        label:
          prog && prog.position > 5
            ? t("browser.resumePlayback")
            : t("browser.play"),
        onSelect: () => handleOpenItem(item, false),
      },
      Boolean(prog && prog.position > 5) && {
        label: t("browser.playFromBeginning"),
        onSelect: () => handleOpenItem(item, true),
      },
      Boolean(prog) && { type: "separator" as const },
      Boolean(prog) && {
        label: t("browser.clearProgress"),
        onSelect: () => {
          void playbackStore.clearProgress(item.id);
          toastStore.show(t("browser.toastProgressCleared"));
        },
      },
    ];
    void Menu.popup(items, e.pagePosition);
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette().page, minWidth: 0 }}>
      {/* Top Toolbar */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 14,
          paddingVertical: 11,
          backgroundColor: palette().card,
          borderBottomWidth: SHair.base,
          borderBottomColor: palette().border,
        }}
      >
        <SIconButton
          icon="arrowLeft"
          label={t("common.back")}
          size={30}
          disabled={!driveStore.canGoBack()}
          onPress={() => void driveStore.goBack()}
        />

        <Scroll
          horizontal
          scrollbar={false}
          style={{ flex: 1, minWidth: 80, height: 30 }}
          contentStyle={{
            flexDirection: "row",
            alignItems: "center",
            height: 30,
            gap: 4,
          }}
        >
          <Each of={breadcrumbs()} key={(b) => b.id}>
            {(crumb, idx) => {
              const isLast = () => idx() === breadcrumbs().length - 1;
              return (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <If when={idx() > 0}>
                    <SGlyph name="caretRight" size={11} color={palette().chevron} />
                  </If>
                  <View
                    role={isLast() ? undefined : "button"}
                    accessibilityLabel={
                      isLast()
                        ? undefined
                        : crumb().id === "root"
                          ? t("common.oneDrive")
                          : crumb().name
                    }
                    onPress={
                      isLast()
                        ? undefined
                        : () => {
                            query.set("");
                            void driveStore.jumpTo(idx());
                          }
                    }
                    style={{
                      paddingHorizontal: 8,
                      paddingVertical: 4,
                      borderRadius: SRadii.xs,
                      backgroundColor: isLast() ? palette().page : "transparent",
                      cursor: isLast() ? "default" : "pointer",
                    }}
                    hoverStyle={isLast() ? undefined : { backgroundColor: palette().cardPressed }}
                  >
                    <Text
                      style={{
                        fontSize: 13,
                        fontWeight: isLast() ? "600" : "500",
                        color: isLast() ? palette().title : palette().subtitle,
                        userSelect: "none",
                      }}
                    >
                      {crumb().id === "root" ? t("common.oneDrive") : crumb().name}
                    </Text>
                  </View>
                </View>
              );
            }}
          </Each>
        </Scroll>

        {/* Inline Search */}
        <View
          style={{
            width: 190,
            minWidth: 110,
            flexShrink: 1,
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
            placeholder={t("browser.filterPlaceholder")}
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

        {/* Sort Controls (Grid mode only; List mode sorts via column headers) */}
        <If when={desktopUiStore.viewMode() === "grid"}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <SSegmentedControl
              compact
              options={getSortOptions()}
              value={desktopUiStore.sortField()}
              onChange={(field) => void desktopUiStore.setSort(field)}
            />
            <SIconButton
              icon={
                desktopUiStore.sortAscending() ? "sortAscending" : "sortDescending"
              }
              label={t("browser.toggleSortOrder")}
              size={30}
              onPress={() =>
                void desktopUiStore.setSortAscending(!desktopUiStore.sortAscending())
              }
            />
          </View>
        </If>

        {/* View Mode Switch */}
        <SSegmentedControl
          compact
          options={VIEW_MODE_OPTIONS}
          value={desktopUiStore.viewMode()}
          onChange={(mode) => void desktopUiStore.setViewMode(mode)}
        />

        <SIconButton
          icon="refresh"
          label={t("browser.refreshFolder")}
          size={30}
          spin={driveStore.loading()}
          onPress={() => void driveStore.refresh()}
        />
      </View>

      {/* Main Content */}
      <If
        when={folderStore.selectedFolder()}
        else={
          <SStateView
            kind="empty"
            icon="folder"
            title={t("browser.emptySelectRootTitle")}
            message={t("browser.emptySelectRootMessage")}
            actionLabel={t("browser.chooseFolder")}
            onAction={props.onOpenFolderPicker}
            secondaryLabel={t("browser.useWholeOneDrive")}
            onSecondary={() =>
              void folderStore.select({ id: "root", name: "OneDrive" })
            }
          />
        }
      >
        <If
          when={driveStore.loading() && driveStore.items().length === 0}
          else={
            <If
              when={driveStore.error()}
              else={
                <If
                  when={visibleItems().length > 0}
                  else={
                    <SStateView
                      kind="empty"
                      icon={query().trim() ? "search" : "film"}
                      title={
                        query().trim()
                          ? t("browser.emptyNoMatchTitle")
                          : t("browser.emptyNoVideosTitle")
                      }
                      message={
                        query().trim()
                          ? t("browser.emptyNoMatchMessage", {
                              query: query().trim(),
                            })
                          : t("browser.emptyNoVideosMessage")
                      }
                      actionLabel={
                        query().trim()
                          ? t("common.clearFilter")
                          : t("common.refresh")
                      }
                      onAction={() => {
                        if (query().trim()) {
                          query.set("");
                        } else {
                          void driveStore.refresh();
                        }
                      }}
                    />
                  }
                >
                  <If
                    when={desktopUiStore.viewMode() === "grid"}
                    else={
                      <BrowserListTable
                        items={visibleItems()}
                        subtitleCounts={subtitleCounts()}
                        onOpen={(item) => handleOpenItem(item, false)}
                        onContextMenu={showVideoContextMenu}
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
                        <Each of={visibleItems()} key={(item) => item.id}>
                          {(item) => (
                            <VideoGridCard
                              item={item()}
                              subtitleCount={subtitleCounts()[item().id] ?? 0}
                              onPress={() => handleOpenItem(item(), false)}
                              onContextMenu={(e) =>
                                showVideoContextMenu(item(), e)
                              }
                            />
                          )}
                        </Each>
                      </View>
                    </Scroll>
                  </If>
                </If>
              }
            >
              {(err) => (
                <SStateView
                  kind="error"
                  title={t("browser.errorLoadTitle")}
                  message={localizeAppError(err())}
                  actionLabel={t("common.retry")}
                  onAction={() => void driveStore.refresh()}
                />
              )}
            </If>
          }
        >
          <SStateView kind="loading" title={t("browser.loadingLibrary")} />
        </If>
      </If>
    </View>
  );
}
