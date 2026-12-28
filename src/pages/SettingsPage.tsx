/**
 * [INPUT]: depends on View, Text, Scroll, signal, computed, windowSize from nsh; depends on AlertDialog from nsh/base; depends on AppInfo from ../config/app; depends on probeMpvRuntime from ../services/nativeBridge; depends on authStore, folderStore, desktopUiStore from ../stores/; depends on palette, SRadii, SHair from ../theme/smartisan; depends on SGlyph, SControls, SubtitleStyleStudio from ../components/
 * [OUTPUT]: exports SettingsPage two-column desktop settings workspace with account, library root, keyboard shortcuts, mpv diagnostics, and embedded SubtitleStyleStudio
 * [POS]: settings tab in src/pages/, mounted inside DesktopShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View, computed, signal, windowSize } from "nsh";
import { AlertDialog } from "nsh/base";
import { AppInfo } from "../config/app";
import { probeMpvRuntime } from "../services/nativeBridge";
import { authStore } from "../stores/authStore";
import { desktopUiStore } from "../stores/desktopUiStore";
import { folderStore } from "../stores/folderStore";
import { SHair, SRadii, palette } from "../theme/smartisan";
import {
  SCardSection,
  SIconButton,
  SListRow,
  SSecondaryButton,
  toastStore,
} from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import { SubtitleStyleStudio } from "../components/SubtitleStyleStudio";

const SHORTCUTS: readonly { keys: string; action: string }[] = [
  { keys: "Space / K", action: "Play or pause" },
  { keys: "← / →", action: "Seek backward / forward 5s" },
  { keys: "J / L", action: "Seek backward / forward 10s" },
  { keys: "↑ / ↓", action: "Volume up / down 5%" },
  { keys: "M", action: "Toggle mute" },
  { keys: "F / Dbl-Click", action: "Toggle fullscreen" },
  { keys: "C", action: "Cycle subtitle tracks" },
  { keys: "[ / ]", action: "Decrease / increase playback speed" },
  { keys: "Ctrl + 1 / 2 / 3", action: "Switch Browse / Recent / Settings" },
  { keys: "Ctrl + F", action: "Focus search filter" },
  { keys: "Esc", action: "Close overlay, exit fullscreen or player" },
];

export interface SettingsPageProps {
  onOpenFolderPicker: () => void;
}

export function SettingsPage(props: SettingsPageProps) {
  const probeStatus = signal<string | null>(null);
  const probing = signal(false);

  async function runProbe() {
    probing.set(true);
    try {
      const result = await probeMpvRuntime();
      probeStatus.set(result);
    } finally {
      probing.set(false);
    }
  }

  void runProbe();

  const isWide = computed<boolean>(() => {
    const sidebarW = desktopUiStore.sidebarCollapsed() ? 68 : 228;
    return windowSize().width - sidebarW >= 880;
  });

  const userInitial = () => {
    const name =
      authStore.profile()?.displayName || authStore.profile()?.email || "U";
    return name.trim().charAt(0).toUpperCase() || "U";
  };

  async function confirmSignOut() {
    const res = await AlertDialog.show({
      title: "Sign out of OneDrive?",
      description:
        "Your cached OAuth tokens will be cleared from Windows Credential protection. Local playback preferences stay intact.",
      actions: [
        { id: "cancel", label: "Cancel", role: "cancel" },
        { id: "signout", label: "Sign out", role: "destructive" },
      ],
    });
    if (res.action === "signout") {
      await authStore.signOut();
      toastStore.show("Signed out");
    }
  }

  function LeftSettingsColumn() {
    return (
      <View style={{ gap: 20 }}>
        {/* Account Section */}
        <SCardSection title="Account">
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 16,
              borderBottomWidth: SHair.thin,
              borderBottomColor: palette().divider,
            }}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: palette().accentTintStrong,
                borderWidth: SHair.base,
                borderColor: palette().accent,
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "700",
                  color: palette().accentText,
                  userSelect: "none",
                }}
              >
                {userInitial()}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "600",
                  color: palette().title,
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {authStore.profile()?.displayName ?? "Microsoft Account"}
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  color: palette().subtitle,
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {authStore.profile()?.email ?? "Signed in to OneDrive"}
              </Text>
            </View>
          </View>
          <SListRow
            icon="signOut"
            title="Sign out"
            subtitle="Disconnect this Microsoft account"
            danger
            onPress={() => void confirmSignOut()}
          />
        </SCardSection>

        {/* Video Library Root Section */}
        <SCardSection title="Video library">
          <SListRow
            icon="folder"
            title={folderStore.selectedFolder()?.name ?? "No folder selected"}
            subtitle={
              folderStore.selectedFolder()
                ? "Current OneDrive library root folder"
                : "Select a folder to start browsing"
            }
            divider
            trailing={
              <SSecondaryButton
                label="Change"
                compact
                onPress={props.onOpenFolderPicker}
              />
            }
          />
          <SListRow
            icon="cloud"
            title="Use whole OneDrive"
            subtitle="Browse from the top-level OneDrive root"
            onPress={() => {
              void folderStore.select({ id: "root", name: "OneDrive" });
              toastStore.show("Library root set to OneDrive");
            }}
          />
        </SCardSection>

        {/* Keyboard Shortcuts Cheat Sheet */}
        <SCardSection title="Keyboard shortcuts">
          <View style={{ paddingVertical: 6 }}>
            <Each of={SHORTCUTS} key={(s) => s.keys}>
              {(item, idx) => (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    paddingHorizontal: 16,
                    paddingVertical: 8,
                    borderBottomWidth:
                      idx() < SHORTCUTS.length - 1 ? SHair.thin : 0,
                    borderBottomColor: palette().divider,
                  }}
                >
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 12.5,
                      color: palette().body,
                      userSelect: "none",
                    }}
                  >
                    {item().action}
                  </Text>
                  <View
                    style={{
                      paddingHorizontal: 7,
                      paddingVertical: 3,
                      borderRadius: SRadii.xs,
                      backgroundColor: palette().page,
                      borderWidth: SHair.base,
                      borderColor: palette().border,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "600",
                        color: palette().titleOther,
                        fontVariant: ["tabular-nums"],
                        userSelect: "none",
                      }}
                    >
                      {item().keys}
                    </Text>
                  </View>
                </View>
              )}
            </Each>
          </View>
        </SCardSection>

        {/* About & Native libmpv Diagnostics */}
        <SCardSection
          title="About & Diagnostics"
          trailing={
            <SIconButton
              icon="refresh"
              label="Re-probe mpv runtime"
              size={24}
              iconSize={12}
              spin={probing()}
              onPress={() => void runProbe()}
            />
          }
        >
          <SListRow
            icon="info"
            title={AppInfo.name}
            subtitle={`Version ${AppInfo.version} · ${AppInfo.engine}`}
            divider
          />
          <View
            style={{
              paddingHorizontal: 16,
              paddingVertical: 12,
              gap: 6,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: "500",
                  color: palette().title,
                  userSelect: "none",
                }}
              >
                libmpv runtime probe
              </Text>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 8,
                  paddingVertical: 2,
                  borderRadius: SRadii.pill,
                  backgroundColor: probeStatus()
                    ? "rgba(46, 158, 91, 0.14)"
                    : "rgba(208, 138, 45, 0.14)",
                }}
              >
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: probeStatus()
                      ? palette().green
                      : palette().amber,
                  }}
                />
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: "600",
                    color: probeStatus() ? palette().green : palette().amber,
                    userSelect: "none",
                  }}
                >
                  {probing()
                    ? "Checking…"
                    : probeStatus()
                      ? "Available"
                      : "Unavailable"}
                </Text>
              </View>
            </View>
            <Text
              style={{
                fontSize: 11.5,
                lineHeight: 17,
                color: palette().subtitle,
                fontVariant: ["tabular-nums"],
              }}
            >
              {probeStatus() ??
                "Native libmpv bridge (odvp-native) is not active in this runtime."}
            </Text>
          </View>
        </SCardSection>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette().page, minWidth: 0 }}>
      {/* Top Header Bar */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 18,
          paddingVertical: 13,
          backgroundColor: palette().card,
          borderBottomWidth: SHair.base,
          borderBottomColor: palette().border,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <SGlyph name="settings" size={16} color={palette().accent} />
          <Text
            style={{
              fontSize: 15,
              fontWeight: "600",
              color: palette().title,
              userSelect: "none",
            }}
          >
            Settings
          </Text>
        </View>
      </View>

      {/* Two-Column Scrollable Workspace */}
      <Scroll style={{ flex: 1 }} contentStyle={{ padding: 22 }}>
        <View
          style={{
            maxWidth: 1160,
            width: "100%",
            alignSelf: "center",
            flexDirection: isWide() ? "row" : "column",
            alignItems: "flex-start",
            gap: 24,
          }}
        >
          {/* Left Column (360px on wide screens) */}
          <View
            style={{
              width: isWide() ? 360 : "100%",
            }}
          >
            <LeftSettingsColumn />
          </View>

          {/* Right Column: Live Subtitle Appearance Studio */}
          <View
            style={{
              flex: isWide() ? 1 : undefined,
              width: isWide() ? undefined : "100%",
              minWidth: 0,
              gap: 10,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                paddingHorizontal: 4,
              }}
            >
              <SGlyph name="sliders" size={14} color={palette().accent} />
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "600",
                  letterSpacing: 0.4,
                  textTransform: "uppercase",
                  color: palette().subtitle,
                  userSelect: "none",
                }}
              >
                Subtitle appearance studio
              </Text>
            </View>
            <SubtitleStyleStudio embedded />
          </View>
        </View>
      </Scroll>
    </View>
  );
}
