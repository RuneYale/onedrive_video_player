/**
 * [INPUT]: depends on View, Text, signal, effect, cleanup, keymap from nsh; depends on currentWindow from nsh/desktop; depends on t, TranslationKey from ../i18n; depends on DriveItem from ../models/drive; depends on RecentPlayItem from ../models/playback; depends on nshStorageAdapter from ../services/storageAdapter; depends on authStore, desktopUiStore, driveStore, folderStore from ../stores/; depends on SGlyphName from ../theme/glyphs; depends on palette, SRadii, SHair from ../theme/smartisan; depends on DesktopTitleBar, FolderPickerModal, SGlyph, SIconButton, toastStore from ../components/; depends on BrowserPage, RecentPage, SettingsPage
 * [OUTPUT]: exports DesktopShell authenticated desktop layout and PlayerLaunchRequest interface
 * [POS]: main signed-in application shell in src/pages/, hosting collapsible sidebar, tab routing, folder picker modal, and window placement persistence
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, cleanup, effect, keymap, signal } from "nsh";
import { currentWindow, focusedWindow } from "nsh/desktop";
import type { WindowPlacement, WindowRef } from "nsh/desktop";
import { type TranslationKey, t } from "../i18n";
import type { DriveItem } from "../models/drive";
import type { RecentPlayItem } from "../models/playback";
import { nshStorageAdapter } from "../services/storageAdapter";
import { authStore } from "../stores/authStore";
import { desktopUiStore } from "../stores/desktopUiStore";
import { driveStore } from "../stores/driveStore";
import { folderStore } from "../stores/folderStore";
import type { SGlyphName } from "../theme/glyphs";
import { SHair, SRadii, palette } from "../theme/smartisan";
import { DesktopTitleBar } from "../components/DesktopTitleBar";
import { FolderPickerModal } from "../components/FolderPickerModal";
import { SIconButton, toastStore } from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import { BrowserPage } from "./BrowserPage";
import { RecentPage } from "./RecentPage";
import { SettingsPage } from "./SettingsPage";

const WINDOW_PLACEMENT_KEY = "odvp_window_placement_v1";

export type DesktopTab = "browse" | "recent" | "settings";

export interface PlayerLaunchRequest {
  video: DriveItem;
  playlist: DriveItem[];
  allFolderItems: DriveItem[];
  startFromBeginning?: boolean;
}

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

  // Restore saved window placement once on mount
  if (win) {
    const activeWin = win;
    void nshStorageAdapter
      .getItem(WINDOW_PLACEMENT_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as WindowPlacement;
        if (parsed && parsed.bounds && parsed.bounds.size) {
          activeWin.setPlacement(parsed);
        }
      })
      .catch(() => {});

    let saveTimer: number | undefined;
    const persistPlacement = () => {
      const state = activeWin.state();
      if (!state?.placement) return;
      void nshStorageAdapter
        .setItem(WINDOW_PLACEMENT_KEY, JSON.stringify(state.placement))
        .catch(() => {});
    };

    const schedulePersist = () => {
      if (saveTimer !== undefined) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        saveTimer = undefined;
        persistPlacement();
      }, 350);
    };

    const offBounds = activeWin.on("boundsChange", schedulePersist);
    const offMode = activeWin.on("modeChange", persistPlacement);
    const offClose = activeWin.on("closePress", persistPlacement);

    cleanup(() => {
      if (saveTimer !== undefined) clearTimeout(saveTimer);
      offBounds();
      offMode();
      offClose();
    });
  }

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
  const sidebarWidth = () => (collapsed() ? 68 : 228);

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
        backgroundColor: palette().page,
      }}
    >
      <DesktopTitleBar title={titleText()} />

      <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
        {/* Left Collapsible Smartisan Sidebar */}
        <View
          style={{
            width: sidebarWidth(),
            backgroundColor: palette().sidebar,
            borderRightWidth: SHair.base,
            borderRightColor: palette().border,
            paddingHorizontal: collapsed() ? 10 : 12,
            paddingVertical: 12,
            justifyContent: "space-between",
          }}
        >
          {/* Top Brand + Navigation */}
          <View style={{ gap: 14 }}>
            {/* Sidebar Header & Collapse Toggle */}
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: collapsed() ? "center" : "space-between",
                paddingHorizontal: collapsed() ? 0 : 4,
              }}
            >
              <If when={!collapsed()}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: SRadii.sm,
                      backgroundColor: palette().accent,
                      backgroundImage: palette().primaryGradient,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <SGlyph name="film" size={13} color="#FFFFFF" />
                  </View>
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: "600",
                      color: palette().title,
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
                        justifyContent: collapsed() ? "center" : "space-between",
                        height: 36,
                        paddingHorizontal: collapsed() ? 0 : 10,
                        borderRadius: SRadii.md,
                        backgroundColor: selected()
                          ? palette().accentTint
                          : "transparent",
                        borderWidth: selected() ? SHair.thin : 0,
                        borderColor: selected()
                          ? palette().accentTintStrong
                          : "transparent",
                        cursor: "pointer",
                      }}
                      hoverStyle={{
                        backgroundColor: selected()
                          ? palette().accentTintStrong
                          : palette().cardPressed,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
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
                            size={16}
                            color={selected() ? palette().accent : palette().icon}
                          />
                        </View>
                        <If when={!collapsed()}>
                          <Text
                            style={{
                              fontSize: 13.5,
                              fontWeight: selected() ? "600" : "500",
                              color: selected()
                                ? palette().accentText
                                : palette().title,
                              userSelect: "none",
                            }}
                          >
                            {t(tab().labelKey)}
                          </Text>
                        </If>
                      </View>

                      <If when={!collapsed()}>
                        <Text
                          style={{
                            fontSize: 10.5,
                            color: palette().subtitleOther,
                            fontVariant: ["tabular-nums"],
                            userSelect: "none",
                          }}
                        >
                          {tab().shortcut}
                        </Text>
                      </If>
                    </View>
                  );
                }}
              </Each>
            </View>

            {/* Library Root Indicator */}
            <View style={{ gap: 6, marginTop: 4 }}>
              <If when={!collapsed()}>
                <Text
                  style={{
                    fontSize: 10.5,
                    fontWeight: "600",
                    letterSpacing: 0.5,
                    textTransform: "uppercase",
                    color: palette().subtitleOther,
                    paddingHorizontal: 6,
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
                  gap: 8,
                  paddingHorizontal: collapsed() ? 0 : 10,
                  paddingVertical: 8,
                  borderRadius: SRadii.md,
                  backgroundColor: palette().card,
                  borderWidth: SHair.base,
                  borderColor: palette().border,
                  cursor: "pointer",
                }}
                hoverStyle={{ borderColor: palette().accent }}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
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
                    <SGlyph name="cloud" size={14} color={palette().accent} />
                  </View>
                  <If when={!collapsed()}>
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 12.5,
                        fontWeight: "500",
                        color: palette().title,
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
              gap: 10,
              paddingHorizontal: collapsed() ? 0 : 8,
              paddingVertical: 8,
              borderRadius: SRadii.md,
              borderTopWidth: SHair.thin,
              borderTopColor: palette().divider,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: palette().cardPressed }}
          >
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: palette().accentTintStrong,
                borderWidth: SHair.thin,
                borderColor: palette().accent,
              }}
            >
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: "700",
                  color: palette().accentText,
                  userSelect: "none",
                }}
              >
                {userInitial()}
              </Text>
            </View>
            <If when={!collapsed()}>
              <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                <Text
                  style={{
                    fontSize: 12.5,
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
                    fontSize: 11,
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

        {/* Active Tab Viewport (lazy-mounted, kept alive for 0ms tab switching) */}
        <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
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
