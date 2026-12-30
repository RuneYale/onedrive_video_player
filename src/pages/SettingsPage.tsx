/**
 * [INPUT]: depends on View, Text, Scroll, signal, computed from nsh; depends on AlertDialog from nsh/base; depends on AppInfo from ../config/app; depends on LocaleCode, TranslationKey, t from ../i18n; depends on probeMpvRuntime from ../services/nativeBridge; depends on authStore, folderStore, localeStore from ../stores/; depends on palette, SHair, SRadii, SSpace, SType from ../theme/smartisan; depends on SPageHeader, SPageTitle, contentWidth, SGlyph, SControls, SubtitleStyleStudio from ../components/
 * [OUTPUT]: exports SettingsPage segmented Smartisan desktop settings workspace (General / Subtitles / About)
 * [POS]: settings tab in src/pages/, mounted inside DesktopShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View, computed, signal } from "nsh";
import { AlertDialog } from "nsh/base";
import { AppInfo } from "../config/app";
import { type LocaleCode, type TranslationKey, t } from "../i18n";
import { probeMpvRuntime } from "../services/nativeBridge";
import { authStore } from "../stores/authStore";
import { folderStore } from "../stores/folderStore";
import { localeStore } from "../stores/localeStore";
import { SHair, SRadii, SSpace, SType, palette } from "../theme/smartisan";
import {
  SCardSection,
  SIconButton,
  SListRow,
  SSecondaryButton,
  SSegmentedControl,
  toastStore,
} from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import { SPageHeader, SPageTitle, contentWidth } from "../components/SLayout";
import { SubtitleStyleStudio } from "../components/SubtitleStyleStudio";

type SettingsSectionTab = "general" | "subtitles" | "about";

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

let cachedProbeResult: string | null | undefined;

export function SettingsPage(props: SettingsPageProps) {
  const section = signal<SettingsSectionTab>("general");
  const probeStatus = signal<string | null>(
    cachedProbeResult === undefined ? null : cachedProbeResult,
  );
  const probing = signal(false);

  async function runProbe(force: boolean) {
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

  const isWide = computed<boolean>(() => contentWidth() >= 780);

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

  const sectionOptions = () =>
    [
      { value: "general" as const, label: t("settings.tabGeneral") },
      { value: "subtitles" as const, label: t("settings.tabSubtitles") },
      { value: "about" as const, label: t("settings.tabAbout") },
    ] as const;

  function renderGeneralTab() {
    const isAtRoot = folderStore.selectedFolder()?.id === "root";
    const rootFolder = folderStore.selectedFolder();
    const rootName = !rootFolder
      ? t("settings.noFolderSelected")
      : rootFolder.id === "root"
        ? t("common.oneDrive")
        : rootFolder.name;

    return (
      <Scroll style={{ flex: 1 }} contentStyle={{ padding: SSpace.lg }}>
        <View
          style={{
            maxWidth: 660,
            width: "100%",
            alignSelf: "center",
            gap: SSpace.lg,
          }}
        >
          {/* Account Card: compact horizontal identity with calm secondary sign-out */}
          <SCardSection title={t("settings.accountSection")}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: SSpace.sm,
                paddingHorizontal: SSpace.md,
                paddingVertical: SSpace.sm,
                minHeight: 60,
              }}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: palette().accentTintStrong,
                  borderWidth: SHair.thin,
                  borderColor: palette().accent,
                  flexShrink: 0,
                }}
              >
                <Text
                  style={{
                    fontSize: SType.title,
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
                    fontSize: SType.label,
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
                    fontSize: SType.caption,
                    color: palette().subtitle,
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {authStore.profile()?.email ?? t("settings.signedInToOneDrive")}
                </Text>
              </View>
              <SSecondaryButton
                label={t("settings.signOut")}
                icon="signOut"
                danger
                compact
                onPress={() => void confirmSignOut()}
              />
            </View>
          </SCardSection>

          {/* Consolidated Library & Language Card */}
          <SCardSection title={t("settings.generalSection")}>
            <SListRow
              icon="folder"
              title={rootName}
              subtitle={
                rootFolder
                  ? t("settings.currentLibraryRoot")
                  : t("settings.selectFolderToStart")
              }
              divider
              trailing={
                <SSecondaryButton
                  label={t("common.change")}
                  compact
                  onPress={props.onOpenFolderPicker}
                />
              }
            />
            <If when={!isAtRoot}>
              <SListRow
                icon="cloud"
                title={t("browser.useWholeOneDrive")}
                subtitle={t("settings.useWholeOneDriveSubtitle")}
                divider
                onPress={() => {
                  void folderStore.select({ id: "root", name: "OneDrive" });
                  toastStore.show(t("settings.toastLibraryRootOneDrive"));
                }}
              />
            </If>
            <SListRow
              icon="translate"
              title={t("settings.languageTitle")}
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

          {/* Two-Column Compact Keyboard Shortcuts Card */}
          <SCardSection title={t("settings.shortcutsSection")}>
            <View
              style={{
                display: "grid",
                gridTemplateColumns: isWide() ? "repeat(2, minmax(0, 1fr))" : "1fr",
                paddingVertical: SSpace.xs,
              }}
            >
              <Each of={SHORTCUTS} key={(s) => s.keys}>
                {(item) => (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: SSpace.sm,
                      paddingHorizontal: SSpace.md,
                      paddingVertical: 8,
                      borderBottomWidth: SHair.thin,
                      borderBottomColor: palette().divider,
                    }}
                  >
                    <Text
                      style={{
                        flex: 1,
                        fontSize: SType.body,
                        color: palette().body,
                        userSelect: "none",
                        numberOfLines: 1,
                        textOverflow: "ellipsis",
                      }}
                    >
                      {t(item().actionKey)}
                    </Text>
                    <View
                      style={{
                        paddingHorizontal: 7,
                        paddingVertical: 2,
                        borderRadius: SRadii.xs,
                        backgroundColor: palette().page,
                        borderWidth: SHair.thin,
                        borderColor: palette().border,
                        flexShrink: 0,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: SType.micro,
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
        </View>
      </Scroll>
    );
  }

  function renderSubtitlesTab() {
    return (
      <View
        style={{
          flex: 1,
          minHeight: 0,
          padding: SSpace.lg,
          alignItems: "center",
        }}
      >
        <View
          style={{
            flex: 1,
            width: "100%",
            maxWidth: 920,
            minHeight: 0,
          }}
        >
          <SubtitleStyleStudio sideBySide={isWide()} embedded />
        </View>
      </View>
    );
  }

  function renderAboutTab() {
    return (
      <Scroll style={{ flex: 1 }} contentStyle={{ padding: SSpace.lg }}>
        <View
          style={{
            maxWidth: 660,
            width: "100%",
            alignSelf: "center",
            gap: SSpace.lg,
          }}
        >
          <SCardSection title={t("settings.aboutSection")}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: SSpace.sm,
                paddingHorizontal: SSpace.md,
                paddingVertical: SSpace.md,
              }}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: SRadii.lg,
                  backgroundColor: palette().accent,
                  backgroundImage: palette().primaryGradient,
                  borderWidth: SHair.thin,
                  borderColor: palette().accentBorder,
                  boxShadow: palette().buttonShadow,
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <SGlyph name="film" size={20} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text
                  style={{
                    fontSize: SType.label,
                    fontWeight: "600",
                    color: palette().title,
                    userSelect: "none",
                  }}
                >
                  {t("app.name")}
                </Text>
                <Text
                  style={{
                    fontSize: SType.caption,
                    color: palette().subtitle,
                    fontVariant: ["tabular-nums"],
                    userSelect: "none",
                  }}
                >
                  {t("settings.versionEngine", {
                    version: AppInfo.version,
                    engine: AppInfo.engine,
                  })}
                </Text>
              </View>
            </View>
          </SCardSection>

          <SCardSection
            title={t("settings.mpvProbeTitle")}
            trailing={
              <SIconButton
                icon="refresh"
                label={t("settings.reprobeMpv")}
                size={26}
                iconSize={13}
                spin={probing()}
                onPress={() => void runProbe(true)}
              />
            }
          >
            <View
              style={{
                paddingHorizontal: SSpace.md,
                paddingVertical: SSpace.sm,
                gap: SSpace.xs,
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
                    fontSize: SType.body,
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
                      ? palette().greenTint
                      : palette().amberTint,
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
                      fontSize: SType.micro,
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
                  fontSize: SType.caption,
                  lineHeight: 18,
                  color: palette().subtitle,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {probeStatus() ?? t("settings.mpvUnavailableFallback")}
              </Text>
            </View>
          </SCardSection>
        </View>
      </Scroll>
    );
  }

  function renderActiveSection() {
    const current = section();
    if (current === "subtitles") return renderSubtitlesTab();
    if (current === "about") return renderAboutTab();
    return renderGeneralTab();
  }

  return (
    <View style={{ flex: 1, backgroundColor: palette().page, minWidth: 0 }}>
      <SPageHeader>
        <SPageTitle title={t("settings.title")} />
        <View style={{ flex: 1 }} />
        <SSegmentedControl
          options={sectionOptions()}
          value={section()}
          onChange={(next) => section.set(next)}
        />
      </SPageHeader>

      {renderActiveSection()}
    </View>
  );
}
