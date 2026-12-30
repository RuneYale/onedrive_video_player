/**
 * [INPUT]: depends on View, Text, Scroll, signal, computed, windowSize from nsh; depends on AlertDialog from nsh/base; depends on AppInfo from ../config/app; depends on LocaleCode, TranslationKey, t from ../i18n; depends on probeMpvRuntime from ../services/nativeBridge; depends on authStore, folderStore, desktopUiStore, localeStore from ../stores/; depends on palette, SRadii, SHair from ../theme/smartisan; depends on SGlyph, SControls, SubtitleStyleStudio from ../components/
 * [OUTPUT]: exports SettingsPage two-column desktop settings workspace with account, library root, language switcher, keyboard shortcuts, mpv diagnostics, and embedded SubtitleStyleStudio
 * [POS]: settings tab in src/pages/, mounted inside DesktopShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View, computed, signal, windowSize } from "nsh";
import { AlertDialog } from "nsh/base";
import { AppInfo } from "../config/app";
import { type LocaleCode, type TranslationKey, t } from "../i18n";
import { probeMpvRuntime } from "../services/nativeBridge";
import { authStore } from "../stores/authStore";
import { desktopUiStore } from "../stores/desktopUiStore";
import { folderStore } from "../stores/folderStore";
import { localeStore } from "../stores/localeStore";
import { SHair, SRadii, palette } from "../theme/smartisan";
import {
  SCardSection,
  SIconButton,
  SListRow,
  SSecondaryButton,
  SSegmentedControl,
  toastStore,
} from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import { SubtitleStyleStudio } from "../components/SubtitleStyleStudio";

const LOCALE_OPTIONS: readonly { value: LocaleCode; label: string }[] = [
  { value: "zh-CN", label: "中文" },
  { value: "en", label: "English" },
];

const SHORTCUTS: readonly { keys: string; actionKey: TranslationKey }[] = [
  { keys: "Space / K", actionKey: "settings.shortcutPlayPause" },
  { keys: "← / →", actionKey: "settings.shortcutSeek5" },
  { keys: "J / L", actionKey: "settings.shortcutSeek10" },
  { keys: "↑ / ↓", actionKey: "settings.shortcutVolume" },
  { keys: "M", actionKey: "settings.shortcutMute" },
  { keys: "F / Dbl-Click", actionKey: "settings.shortcutFullscreen" },
  { keys: "C", actionKey: "settings.shortcutCycleSub" },
  { keys: "[ / ]", actionKey: "settings.shortcutRate" },
  { keys: "Ctrl + 1 / 2 / 3", actionKey: "settings.shortcutTabs" },
  { keys: "Ctrl + F", actionKey: "settings.shortcutSearch" },
  { keys: "Esc", actionKey: "settings.shortcutEscape" },
];

export interface SettingsPageProps {
  onOpenFolderPicker: () => void;
}

let cachedProbeResult: string | null | undefined = undefined;

export function SettingsPage(props: SettingsPageProps) {
  const probeStatus = signal<string | null>(
    cachedProbeResult === undefined ? null : cachedProbeResult,
  );
  const probing = signal(false);

  async function runProbe(force = false) {
    if (!force && cachedProbeResult !== undefined) {
      probeStatus.set(cachedProbeResult);
      return;
    }
    probing.set(true);
    try {
      const result = await probeMpvRuntime();
      cachedProbeResult = result;
      probeStatus.set(result);
    } finally {
      probing.set(false);
    }
  }

  if (cachedProbeResult === undefined) {
    void runProbe(false);
  }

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
      title: t("settings.signOutConfirmTitle"),
      description: t("settings.signOutConfirmDesc"),
      actions: [
        { id: "cancel", label: t("common.cancel"), role: "cancel" },
        { id: "signout", label: t("settings.signOut"), role: "destructive" },
      ],
    });
    if (res.action === "signout") {
      await authStore.signOut();
      toastStore.show(t("settings.toastSignedOut"));
    }
  }

  function LeftSettingsColumn() {
    return (
      <View style={{ gap: 20 }}>
        {/* Account Section */}
        <SCardSection title={t("settings.accountSection")}>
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
                {authStore.profile()?.displayName ??
                  t("settings.microsoftAccount")}
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  color: palette().subtitle,
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {authStore.profile()?.email ?? t("settings.signedInToOneDrive")}
              </Text>
            </View>
          </View>
          <SListRow
            icon="signOut"
            title={t("settings.signOut")}
            subtitle={t("settings.signOutSubtitle")}
            danger
            onPress={() => void confirmSignOut()}
          />
        </SCardSection>

        {/* Video Library Root Section */}
        <SCardSection title={t("settings.librarySection")}>
          <SListRow
            icon="folder"
            title={(() => {
              const root = folderStore.selectedFolder();
              if (!root) return t("settings.noFolderSelected");
              return root.id === "root" ? t("common.oneDrive") : root.name;
            })()}
            subtitle={
              folderStore.selectedFolder()
                ? t("settings.currentLibraryRoot")
                : t("settings.selectFolderToStart")
            }
            divider={folderStore.selectedFolder()?.id !== "root"}
            trailing={
              <SSecondaryButton
                label={t("common.change")}
                compact
                onPress={props.onOpenFolderPicker}
              />
            }
          />
          <If when={folderStore.selectedFolder()?.id !== "root"}>
            <SListRow
              icon="cloud"
              title={t("browser.useWholeOneDrive")}
              subtitle={t("settings.useWholeOneDriveSubtitle")}
              onPress={() => {
                void folderStore.select({ id: "root", name: "OneDrive" });
                toastStore.show(t("settings.toastLibraryRootOneDrive"));
              }}
            />
          </If>
        </SCardSection>

        {/* Display Language Section */}
        <SCardSection title={t("settings.languageSection")}>
          <SListRow
            icon="translate"
            title={t("settings.languageTitle")}
            subtitle={t("settings.languageSubtitle")}
            trailing={
              <SSegmentedControl
                compact
                options={LOCALE_OPTIONS}
                value={localeStore.locale()}
                onChange={(code) => void localeStore.setLocale(code)}
              />
            }
          />
        </SCardSection>

        {/* Keyboard Shortcuts Cheat Sheet */}
        <SCardSection title={t("settings.shortcutsSection")}>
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
                    {t(item().actionKey)}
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
          title={t("settings.aboutSection")}
          trailing={
            <SIconButton
              icon="refresh"
              label={t("settings.reprobeMpv")}
              size={24}
              iconSize={12}
              spin={probing()}
              onPress={() => void runProbe(true)}
            />
          }
        >
          <SListRow
            icon="info"
            title={t("app.name")}
            subtitle={t("settings.versionEngine", {
              version: AppInfo.version,
              engine: AppInfo.engine,
            })}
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
                {t("settings.mpvProbeTitle")}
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
                    ? t("settings.statusChecking")
                    : probeStatus()
                      ? t("settings.statusAvailable")
                      : t("settings.statusUnavailable")}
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
              {probeStatus() ?? t("settings.mpvUnavailableFallback")}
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
            {t("settings.title")}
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
                {t("settings.subtitleStudioHeader")}
              </Text>
            </View>
            <SubtitleStyleStudio embedded />
          </View>
        </View>
      </Scroll>
    </View>
  );
}
