/**
 * [INPUT]: depends on View, Text, Scroll, signal, computed, keymap, windowSize from nsh; depends on Input from nsh/base; depends on Menu from nsh/desktop; depends on localizeAppError, t from ../i18n; depends on DriveFolder, DriveItem, SortField, ViewMode, isVideoFile, sortDriveItems from ../models/drive; depends on computeSubtitleMatchCounts from ../services/subtitleService; depends on driveStore, folderStore, playbackStore, desktopUiStore from ../stores/; depends on palette, SRadii, SHair from ../theme/smartisan; depends on BrowserListTable, VideoGridCard, SGlyph, SControls from ../components/
 * [OUTPUT]: exports BrowserPage OneDrive library browser with breadcrumb toolbar, inline search, adaptive 2-6 column grid, and sortable table list view
 * [POS]: primary library browsing tab in src/pages/, mounted inside DesktopShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View, computed, keymap, signal } from "nsh";
import type { ContextMenuEvent, InputRef } from "nsh";
import { Input } from "nsh/base";
import { Menu } from "nsh/desktop";
import type { MenuItem } from "nsh/desktop";
import { isDesktopPlatform, isDesktopPlayerWindowFocused } from "../utils/platform";
import { localizeAppError, t } from "../i18n";
import { isVideoFile, sortDriveItems } from "../models/drive";
import type { DriveFolder, DriveItem, SortField, ViewMode } from "../models/drive";
import { computeSubtitleMatchCounts } from "../services/subtitleService";
import { desktopUiStore } from "../stores/desktopUiStore";
import { driveStore } from "../stores/driveStore";
import { folderStore } from "../stores/folderStore";
import { playbackStore } from "../stores/playbackStore";
import { SSpace } from "../theme/smartisan";
import { GRadii, liquidGlassStyle, tonal } from "../theme/liquidGlass";
import {
  BrowserListTable,
  FolderGridCard,
  VideoGridCard,
} from "../components/BrowserViews";
import {
  ConnectedSegmentGroup,
  GlassIconPill,
  LiquidGlassPane,
} from "../components/LiquidGlass";
import { SStateView, toastStore } from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import { contentWidth } from "../components/SLayout";

const VIEW_MODE_OPTIONS: readonly {
  value: ViewMode;
  label: string;
  icon: "grid" | "list";
}[] = [
  { value: "grid", label: "", icon: "grid" },
  { value: "list", label: "", icon: "list" },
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

  const folderItems = computed<DriveItem[]>(() =>
    visibleItems().filter((item) => item.isFolder),
  );

  const folderColumns = computed<number>(() => {
    const avail = contentWidth() - 48;
    if (avail < 460) return 1;
    return Math.max(2, Math.min(5, Math.floor((avail + 12) / 236)));
  });

  const gridColumns = computed<number>(() => {
    const avail = contentWidth() - 44;
    if (avail < 360) return 1;
    if (avail < 600) return 2;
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

  function renderContent() {
    if (!folderStore.selectedFolder()) {
      return (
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
      );
    }

    if (driveStore.loading() && driveStore.items().length === 0) {
      return <SStateView kind="loading" title={t("browser.loadingLibrary")} />;
    }

    const err = driveStore.error();
    if (err) {
      return (
        <SStateView
          kind="error"
          title={t("browser.errorLoadTitle")}
          message={localizeAppError(err)}
          actionLabel={t("common.retry")}
          onAction={() => void driveStore.refresh()}
        />
      );
    }

    const items = visibleItems();
    if (items.length === 0) {
      const activeQuery = query().trim();
      return (
        <SStateView
          kind="empty"
          icon={activeQuery ? "search" : "film"}
          title={
            activeQuery
              ? t("browser.emptyNoMatchTitle")
              : t("browser.emptyNoVideosTitle")
          }
          message={
            activeQuery
              ? t("browser.emptyNoMatchMessage", { query: activeQuery })
              : t("browser.emptyNoVideosMessage")
          }
          actionLabel={activeQuery ? t("common.clearFilter") : t("common.refresh")}
          onAction={() => {
            if (activeQuery) {
              query.set("");
            } else {
              void driveStore.refresh();
            }
          }}
        />
      );
    }

    if (desktopUiStore.viewMode() !== "grid") {
      return (
        <BrowserListTable
          items={items}
          subtitleCounts={subtitleCounts()}
          onOpen={(item) => handleOpenItem(item, false)}
          onContextMenu={showVideoContextMenu}
        />
      );
    }

    const folders = folderItems();
    const videos = videoPlaylist();

    return (
      <Scroll
        style={{ flex: 1 }}
        contentStyle={{
          paddingHorizontal: SSpace.md,
          paddingTop: 72,
          paddingBottom: SSpace.lg,
          gap: 20,
        }}
      >
        <If when={folders.length > 0}>
          <View style={{ gap: 10 }}>
            <Text
              style={{
                fontSize: 12,
                fontWeight: "600",
                letterSpacing: 0.4,
                color: tonal().muted,
                userSelect: "none",
              }}
            >
              {t("common.folder")} · {folders.length}
            </Text>
            <View
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${folderColumns()}, minmax(0, 1fr))`,
                gap: 10,
              }}
            >
              <Each of={folders} key={(item) => item.id}>
                {(item) => (
                  <FolderGridCard
                    item={item()}
                    onPress={() => handleOpenItem(item(), false)}
                  />
                )}
              </Each>
            </View>
          </View>
        </If>

        <If when={videos.length > 0}>
          <View style={{ gap: 10 }}>
            <If when={folders.length > 0}>
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  letterSpacing: 0.4,
                  color: tonal().muted,
                  userSelect: "none",
                }}
              >
                {t("common.video")} · {videos.length}
              </Text>
            </If>
            <View
              style={{
                display: "grid",
                gridTemplateColumns: `repeat(${gridColumns()}, minmax(0, 1fr))`,
                gap: SSpace.sm,
              }}
            >
              <Each of={videos} key={(item) => item.id}>
                {(item) => (
                  <VideoGridCard
                    item={item()}
                    subtitleCount={subtitleCounts()[item().id] ?? 0}
                    onPress={() => handleOpenItem(item(), false)}
                    onContextMenu={(e) => showVideoContextMenu(item(), e)}
                  />
                )}
              </Each>
            </View>
          </View>
        </If>
      </Scroll>
    );
  }

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: tonal().page,
        minWidth: 0,
        position: "relative",
      }}
    >
      {/* Floating Native Liquid Glass Toolbar over scrolling media */}
      <View
        style={{
          position: "absolute",
          top: 10,
          left: SSpace.md,
          right: SSpace.md,
          zIndex: 20,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          pointerEvents: "box-none",
        }}
      >
        <LiquidGlassPane
          variant="pill"
          style={{
            flex: 1,
            minWidth: 160,
            height: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 8,
          }}
        >
          <GlassIconPill
            icon="arrowLeft"
            label={t("common.back")}
            size={32}
            disabled={!driveStore.canGoBack()}
            onPress={() => void driveStore.goBack()}
          />
          <View
            style={{
              flex: 1,
              minWidth: 0,
              height: 32,
              flexDirection: "row",
              flexWrap: "nowrap",
              alignItems: "center",
              gap: 6,
              overflow: "hidden",
              paddingRight: 8,
            }}
          >
            <Each of={breadcrumbs()} key={(crumb) => crumb.id}>
              {(crumb, idx) => {
                const isLast = () => idx() === breadcrumbs().length - 1;
                const label = () =>
                  crumb().id === "root" ? t("common.oneDrive") : crumb().name;
                return (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 6,
                      minWidth: 0,
                      flexShrink: isLast() ? 1 : 0,
                    }}
                  >
                    <If when={idx() > 0}>
                      <SGlyph
                        name="caretRight"
                        size={11}
                        color={tonal().muted}
                      />
                    </If>
                    <View
                      role="button"
                      accessibilityLabel={label()}
                      onPress={() => {
                        if (isLast()) return;
                        query.set("");
                        void driveStore.jumpTo(idx());
                      }}
                      style={{
                        minWidth: 0,
                        flexShrink: isLast() ? 1 : 0,
                        paddingHorizontal: isLast() ? 2 : 6,
                        paddingVertical: 4,
                        borderRadius: GRadii.xs,
                        cursor: isLast() ? "default" : "pointer",
                      }}
                      hoverStyle={
                        isLast() ? undefined : { backgroundColor: tonal().block }
                      }
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: isLast() ? "600" : "500",
                          color: isLast()
                            ? tonal().onSurface
                            : tonal().onSurfaceVariant,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                          userSelect: "none",
                        }}
                      >
                        {label()}
                      </Text>
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>
        </LiquidGlassPane>

        {/* Liquid Glass Search Capsule */}
        <View
          style={[
            liquidGlassStyle({ variant: "pill", radius: GRadii.pill }),
            {
              width: 206,
              minWidth: 120,
              flexShrink: 1,
              height: 44,
              flexDirection: "row",
              alignItems: "center",
              gap: 7,
              paddingHorizontal: 14,
            },
          ]}
        >
          <SGlyph name="search" size={14} color={tonal().onSurfaceVariant} />
          <Input
            ref={(node) => {
              searchRef = node;
            }}
            value={query()}
            placeholder={t("browser.filterPlaceholder")}
            onChange={(e) => query.set(e.value)}
            style={{
              flex: 1,
              height: 28,
              fontSize: 13,
              lineHeight: 16,
              color: tonal().onSurface,
              placeholderColor: tonal().muted,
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
              <SGlyph name="close" size={12} color={tonal().onSurfaceVariant} />
            </View>
          </If>
        </View>

        <LiquidGlassPane
          variant="pill"
          style={{
            height: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 6,
            flexShrink: 0,
          }}
        >
          <If when={desktopUiStore.viewMode() === "grid"}>
            <ConnectedSegmentGroup
              compact
              options={getSortOptions()}
              value={desktopUiStore.sortField()}
              onChange={(field) => void desktopUiStore.setSort(field)}
            />
            <GlassIconPill
              icon={
                desktopUiStore.sortAscending() ? "sortAscending" : "sortDescending"
              }
              label={t("browser.toggleSortOrder")}
              size={32}
              onPress={() =>
                void desktopUiStore.setSortAscending(!desktopUiStore.sortAscending())
              }
            />
          </If>
          <ConnectedSegmentGroup
            compact
            options={VIEW_MODE_OPTIONS}
            value={desktopUiStore.viewMode()}
            onChange={(mode) => void desktopUiStore.setViewMode(mode)}
          />
          <GlassIconPill
            icon="refresh"
            label={t("browser.refreshFolder")}
            size={32}
            spin={driveStore.loading()}
            onPress={() => void driveStore.refresh()}
          />
        </LiquidGlassPane>
      </View>

      {/* Main Content */}
      <View
        style={{
          flex: 1,
          minHeight: 0,
          paddingTop: desktopUiStore.viewMode() !== "grid" ? 58 : 0,
        }}
      >
        {renderContent()}
      </View>
    </View>
  );
}
