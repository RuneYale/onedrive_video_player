/**
 * [INPUT]: depends on View, Text, cleanup, effect, signal from nsh; depends on BackHandler, Haptics from nsh/mobile; depends on t, TranslationKey from ../i18n; depends on DriveItem from ../models/drive; depends on PlayerLaunchRequest, RecentPlayItem from ../models/playback; depends on driveStore, folderStore from ../stores/; depends on SGlyphName from ../theme/glyphs; depends on GRadii, SPRING_MORPH, liquidGlassStyle, tonal from ../theme/liquidGlass; depends on safeTopInset, safeBottomInset from ../utils/platform; depends on FolderPickerModal, SGlyph, toastStore from ../components/; depends on MobileBrowserPage, MobileRecentPage, MobileSettingsPage
 * [OUTPUT]: exports MobileShell authenticated mobile navigation shell with floating native Liquid Glass NavigationDock
 * [POS]: signed-in mobile application shell in src/pages/, rendered by App.tsx on Android/iOS
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, cleanup, effect, signal } from "nsh";
import { BackHandler, Haptics } from "nsh/mobile";
import { type TranslationKey, t } from "../i18n";
import type { DriveItem } from "../models/drive";
import type { PlayerLaunchRequest, RecentPlayItem } from "../models/playback";
import { driveStore } from "../stores/driveStore";
import { folderStore } from "../stores/folderStore";
import type { SGlyphName } from "../theme/glyphs";
import { GRadii, SPRING_MORPH, liquidGlassStyle, tonal } from "../theme/liquidGlass";
import { safeBottomInset, safeTopInset } from "../utils/platform";
import { FolderPickerModal } from "../components/FolderPickerModal";
import { toastStore } from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import { MobileBrowserPage } from "./MobileBrowserPage";
import { MobileRecentPage } from "./MobileRecentPage";
import { MobileSettingsPage } from "./MobileSettingsPage";

export type MobileTab = "browse" | "recent" | "settings";

export interface MobileShellProps {
  onOpenPlayer: (req: PlayerLaunchRequest) => void;
}

interface MobileTabDef {
  id: MobileTab;
  labelKey: TranslationKey;
  icon: SGlyphName;
}

const MOBILE_TABS: readonly MobileTabDef[] = [
  { id: "browse", labelKey: "nav.browse", icon: "folder" },
  { id: "recent", labelKey: "nav.recent", icon: "history" },
  { id: "settings", labelKey: "nav.settings", icon: "settings" },
];

export function MobileShell(props: MobileShellProps) {
  const activeTab = signal<MobileTab>("browse");
  const recentMounted = signal(false);
  const settingsMounted = signal(false);
  const folderPickerOpen = signal(false);

  function selectTab(tab: MobileTab) {
    if (tab !== activeTab()) Haptics.selection();
    if (tab === "recent" && !recentMounted()) recentMounted.set(true);
    if (tab === "settings" && !settingsMounted()) settingsMounted.set(true);
    activeTab.set(tab);
  }

  let lastOpenedRootId: string | null = null;
  let shellAlive = true;
  cleanup(() => {
    shellAlive = false;
  });
  effect(() => {
    const root = folderStore.selectedFolder();
    if (root && root.id !== lastOpenedRootId) {
      const target = { id: root.id, name: root.name };
      lastOpenedRootId = target.id;
      void Promise.resolve().then(() => {
        if (shellAlive && lastOpenedRootId === target.id) {
          void driveStore.openRoot(target);
        }
      });
    } else if (!root) {
      lastOpenedRootId = null;
    }
  });

  const unsubscribeBack = BackHandler.on("press", () => {
    if (folderPickerOpen()) {
      folderPickerOpen.set(false);
      return true;
    }
    if (activeTab() === "browse" && driveStore.canGoBack()) {
      driveStore.goBack();
      return true;
    }
    if (activeTab() !== "browse") {
      selectTab("browse");
      return true;
    }
    return false;
  });
  cleanup(() => {
    unsubscribeBack();
  });

  function handleSelectFolder(id: string, name: string) {
    void folderStore.select({ id, name });
    selectTab("browse");
    const displayName = id === "root" ? t("common.oneDrive") : name;
    toastStore.show(t("browser.toastLibrarySet", { name: displayName }));
  }

  function handlePlayRecent(recent: RecentPlayItem, fromBeginning = false) {
    const video: DriveItem = {
      id: recent.id,
      name: recent.name ?? recent.id,
      isFolder: false,
      size: recent.size,
      parentId: recent.parentId,
      thumbnailUrl: recent.thumbnailUrl,
    };
    props.onOpenPlayer({
      video,
      playlist: [video],
      allFolderItems: [video],
      startFromBeginning: fromBeginning,
    });
  }

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: tonal().page,
        paddingTop: safeTopInset(),
        position: "relative",
      }}
    >
      {/* Tab Content Viewport */}
      <View style={{ flex: 1, minHeight: 0, width: "100%" }}>
        <View
          style={{
            flex: 1,
            display: activeTab() === "browse" ? "flex" : "none",
          }}
        >
          <MobileBrowserPage
            onPlayVideo={(video, playlist, allFolderItems, fromBeginning) =>
              props.onOpenPlayer({
                video,
                playlist,
                allFolderItems,
                startFromBeginning: fromBeginning,
              })
            }
            onOpenFolderPicker={() => folderPickerOpen.set(true)}
          />
        </View>

        <If when={recentMounted()}>
          <View
            style={{
              flex: 1,
              display: activeTab() === "recent" ? "flex" : "none",
            }}
          >
            <MobileRecentPage
              onPlayRecent={handlePlayRecent}
              onBrowse={() => selectTab("browse")}
            />
          </View>
        </If>

        <If when={settingsMounted()}>
          <View
            style={{
              flex: 1,
              display: activeTab() === "settings" ? "flex" : "none",
            }}
          >
            <MobileSettingsPage
              onOpenFolderPicker={() => folderPickerOpen.set(true)}
            />
          </View>
        </If>
      </View>

      {/* Floating Native Liquid Glass NavigationDock (FlClash prism_ui style) */}
      <View
        style={{
          position: "absolute",
          left: 20,
          right: 20,
          bottom: Math.max(14, safeBottomInset() + 10),
          alignItems: "center",
          pointerEvents: "box-none",
          zIndex: 40,
        }}
      >
        <View
          role="tablist"
          accessibilityLabel="Navigation"
          style={[
            liquidGlassStyle({ variant: "dock", interactive: true, radius: GRadii.pill }),
            {
              width: "100%",
              maxWidth: 360,
              height: 62,
              padding: 5,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 4,
            },
          ]}
        >
          <Each of={MOBILE_TABS} key={(tabItem) => tabItem.id}>
            {(tab) => {
              const selected = () => activeTab() === tab().id;
              return (
                <View
                  role="tab"
                  accessibilityLabel={t(tab().labelKey)}
                  accessibilityState={{ selected: selected() }}
                  onPress={() => selectTab(tab().id)}
                  style={{
                    flex: 1,
                    height: 52,
                    borderRadius: GRadii.pill,
                    borderCurve: "continuous",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 3,
                    ...(selected()
                      ? {
                          glassEffect: "clear interactive" as const,
                          glassTintColor: tonal().glassLensTint,
                          backdropFilter: "blur(8px) saturate(220%) brightness(1.12)",
                          backgroundColor: tonal().glassLensTint,
                          boxShadow: `inset 0 1.2px 0.8px rgba(255,255,255,0.45), ${tonal().glassLensShadow}`,
                        }
                      : {
                          backgroundColor: "transparent",
                        }),
                    transitionProperty: "background-color, transform",
                    transitionTimingFunction: SPRING_MORPH,
                  }}
                  activeStyle={{ transform: "scale(0.93)" }}
                >
                  <SGlyph
                    name={tab().icon}
                    size={18}
                    color={selected() ? tonal().primary : tonal().onSurfaceVariant}
                  />
                  <Text
                    style={{
                      fontSize: 10.5,
                      fontWeight: selected() ? "700" : "500",
                      color: selected() ? tonal().primary : tonal().onSurfaceVariant,
                      userSelect: "none",
                      numberOfLines: 1,
                    }}
                  >
                    {t(tab().labelKey)}
                  </Text>
                </View>
              );
            }}
          </Each>
        </View>
      </View>

      <FolderPickerModal
        open={folderPickerOpen()}
        onClose={() => folderPickerOpen.set(false)}
        onSelect={handleSelectFolder}
        currentRootId={folderStore.selectedFolder()?.id}
      />
    </View>
  );
}
