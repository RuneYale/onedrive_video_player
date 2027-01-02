/**
 * [INPUT]: depends on View, Text, signal, effect, cleanup, keymap from nsh; depends on currentWindow, focusedWindow from nsh/desktop; depends on t, TranslationKey from ../i18n; depends on DriveItem from ../models/drive; depends on RecentPlayItem from ../models/playback; depends on bindWindowPlacement from ../utils/windowPlacement; depends on authStore, desktopUiStore, driveStore, folderStore from ../stores/; depends on SGlyphName from ../theme/glyphs; depends on palette, SRadii, SSize, SSpace, SType, SHair from ../theme/smartisan; depends on DesktopTitleBar, FolderPickerModal, SGlyph, SIconButton, toastStore from ../components/; depends on BrowserPage, RecentPage, SettingsPage
 * [OUTPUT]: exports DesktopShell authenticated desktop layout and PlayerLaunchRequest interface
 * [POS]: main signed-in application shell in src/pages/, hosting collapsible sidebar, tab routing, folder picker modal, and window placement persistence
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, cleanup, effect, keymap, signal } from "nsh";
import { Avatar } from "ely/shadcn";
import { currentWindow, focusedWindow } from "nsh/desktop";
import type { WindowRef } from "nsh/desktop";
import { type TranslationKey, t } from "../i18n";
import type { DriveItem } from "../models/drive";
import type { PlayerLaunchRequest, RecentPlayItem } from "../models/playback";
import { bindWindowPlacement } from "../utils/windowPlacement";
import { authStore } from "../stores/authStore";
import { desktopUiStore } from "../stores/desktopUiStore";
import { driveStore } from "../stores/driveStore";
import { folderStore } from "../stores/folderStore";
import type { SGlyphName } from "../theme/glyphs";
import { SHair, SRadii, SSize, SSpace, SType, palette } from "../theme/smartisan";
import { GRadii, SPRING_SNAPPY, tonal } from "../theme/liquidGlass";
import { DesktopTitleBar } from "../components/DesktopTitleBar";
import { FolderPickerModal } from "../components/FolderPickerModal";
import { SIconButton, toastStore } from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import { BrowserPage } from "./BrowserPage";
import { RecentPage } from "./RecentPage";
import { SettingsPage } from "./SettingsPage";

const WINDOW_PLACEMENT_KEY = "odvp_window_placement_v1";

export type DesktopTab = "browse" | "recent" | "settings";

export type { PlayerLaunchRequest };

export interface DesktopShellProps {
  onOpenPlayer: (req: PlayerLaunchRequest) => void;
}

interface NavTabDef {
  id: DesktopTab;
  labelKey: TranslationKey;
  icon: SGlyphName;
  shortcut: string;
}

const NAV_TABS: readonly NavTabDef[] = [
  { id: "browse", labelKey: "nav.browse", icon: "folder", shortcut: "Ctrl+1" },
  { id: "recent", labelKey: "nav.recent", icon: "history", shortcut: "Ctrl+2" },
  { id: "settings", labelKey: "nav.settings", icon: "settings", shortcut: "Ctrl+3" },
];

export function DesktopShell(props: DesktopShellProps) {
  const activeTab = signal<DesktopTab>("browse");
  const recentMounted = signal(false);
  const settingsMounted = signal(false);
  const folderPickerOpen = signal(false);

  function selectTab(tab: DesktopTab) {
    if (tab === "recent" && !recentMounted()) recentMounted.set(true);
    if (tab === "settings" && !settingsMounted()) settingsMounted.set(true);
    activeTab.set(tab);
  }

  // Capture desktop window reference for placement persistence
  let win: WindowRef | null = null;
  try {
    win = currentWindow();
  } catch {
    win = null;
  }

  // Restore and persist desktop window placement via native KvStore
  bindWindowPlacement(win, WINDOW_PLACEMENT_KEY);

  // Open root folder in driveStore whenever selectedFolder changes.
  // Defer past the reactive flush so driveStore's synchronous signal writes
  // never run re-entrantly inside an effect.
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

  // Tab switching shortcuts: Ctrl+1 / Ctrl+2 / Ctrl+3 (main window only)
  const isMainFocused = () => !(focusedWindow()?.id ?? "").startsWith("player");
  keymap.bind(
    "mod+1",
    () => {
      if (isMainFocused()) selectTab("browse");
    },
    { when: "always" },
  );
  keymap.bind(
    "mod+2",
    () => {
      if (isMainFocused()) selectTab("recent");
    },
    { when: "always" },
  );
  keymap.bind(
    "mod+3",
    () => {
      if (isMainFocused()) selectTab("settings");
    },
    { when: "always" },
  );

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

  const collapsed = () => desktopUiStore.sidebarCollapsed();
  const sidebarWidth = () =>
    collapsed() ? SSize.sidebarCollapsed : SSize.sidebarExpanded;

  const userInitial = () => {
    const u = authStore.profile();
    const raw = u?.displayName || u?.email || "U";
    return raw.trim().charAt(0).toUpperCase() || "U";
  };

  const titleText = () => {
    const appName = t("app.name");
    const tab = activeTab();
    const root = folderStore.selectedFolder();
    if (tab === "browse" && root) {
      const rootName = root.id === "root" ? t("common.oneDrive") : root.name;
      return `${appName} — ${rootName}`;
    }
    if (tab === "recent") return `${appName} — ${t("nav.recentlyPlayed")}`;
    if (tab === "settings") return `${appName} — ${t("nav.settings")}`;
    return appName;
  };

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: tonal().page,
        position: "relative",
      }}
    >
      {/* Floating minimal drag bar & window controls (Scheme A: no duplicate title/logo, seamless sidebar top) */}
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          zIndex: 40,
          pointerEvents: "box-none",
        }}
      >
        <DesktopTitleBar minimal />
      </View>

      <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
        {/* Left Collapsible FlClash (prism_ui) Borderless Sidebar (runs full height to top edge) */}
        <View
          style={{
            width: sidebarWidth(),
            backgroundColor: tonal().under,
            paddingHorizontal: collapsed() ? SSpace.xs : SSpace.sm,
            paddingTop: 14,
            paddingBottom: SSpace.sm,
            justifyContent: "space-between",
            transitionProperty: "width",
            transitionTimingFunction: SPRING_SNAPPY,
          }}
        >
          {/* Top Brand + Navigation */}
          <View style={{ gap: SSpace.md }}>
            {/* Sidebar Header & Collapse Toggle */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: collapsed() ? "center" : "space-between",
                paddingHorizontal: collapsed() ? 0 : SSpace.xs,
              }}
            >
              <If when={!collapsed()}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: GRadii.xs + 2,
                      borderCurve: "continuous",
                      backgroundColor: tonal().primary,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <SGlyph name="film" size={14} color={tonal().onPrimary} />
                  </View>
                  <Text
                    style={{
                      fontSize: SType.label,
                      fontWeight: "700",
                      letterSpacing: -0.2,
                      color: tonal().onSurface,
                      userSelect: "none",
                    }}
                  >
                    {t("app.shortName")}
                  </Text>
                </View>
              </If>
              <SIconButton
                icon={collapsed() ? "caretRight" : "caretLeft"}
                label={
                  collapsed() ? t("nav.expandSidebar") : t("nav.collapseSidebar")
                }
                size={28}
                iconSize={12}
                onPress={() => desktopUiStore.toggleSidebar()}
              />
            </View>

            {/* Primary Navigation Tabs */}
            <View style={{ gap: 4 }}>
              <Each of={NAV_TABS} key={(tabItem) => tabItem.id}>
                {(tab) => {
                  const selected = () => activeTab() === tab().id;
                  return (
                    <View
                      role="tab"
                      accessibilityLabel={t(tab().labelKey)}
                      accessibilityState={{ selected: selected() }}
                      onPress={() => selectTab(tab().id)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: collapsed() ? "center" : "flex-start",
                        height: 38,
                        paddingHorizontal: collapsed() ? 0 : 12,
                        borderRadius: GRadii.md,
                        borderCurve: "continuous",
                        position: "relative",
                        backgroundColor: selected()
                          ? tonal().primaryContainer
                          : "transparent",
                        cursor: "pointer",
                        transitionProperty: "background-color, transform",
                        transitionTimingFunction: SPRING_SNAPPY,
                      }}
                      hoverStyle={{
                        backgroundColor: selected()
                          ? tonal().primaryContainer
                          : tonal().card,
                      }}
                      activeStyle={{ transform: "scale(0.97)" }}
                    >
                      <If when={selected() && !collapsed()}>
                        <View
                          style={{
                            position: "absolute",
                            left: 0,
                            top: 11,
                            bottom: 11,
                            width: 3,
                            borderRadius: 2,
                            backgroundColor: tonal().primary,
                          }}
                        />
                      </If>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: SSpace.sm,
                        }}
                      >
                        <View
                          style={{
                            width: 18,
                            height: 18,
                            alignItems: "center",
                            justifyContent: "center",
                            flexShrink: 0,
                          }}
                        >
                          <SGlyph
                            name={tab().icon}
                            size={15}
                            color={
                              selected()
                                ? tonal().onPrimaryContainer
                                : tonal().onSurfaceVariant
                            }
                          />
                        </View>
                        <If when={!collapsed()}>
                          <Text
                            style={{
                              fontSize: 13.5,
                              fontWeight: selected() ? "600" : "500",
                              color: selected()
                                ? tonal().onPrimaryContainer
                                : tonal().onSurfaceVariant,
                              userSelect: "none",
                            }}
                          >
                            {t(tab().labelKey)}
                          </Text>
                        </If>
                      </View>
                    </View>
                  );
                }}
              </Each>
            </View>

            {/* Library Root Indicator (calm secondary action, never competes with nav) */}
            <View style={{ gap: SSpace.xs, paddingTop: SSpace.xs }}>
              <If when={!collapsed()}>
                <Text
                  style={{
                    fontSize: SType.micro,
                    fontWeight: "600",
                    letterSpacing: 0.6,
                    textTransform: "uppercase",
                    color: palette().subtitleOther,
                    paddingHorizontal: SSpace.sm,
                    userSelect: "none",
                  }}
                >
                  {t("nav.libraryRoot")}
                </Text>
              </If>
              <View
                role="button"
                accessibilityLabel={t("nav.changeLibraryFolder")}
                onPress={() => folderPickerOpen.set(true)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: collapsed() ? "center" : "space-between",
                  gap: SSpace.xs,
                  height: SSize.navItem,
                  paddingHorizontal: collapsed() ? 0 : SSpace.sm,
                  borderRadius: SRadii.md,
                  backgroundColor: "transparent",
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: palette().cardPressed }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: SSpace.sm,
                    flex: collapsed() ? undefined : 1,
                    minWidth: 0,
                  }}
                >
                  <View
                    style={{
                      width: 18,
                      height: 18,
                      alignItems: "center",
                      justifyContent: "center",
                      flexShrink: 0,
                    }}
                  >
                    <SGlyph name="cloud" size={14} color={palette().icon} />
                  </View>
                  <If when={!collapsed()}>
                    <Text
                      style={{
                        flex: 1,
                        fontSize: SType.caption,
                        fontWeight: "500",
                        color: palette().titleOther,
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                        userSelect: "none",
                      }}
                    >
                      {(() => {
                        const root = folderStore.selectedFolder();
                        if (!root) return t("nav.chooseFolderEllipsis");
                        return root.id === "root"
                          ? t("common.oneDrive")
                          : root.name;
                      })()}
                    </Text>
                  </If>
                </View>
                <If when={!collapsed()}>
                  <SGlyph name="caretDown" size={10} color={palette().chevron} />
                </If>
              </View>
            </View>
          </View>

          {/* Bottom User Account Strip */}
          <View
            role="button"
            accessibilityLabel={t("nav.accountSettings")}
            onPress={() => selectTab("settings")}
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: collapsed() ? "center" : "flex-start",
              gap: SSpace.sm,
              paddingHorizontal: collapsed() ? 0 : SSpace.xs,
              paddingVertical: SSpace.xs,
              borderRadius: SRadii.md,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: palette().cardPressed }}
          >
            <Avatar
              name={
                authStore.profile()?.displayName ??
                authStore.profile()?.email ??
                userInitial()
              }
              size="small"
            />
            <If when={!collapsed()}>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text
                  style={{
                    fontSize: SType.caption,
                    fontWeight: "600",
                    color: palette().title,
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                    userSelect: "none",
                  }}
                >
                  {authStore.profile()?.displayName ?? t("common.oneDrive")}
                </Text>
                <Text
                  style={{
                    fontSize: SType.micro,
                    color: palette().subtitle,
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                    userSelect: "none",
                  }}
                >
                  {authStore.profile()?.email ?? t("nav.signedIn")}
                </Text>
              </View>
            </If>
          </View>
        </View>

        {/* Active Tab Viewport (lazy-mounted, kept alive for 0ms tab switching; top inset clears floating window controls) */}
        <View style={{ flex: 1, minWidth: 0, minHeight: 0, paddingTop: 34 }}>
          <View
            style={{
              flex: 1,
              minWidth: 0,
              minHeight: 0,
              display: activeTab() === "browse" ? "flex" : "none",
            }}
          >
            <BrowserPage
              active={activeTab() === "browse"}
              modalOpen={folderPickerOpen()}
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
                minWidth: 0,
                minHeight: 0,
                display: activeTab() === "recent" ? "flex" : "none",
              }}
            >
              <RecentPage
                active={activeTab() === "recent"}
                modalOpen={folderPickerOpen()}
                onPlayRecent={handlePlayRecent}
                onBrowse={() => selectTab("browse")}
              />
            </View>
          </If>
          <If when={settingsMounted()}>
            <View
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 0,
                display: activeTab() === "settings" ? "flex" : "none",
              }}
            >
              <SettingsPage
                onOpenFolderPicker={() => folderPickerOpen.set(true)}
              />
            </View>
          </If>
        </View>
      </View>

      {/* OneDrive Root Folder Picker Modal */}
      <FolderPickerModal
        open={folderPickerOpen()}
        currentRootId={folderStore.selectedFolder()?.id}
        onClose={() => folderPickerOpen.set(false)}
        onSelect={handleSelectFolder}
      />
    </View>
  );
}
