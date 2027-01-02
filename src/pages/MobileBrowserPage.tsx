/**
 * [INPUT]: depends on View, Text, Scroll, signal, computed from nsh; depends on Haptics from nsh/mobile; depends on Button, Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle, Input, Spinner from nsh-ui; depends on localizeAppError, t from ../i18n; depends on DriveFolder, DriveItem, SortField, isVideoFile, sortDriveItems from ../models/drive; depends on getProgressFraction, isPlaybackFinished from ../models/playback; depends on computeSubtitleMatchCounts from ../services/subtitleService; depends on desktopUiStore, driveStore, folderStore, playbackStore from ../stores/; depends on formatDuration, formatFileSize from ../utils/format; depends on uiColors from ../theme/shadcn; depends on FolderRowCard, MobileActionSheet, VideoRowCard, SGlyph, toastStore from ../components/
 * [OUTPUT]: exports MobileBrowserPage nsh-ui phone library browser with Input search, Sheet sort/action menus, and touch media cards
 * [POS]: primary mobile library tab in src/pages/, mounted inside MobileShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View, computed, signal } from "nsh";
import { Haptics } from "nsh/mobile";
import {
  Button,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  Input,
  Spinner,
} from "nsh-ui";
import { localizeAppError, t } from "../i18n";
import { isVideoFile, sortDriveItems } from "../models/drive";
import type { DriveFolder, DriveItem, SortField } from "../models/drive";
import { getProgressFraction, isPlaybackFinished } from "../models/playback";
import { computeSubtitleMatchCounts } from "../services/subtitleService";
import { desktopUiStore } from "../stores/desktopUiStore";
import { driveStore } from "../stores/driveStore";
import { folderStore } from "../stores/folderStore";
import { playbackStore } from "../stores/playbackStore";
import { formatDuration, formatFileSize } from "../utils/format";
import { uiColors } from "../theme/shadcn";
import { GRadii, liquidGlassStyle, tonal } from "../theme/liquidGlass";
import { FolderRowCard, VideoRowCard } from "../components/MediaCards";
import { MobileActionSheet } from "../components/MobileActionSheet";
import { toastStore } from "../components/SControls";
import { SGlyph } from "../components/SGlyph";

export interface MobileBrowserPageProps {
  onPlayVideo: (
    video: DriveItem,
    playlist: DriveItem[],
    allFolderItems: DriveItem[],
    fromBeginning?: boolean,
  ) => void;
  onOpenFolderPicker: () => void;
}

const SORT_OPTIONS: readonly {
  field: SortField;
  labelKey: "browser.sortName" | "browser.sortDate" | "browser.sortSize";
}[] = [
  { field: "name", labelKey: "browser.sortName" },
  { field: "modified", labelKey: "browser.sortDate" },
  { field: "size", labelKey: "browser.sortSize" },
];

export function MobileBrowserPage(props: MobileBrowserPageProps) {
  const query = signal("");
  const searchOpen = signal(false);
  const sortSheetOpen = signal(false);
  const actionItem = signal<DriveItem | null>(null);

  const breadcrumbs = computed<DriveFolder[]>(() =>
    driveStore.stack().map((snap) => snap.folder),
  );

  const currentTitle = computed<string>(() => {
    const crumbs = breadcrumbs();
    if (crumbs.length === 0) {
      const root = folderStore.selectedFolder();
      if (!root) return t("nav.browse");
      return root.id === "root" ? t("common.oneDrive") : root.name;
    }
    const last = crumbs[crumbs.length - 1];
    return last.id === "root" ? t("common.oneDrive") : last.name;
  });

  const subtitleCounts = computed<Record<string, number>>(() =>
    computeSubtitleMatchCounts(driveStore.items()),
  );

  const visibleItems = computed<DriveItem[]>(() => {
    const mediaOnly = driveStore
      .items()
      .filter((item) => item.isFolder || isVideoFile(item.name));
    const sorted = sortDriveItems(
      mediaOnly,
      desktopUiStore.sortField(),
      desktopUiStore.sortAscending(),
    );
    const q = query().trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((item) => item.name.toLowerCase().includes(q));
  });

  const videoPlaylist = computed<DriveItem[]>(() =>
    visibleItems().filter((item) => !item.isFolder && isVideoFile(item.name)),
  );

  function handleOpenItem(item: DriveItem, fromBeginning = false) {
    Haptics.selection();
    if (item.isFolder) {
      query.set("");
      searchOpen.set(false);
      void driveStore.openFolder(item);
      return;
    }
    props.onPlayVideo(item, videoPlaylist(), driveStore.items(), fromBeginning);
  }

  function handleSortSelect(field: SortField) {
    Haptics.selection();
    void desktopUiStore.setSort(field);
    sortSheetOpen.set(false);
  }

  const sortActionLabels = () =>
    SORT_OPTIONS.map((opt) => {
      const active = desktopUiStore.sortField() === opt.field;
      const suffix = active
        ? desktopUiStore.sortAscending()
          ? " ↑"
          : " ↓"
        : "";
      return `${t(opt.labelKey)}${suffix}`;
    });

  const videoActionLabels = () => {
    const target = actionItem();
    if (!target) return [];
    const hasProgress = playbackStore.getProgress(target.id) !== undefined;
    const labels = [
      hasProgress ? t("browser.resumePlayback") : t("browser.play"),
      t("browser.playFromBeginning"),
    ];
    if (hasProgress) labels.push(t("browser.clearProgress"));
    return labels;
  };

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: tonal().page,
      }}
    >
      {/* Floating Native Liquid Glass Top Bar */}
      <View
        style={{
          paddingHorizontal: 14,
          paddingTop: 10,
          paddingBottom: 6,
          backgroundColor: tonal().page,
        }}
      >
        <View
          style={[
            liquidGlassStyle({ variant: "pill", radius: GRadii.pill }),
            {
              height: 48,
              paddingHorizontal: 10,
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
            },
          ]}
        >
        <If when={driveStore.canGoBack()}>
          <Button
            iconOnly
            accessibilityLabel={t("common.back")}
            variant="ghost"
            size="sm"
            onPress={() => {
              Haptics.selection();
              driveStore.goBack();
            }}
          >
            <SGlyph name="arrowLeft" size={16} color={uiColors().foreground} />
          </Button>
        </If>

        <View
          onPress={() => {
            if (!driveStore.canGoBack()) {
              Haptics.selection();
              props.onOpenFolderPicker();
            }
          }}
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 4,
          }}
        >
          <Text
            style={{
              fontSize: 18,
              fontWeight: "700",
              color: uiColors().foreground,
              numberOfLines: 1,
              textOverflow: "ellipsis",
              userSelect: "none",
            }}
          >
            {currentTitle()}
          </Text>
          <If when={!driveStore.canGoBack() && folderStore.selectedFolder() !== null}>
            <SGlyph
              name="caretDown"
              size={14}
              color={uiColors().mutedForeground}
            />
          </If>
        </View>

        <Button
          iconOnly
          accessibilityLabel={t("browser.filterPlaceholder")}
          variant={searchOpen() ? "secondary" : "ghost"}
          selected={searchOpen()}
          size="sm"
          onPress={() => {
            Haptics.selection();
            const next = !searchOpen();
            searchOpen.set(next);
            if (!next) query.set("");
          }}
        >
          <SGlyph name="search" size={16} color={uiColors().foreground} />
        </Button>

        <Button
          iconOnly
          accessibilityLabel={t("mobile.sortTitle")}
          variant="ghost"
          size="sm"
          onPress={() => {
            Haptics.selection();
            sortSheetOpen.set(true);
          }}
        >
          <SGlyph name="arrowsDownUp" size={16} color={uiColors().foreground} />
        </Button>

        <Button
          iconOnly
          accessibilityLabel={t("browser.refreshFolder")}
          variant="ghost"
          size="sm"
          loading={driveStore.refreshing()}
          onPress={() => {
            Haptics.selection();
            void driveStore.refresh();
          }}
        >
          <SGlyph name="refresh" size={16} color={uiColors().foreground} />
        </Button>
        </View>
      </View>

      {/* Expandable Search Input */}
      <If when={searchOpen()}>
        <View
          style={{
            paddingHorizontal: 14,
            paddingVertical: 8,
            backgroundColor: tonal().page,
          }}
        >
          <Input
            role="search"
            accessibilityLabel={t("browser.filterPlaceholder")}
            value={query()}
            placeholder={t("common.video")}
            cleanable
            onChange={(e) => query.set(e.value)}
          />
        </View>
      </If>

      {/* Breadcrumbs */}
      <If when={breadcrumbs().length > 1}>
        <View
          style={{
            paddingVertical: 8,
            paddingHorizontal: 14,
            backgroundColor: uiColors().muted,
            borderBottomWidth: 1,
            borderBottomColor: uiColors().border,
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: 6,
          }}
        >
          <Each of={breadcrumbs()} key={(c) => c.id}>
            {(crumb, idx) => {
              const isLast = () => idx() === breadcrumbs().length - 1;
              const label = () =>
                crumb().id === "root" ? t("common.oneDrive") : crumb().name;
              return (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <If when={idx() > 0}>
                    <SGlyph
                      name="caretRight"
                      size={11}
                      color={uiColors().mutedForeground}
                    />
                  </If>
                  <View
                    onPress={() => {
                      if (!isLast()) {
                        Haptics.selection();
                        driveStore.jumpTo(idx());
                      }
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: isLast() ? "600" : "500",
                        color: isLast()
                          ? uiColors().foreground
                          : uiColors().primary,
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
      </If>

      {/* Empty / Loading / Error States */}
      <If when={!folderStore.selectedFolder()}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            gap: 12,
          }}
        >
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SGlyph name="folder" size={20} color={uiColors().mutedForeground} />
              </EmptyMedia>
              <EmptyTitle>{t("browser.emptySelectRootTitle")}</EmptyTitle>
              <EmptyDescription>{t("browser.emptySelectRootMessage")}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <View style={{ gap: 8, width: "100%" }}>
                <Button variant="default" size="md" onPress={props.onOpenFolderPicker}>
                  {t("browser.chooseFolder")}
                </Button>
                <Button
                  variant="outline"
                  size="md"
                  onPress={() => {
                    void folderStore.select({ id: "root", name: "OneDrive" });
                  }}
                >
                  {t("browser.useWholeOneDrive")}
                </Button>
              </View>
            </EmptyContent>
          </Empty>
        </View>
      </If>

      <If when={folderStore.selectedFolder() !== null && driveStore.coldLoading()}>
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
          }}
        >
          <Spinner accessibilityLabel={t("browser.loadingLibrary")} size="lg" />
          <Text style={{ fontSize: 14, color: uiColors().mutedForeground }}>
            {t("browser.loadingLibrary")}
          </Text>
        </View>
      </If>

      <If
        when={
          folderStore.selectedFolder() !== null &&
          !driveStore.coldLoading() &&
          driveStore.error() !== null
        }
      >
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SGlyph name="warning" size={20} color={uiColors().destructive} />
              </EmptyMedia>
              <EmptyTitle>{t("browser.errorLoadTitle")}</EmptyTitle>
              <EmptyDescription>{localizeAppError(driveStore.error())}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button variant="default" size="sm" onPress={() => void driveStore.refresh()}>
                {t("common.retry")}
              </Button>
            </EmptyContent>
          </Empty>
        </View>
      </If>

      <If
        when={
          folderStore.selectedFolder() !== null &&
          !driveStore.coldLoading() &&
          driveStore.error() === null &&
          visibleItems().length === 0
        }
      >
        <View
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
          }}
        >
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <SGlyph
                  name={query().trim().length > 0 ? "search" : "film"}
                  size={20}
                  color={uiColors().mutedForeground}
                />
              </EmptyMedia>
              <EmptyTitle>
                {query().trim().length > 0
                  ? t("browser.emptyNoMatchTitle")
                  : t("browser.emptyNoVideosTitle")}
              </EmptyTitle>
              <EmptyDescription>
                {query().trim().length > 0
                  ? t("browser.emptyNoMatchMessage")
                  : t("browser.emptyNoVideosMessage")}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        </View>
      </If>

      {/* Media Cards List */}
      <If
        when={
          folderStore.selectedFolder() !== null &&
          !driveStore.coldLoading() &&
          driveStore.error() === null &&
          visibleItems().length > 0
        }
      >
        <Scroll style={{ flex: 1, width: "100%" }}>
          <View
            style={{
              paddingHorizontal: 16,
              paddingTop: 10,
              paddingBottom: 98,
              gap: 10,
            }}
          >
            <Each of={visibleItems()} key={(item) => item.id}>
              {(item) => {
                const progress = () => playbackStore.getProgress(item().id);
                const fraction = () => {
                  const p = progress();
                  if (!p || isPlaybackFinished(p)) return 0;
                  return getProgressFraction(p);
                };
                const subCount = () => subtitleCounts()[item().id] ?? 0;

                return (
                  <If
                    when={item().isFolder}
                    else={
                      <VideoRowCard
                        title={item().name}
                        thumbnailUrl={item().thumbnailUrl}
                        subtitleCount={subCount()}
                        progressFraction={fraction()}
                        accentMeta={
                          fraction() > 0 && progress() !== undefined
                            ? formatDuration(progress()?.position ?? 0)
                            : undefined
                        }
                        primaryMeta={
                          item().size !== undefined && (item().size ?? 0) > 0
                            ? formatFileSize(item().size ?? 0)
                            : undefined
                        }
                        onPress={() => handleOpenItem(item(), false)}
                        onMorePress={() => {
                          Haptics.selection();
                          actionItem.set(item());
                        }}
                      />
                    }
                  >
                    <FolderRowCard
                      name={item().name}
                      onPress={() => handleOpenItem(item(), false)}
                    />
                  </If>
                );
              }}
            </Each>
          </View>
        </Scroll>
      </If>

      {/* Bottom Sort Sheet */}
      <MobileActionSheet
        open={sortSheetOpen()}
        title={t("mobile.sortTitle")}
        actions={sortActionLabels()}
        cancel={t("common.cancel")}
        onSelect={(e) => {
          const opt = SORT_OPTIONS[e.index];
          if (opt) handleSortSelect(opt.field);
        }}
        onClose={() => sortSheetOpen.set(false)}
      />

      {/* Bottom Video Action Sheet */}
      <MobileActionSheet
        open={actionItem() !== null}
        title={actionItem()?.name ?? ""}
        actions={videoActionLabels()}
        destructive={2}
        cancel={t("common.cancel")}
        onSelect={(e) => {
          const target = actionItem();
          actionItem.set(null);
          if (!target) return;
          if (e.index === 0) {
            handleOpenItem(target, false);
          } else if (e.index === 1) {
            handleOpenItem(target, true);
          } else if (e.index === 2) {
            void playbackStore.clearProgress(target.id);
            toastStore.show(t("browser.toastProgressCleared"));
          }
        }}
        onClose={() => actionItem.set(null)}
      />
    </View>
  );
}
