/**
 * [INPUT]: depends on View, Text, Scroll, signal, computed from nsh; depends on AlertDialog from nsh/base; depends on Avatar, Button, Kbd, Label, Select, Separator from nsh-ui; depends on AppInfo from ../config/app; depends on LocaleCode, TranslationKey, t from ../i18n; depends on parseMpvProbeReport, probeMpvRuntime from ../services/nativeBridge; depends on authStore, folderStore, localeStore from ../stores/; depends on shadcnThemeStore, uiColors from ../theme/shadcn; depends on SGlyphName from ../theme/glyphs; depends on palette, SHair, SRadii, SSpace, SType from ../theme/smartisan; depends on AppearancePreviewCard, MpvRuntimeCard, SPageHeader, SPageTitle, contentWidth, SGlyph, toastStore, SubtitleStyleStudio, ThemePresetSelector from ../components/
 * [OUTPUT]: exports SettingsPage left-sidebar + flat right-pane desktop settings workspace inspired by modern desktop settings panels
 * [POS]: settings tab in src/pages/, mounted inside DesktopShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View, computed, signal } from "nsh";
import { AlertDialog } from "nsh/base";
import { Avatar, Button, Kbd, Label, Select, Separator } from "nsh-ui";
import { AppInfo } from "../config/app";
import { type LocaleCode, type TranslationKey, t } from "../i18n";
import {
  parseMpvProbeReport,
  probeMpvRuntime,
} from "../services/nativeBridge";
import { authStore } from "../stores/authStore";
import { folderStore } from "../stores/folderStore";
import { localeStore } from "../stores/localeStore";
import { shadcnThemeStore, uiColors } from "../theme/shadcn";
import type { SGlyphName } from "../theme/glyphs";
import { SRadii, SSpace, SType } from "../theme/smartisan";
import { GRadii, SPRING_SNAPPY, tonal } from "../theme/liquidGlass";
import { toastStore } from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import { ThemePresetSelector } from "../components/MediaCards";
import {
  AppearancePreviewCard,
  MpvRuntimeCard,
} from "../components/SettingsWidgets";
import { SPageHeader, SPageTitle, contentWidth } from "../components/SLayout";
import { SubtitleStyleStudio } from "../components/SubtitleStyleStudio";

type SettingsSectionId =
  | "general"
  | "subtitles"
  | "shortcuts"
  | "account"
  | "about";

interface SettingsNavItem {
  readonly id: SettingsSectionId;
  readonly icon: SGlyphName;
  readonly labelKey: TranslationKey;
}

const SETTINGS_NAV_ITEMS: readonly SettingsNavItem[] = [
  { id: "general", icon: "sliders", labelKey: "settings.tabGeneral" },
  { id: "subtitles", icon: "subtitles", labelKey: "settings.tabSubtitles" },
  { id: "shortcuts", icon: "desktop", labelKey: "settings.shortcutsSection" },
  { id: "account", icon: "user", labelKey: "settings.accountSection" },
  { id: "about", icon: "info", labelKey: "settings.tabAbout" },
];

const SHORTCUTS: readonly { keys: string; actionKey: TranslationKey }[] = [
  { keys: "Space / K", actionKey: "settings.shortcutPlayPause" },
  { keys: "← / →", actionKey: "settings.shortcutSeek5" },
  { keys: "J / L", actionKey: "settings.shortcutSeek10" },
  { keys: "↑ / ↓", actionKey: "settings.shortcutVolume" },
  { keys: "M", actionKey: "settings.shortcutMute" },
  { keys: "F / Dbl-Click", actionKey: "settings.shortcutFullscreen" },
  { keys: "C", actionKey: "settings.shortcutCycleSub" },
  { keys: "H", actionKey: "settings.shortcutToggleControls" },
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
  const section = signal<SettingsSectionId>("general");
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

  const isWide = computed<boolean>(() => contentWidth() >= 860);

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

  function renderGeneralPane() {
    const isZh = () => localeStore.locale() === "zh-CN";
    const isAtRoot = folderStore.selectedFolder()?.id === "root";
    const rootFolder = folderStore.selectedFolder();
    const rootName = !rootFolder
      ? t("settings.noFolderSelected")
      : rootFolder.id === "root"
        ? t("common.oneDrive")
        : rootFolder.name;

    return (
      <Scroll
        style={{ flex: 1 }}
        contentStyle={{ paddingHorizontal: 36, paddingVertical: 28 }}
      >
        <View style={{ maxWidth: 680, width: "100%", gap: 26 }}>
          {/* Language */}
          <View style={{ gap: 10 }}>
            <Label>{t("settings.languageTitle")}</Label>
            <Select
              accessibilityLabel={t("settings.languageTitle")}
              items={[
                { value: "zh-CN", title: "简体中文" },
                { value: "en", title: "English" },
              ]}
              value={localeStore.locale()}
              onChange={(e) => {
                if (e.value === "zh-CN" || e.value === "en") {
                  void localeStore.setLocale(e.value as LocaleCode);
                }
              }}
              style={{ maxWidth: 340 }}
            />
          </View>

          <Separator />

          {/* Appearance (Visual Light / Dark / System Preview Cards) */}
          <View style={{ gap: 14 }}>
            <Text
              style={{
                fontSize: SType.label,
                fontWeight: "600",
                color: uiColors().foreground,
                userSelect: "none",
              }}
            >
              {isZh() ? "外观" : "Appearance"}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 16 }}>
              <AppearancePreviewCard
                mode="dark"
                label={isZh() ? "深色" : "Dark"}
                selected={shadcnThemeStore.appearance() === "dark"}
                onPress={() => void shadcnThemeStore.setAppearance("dark")}
              />
              <AppearancePreviewCard
                mode="light"
                label={isZh() ? "浅色" : "Light"}
                selected={shadcnThemeStore.appearance() === "light"}
                onPress={() => void shadcnThemeStore.setAppearance("light")}
              />
              <AppearancePreviewCard
                mode="system"
                label={isZh() ? "跟随系统" : "System"}
                selected={shadcnThemeStore.appearance() === "system"}
                onPress={() => void shadcnThemeStore.setAppearance("system")}
              />
            </View>
          </View>

          <Separator />

          {/* Accent Theme Palette */}
          <View style={{ gap: 12 }}>
            <Text
              style={{
                fontSize: SType.label,
                fontWeight: "600",
                color: uiColors().foreground,
                userSelect: "none",
              }}
            >
              {isZh() ? "主题色" : "Accent Theme"}
            </Text>
            <ThemePresetSelector />
          </View>

          <Separator />

          {/* Media Library Root */}
          <View style={{ gap: 12 }}>
            <Text
              style={{
                fontSize: SType.label,
                fontWeight: "600",
                color: uiColors().foreground,
                userSelect: "none",
              }}
            >
              {t("settings.librarySection")}
            </Text>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: SSpace.md,
              }}
            >
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text
                  style={{
                    fontSize: SType.label,
                    fontWeight: "500",
                    color: uiColors().foreground,
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                  }}
                >
                  {rootName}
                </Text>
                <Text
                  style={{
                    fontSize: SType.caption,
                    color: uiColors().mutedForeground,
                  }}
                >
                  {rootFolder
                    ? t("settings.currentLibraryRoot")
                    : t("settings.selectFolderToStart")}
                </Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <If when={!isAtRoot}>
                  <Button
                    variant="ghost"
                    size="sm"
                    onPress={() => {
                      void folderStore.select({ id: "root", name: "OneDrive" });
                      toastStore.show(t("settings.toastLibraryRootOneDrive"));
                    }}
                  >
                    {t("browser.useWholeOneDrive")}
                  </Button>
                </If>
                <Button
                  variant="outline"
                  size="sm"
                  onPress={props.onOpenFolderPicker}
                >
                  <SGlyph name="folder" size={13} color={uiColors().foreground} />
                  <Text>{t("common.change")}</Text>
                </Button>
              </View>
            </View>
          </View>
        </View>
      </Scroll>
    );
  }

  function renderSubtitlesPane() {
    return (
      <View
        style={{
          flex: 1,
          minHeight: 0,
          paddingHorizontal: 32,
          paddingVertical: 24,
        }}
      >
        <View style={{ flex: 1, width: "100%", maxWidth: 880, minHeight: 0 }}>
          <SubtitleStyleStudio sideBySide={isWide()} embedded />
        </View>
      </View>
    );
  }

  function renderShortcutsPane() {
    return (
      <Scroll
        style={{ flex: 1 }}
        contentStyle={{ paddingHorizontal: 36, paddingVertical: 28 }}
      >
        <View style={{ maxWidth: 680, width: "100%", gap: 16 }}>
          <Text
            style={{
              fontSize: SType.label,
              fontWeight: "600",
              color: uiColors().foreground,
              userSelect: "none",
            }}
          >
            {t("settings.shortcutsSection")}
          </Text>
          <View>
            <Each of={SHORTCUTS} key={(s) => s.keys}>
              {(item, idx) => (
                <View>
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: SSpace.md,
                      paddingVertical: 11,
                    }}
                  >
                    <Text
                      style={{
                        flex: 1,
                        fontSize: SType.body,
                        color: uiColors().foreground,
                        userSelect: "none",
                      }}
                    >
                      {t(item().actionKey)}
                    </Text>
                    <Kbd>{item().keys}</Kbd>
                  </View>
                  <If when={idx() < SHORTCUTS.length - 1}>
                    <Separator />
                  </If>
                </View>
              )}
            </Each>
          </View>
        </View>
      </Scroll>
    );
  }

  function renderAccountPane() {
    return (
      <Scroll
        style={{ flex: 1 }}
        contentStyle={{ paddingHorizontal: 36, paddingVertical: 28 }}
      >
        <View style={{ maxWidth: 640, width: "100%", gap: 24 }}>
          <Text
            style={{
              fontSize: SType.label,
              fontWeight: "600",
              color: uiColors().foreground,
              userSelect: "none",
            }}
          >
            {t("settings.accountSection")}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <Avatar
              name={
                authStore.profile()?.displayName ??
                authStore.profile()?.email ??
                userInitial()
              }
              size="lg"
            />
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text
                style={{
                  fontSize: SType.title,
                  fontWeight: "600",
                  color: uiColors().foreground,
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {authStore.profile()?.displayName ??
                  t("settings.microsoftAccount")}
              </Text>
              <Text
                style={{
                  fontSize: SType.body,
                  color: uiColors().mutedForeground,
                  numberOfLines: 1,
                  textOverflow: "ellipsis",
                }}
              >
                {authStore.profile()?.email ?? t("settings.signedInToOneDrive")}
              </Text>
            </View>
          </View>

          <Separator />

          <View style={{ alignItems: "flex-start" }}>
            <Button
              variant="destructive"
              size="md"
              onPress={() => void confirmSignOut()}
            >
              <SGlyph name="signOut" size={14} color={uiColors().destructiveForeground} />
              <Text>{t("settings.signOut")}</Text>
            </Button>
          </View>
        </View>
      </Scroll>
    );
  }

  function renderAboutPane() {
    return (
      <Scroll
        style={{ flex: 1 }}
        contentStyle={{ paddingHorizontal: 36, paddingVertical: 28 }}
      >
        <View style={{ maxWidth: 680, width: "100%", gap: 24 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: SRadii.lg,
                backgroundColor: uiColors().primary,
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <SGlyph
                name="film"
                size={22}
                color={uiColors().primaryForeground}
              />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text
                style={{
                  fontSize: SType.title,
                  fontWeight: "600",
                  color: uiColors().foreground,
                  userSelect: "none",
                }}
              >
                {t("app.name")}
              </Text>
              <Text
                style={{
                  fontSize: SType.body,
                  color: uiColors().mutedForeground,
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

          <Separator />

          <MpvRuntimeCard
            report={parseMpvProbeReport(probeStatus())}
            probing={probing()}
            onReprobe={() => void runProbe(true)}
          />
        </View>
      </Scroll>
    );
  }

  function renderActivePane() {
    const current = section();
    if (current === "subtitles") return renderSubtitlesPane();
    if (current === "shortcuts") return renderShortcutsPane();
    if (current === "account") return renderAccountPane();
    if (current === "about") return renderAboutPane();
    return renderGeneralPane();
  }

  return (
    <View style={{ flex: 1, backgroundColor: tonal().page, minWidth: 0 }}>
      {/* Clean Top Header */}
      <SPageHeader>
        <SPageTitle title={t("settings.title")} />
        <View style={{ flex: 1 }} />
      </SPageHeader>

      {/* Left Category Navigation + Flat Right Content Pane (Original layout, unified FlClash tonal styling) */}
      <View style={{ flex: 1, flexDirection: "row", minHeight: 0 }}>
        <Scroll
          style={{
            width: 212,
            flexShrink: 0,
            backgroundColor: tonal().under,
          }}
          contentStyle={{ padding: 12, gap: 4 }}
        >
          <Each of={SETTINGS_NAV_ITEMS} key={(item) => item.id}>
            {(item) => {
              const selected = () => section() === item().id;
              return (
                <View
                  role="tab"
                  accessibilityLabel={t(item().labelKey)}
                  accessibilityState={{ selected: selected() }}
                  onPress={() => section.set(item().id)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    height: 38,
                    paddingHorizontal: 12,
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
                  hoverStyle={
                    selected()
                      ? undefined
                      : { backgroundColor: tonal().card }
                  }
                  activeStyle={{ transform: "scale(0.97)" }}
                >
                  <If when={selected()}>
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
                  <SGlyph
                    name={item().icon}
                    size={16}
                    color={
                      selected()
                        ? tonal().onPrimaryContainer
                        : tonal().onSurfaceVariant
                    }
                  />
                  <Text
                    style={{
                      fontSize: SType.label,
                      fontWeight: selected() ? "600" : "500",
                      color: selected()
                        ? tonal().onPrimaryContainer
                        : tonal().onSurfaceVariant,
                      userSelect: "none",
                    }}
                  >
                    {t(item().labelKey)}
                  </Text>
                </View>
              );
            }}
          </Each>
        </Scroll>

        <View
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            backgroundColor: tonal().page,
          }}
        >
          {renderActivePane()}
        </View>
      </View>
    </View>
  );
}
