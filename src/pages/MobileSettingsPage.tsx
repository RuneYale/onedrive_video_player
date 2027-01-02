/**
 * [INPUT]: depends on View, Text, Scroll, signal from nsh; depends on AlertDialog from nsh/base; depends on Haptics from nsh/mobile; depends on Avatar, Badge, Button, DropdownMenu, DropdownMenuItem, Separator from nsh-ui; depends on AppInfo from ../config/app; depends on LocaleCode, t from ../i18n; depends on probeMpvRuntime from ../services/nativeBridge; depends on authStore, folderStore, localeStore from ../stores/; depends on uiColors from ../theme/shadcn; depends on ThemePresetSelector, SGlyph, SubtitleStyleStudio, toastStore from ../components/
 * [OUTPUT]: exports MobileSettingsPage nsh-ui phone settings with DropdownMenu section navigation (General / Subtitles / About)
 * [POS]: mobile settings tab in src/pages/, mounted inside MobileShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View, signal } from "nsh";
import { AlertDialog } from "nsh/base";
import { Haptics } from "nsh/mobile";
import {
  Avatar,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuItem,
  Separator,
} from "nsh-ui";
import { AppInfo } from "../config/app";
import { type LocaleCode, t } from "../i18n";
import { parseMpvProbeReport, probeMpvRuntime } from "../services/nativeBridge";
import { authStore } from "../stores/authStore";
import { folderStore } from "../stores/folderStore";
import { localeStore } from "../stores/localeStore";
import { GRadii, liquidGlassStyle, tonal } from "../theme/liquidGlass";
import { uiColors } from "../theme/shadcn";
import { ShapeBadge } from "../components/LiquidGlass";
import { ThemePresetSelector } from "../components/MediaCards";
import { toastStore } from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import { SubtitleStyleStudio } from "../components/SubtitleStyleStudio";

type MobileSettingsSection = "general" | "subtitles" | "about";

const MOBILE_SETTINGS_SECTIONS: readonly MobileSettingsSection[] = [
  "general",
  "subtitles",
  "about",
];

export interface MobileSettingsPageProps {
  onOpenFolderPicker: () => void;
}

export function MobileSettingsPage(props: MobileSettingsPageProps) {
  const section = signal<MobileSettingsSection>("general");
  const mpvStatus = signal<string>("libmpv");

  void probeMpvRuntime().then((raw) => {
    const parsed = parseMpvProbeReport(raw);
    if (!parsed) return;
    mpvStatus.set(
      parsed.available ? "libmpv Ready" : parsed.error ?? "Unavailable",
    );
  });

  const displayName = () =>
    authStore.profile()?.displayName || t("settings.microsoftAccount");

  const folderDisplayName = () => {
    const root = folderStore.selectedFolder();
    if (!root) return t("settings.noFolderSelected");
    return root.id === "root" ? t("common.oneDrive") : root.name;
  };

  const sectionItems = () => [
    t("settings.tabGeneral"),
    t("settings.tabSubtitles"),
    t("settings.tabAbout"),
  ];

  const sectionIndex = () => {
    const idx = MOBILE_SETTINGS_SECTIONS.indexOf(section());
    return idx >= 0 ? idx : 0;
  };

  const currentSectionLabel = () =>
    sectionItems()[sectionIndex()] ?? t("settings.tabGeneral");

  async function confirmSignOut() {
    Haptics.selection();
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

  function toggleLocale() {
    Haptics.selection();
    const next: LocaleCode = localeStore.locale() === "zh-CN" ? "en" : "zh-CN";
    void localeStore.setLocale(next);
  }

  function renderGeneralSection() {
    return (
      <Scroll style={{ flex: 1, width: "100%" }}>
        <View style={{ padding: 16, gap: 16, paddingBottom: 98 }}>
          {/* Account Card */}
          <View
            style={{
              borderRadius: GRadii.lg,
              borderCurve: "continuous",
              backgroundColor: tonal().card,
              padding: 16,
              flexDirection: "row",
              alignItems: "center",
              gap: 14,
            }}
          >
            <Avatar name={displayName()} size="lg" />
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text
                style={{
                  fontSize: 16,
                  fontWeight: "700",
                  color: tonal().onSurface,
                }}
              >
                {displayName()}
              </Text>
              <Text
                style={{
                  fontSize: 12.5,
                  color: tonal().muted,
                }}
              >
                {authStore.profile()?.email || t("settings.signedInToOneDrive")}
              </Text>
            </View>
          </View>

          {/* Theme Preset Switcher */}
          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: "600",
                color: tonal().muted,
                paddingHorizontal: 4,
              }}
            >
              {localeStore.locale() === "zh-CN" ? "界面风格" : "Theme Style"}
            </Text>
            <View
              style={{
                borderRadius: GRadii.lg,
                borderCurve: "continuous",
                backgroundColor: tonal().card,
                padding: 14,
              }}
            >
              <ThemePresetSelector onChanged={() => Haptics.selection()} />
            </View>
          </View>

          {/* Library & Language Group */}
          <View style={{ gap: 8 }}>
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: "600",
                color: tonal().muted,
                paddingHorizontal: 4,
              }}
            >
              {t("settings.generalSection")}
            </Text>

            <View
              style={{
                borderRadius: GRadii.lg,
                borderCurve: "continuous",
                backgroundColor: tonal().card,
                overflow: "hidden",
              }}
            >
              <View
                onPress={() => {
                  Haptics.selection();
                  props.onOpenFolderPicker();
                }}
                style={{
                  minHeight: 60,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <ShapeBadge icon="folder" tone="tint" size={38} iconSize={18} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: "600",
                      color: tonal().onSurface,
                    }}
                  >
                    {t("settings.librarySection")}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12.5,
                      color: tonal().muted,
                    }}
                  >
                    {folderDisplayName()}
                  </Text>
                </View>
                <SGlyph name="caretRight" size={14} color={tonal().muted} />
              </View>

              <Separator />

              <View
                onPress={toggleLocale}
                style={{
                  minHeight: 60,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <ShapeBadge icon="translate" tone="tint" size={38} iconSize={18} />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    style={{
                      fontSize: 15,
                      fontWeight: "600",
                      color: tonal().onSurface,
                    }}
                  >
                    {localeStore.locale() === "zh-CN" ? "语言" : "Language"}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12.5,
                      color: tonal().muted,
                    }}
                  >
                    {localeStore.locale() === "zh-CN" ? "简体中文" : "English"}
                  </Text>
                </View>
                <Badge variant="outline">{t("common.change")}</Badge>
              </View>
            </View>
          </View>

          <Button
            variant="destructive"
            size="lg"
            onPress={() => void confirmSignOut()}
            style={{ width: "100%" }}
          >
            <SGlyph name="signOut" size={16} color={uiColors().destructiveForeground} />
            <Text>{t("settings.signOut")}</Text>
          </Button>
        </View>
      </Scroll>
    );
  }

  function renderSubtitlesSection() {
    return (
      <View style={{ flex: 1, minHeight: 0, padding: 14, paddingBottom: 88 }}>
        <SubtitleStyleStudio sideBySide={false} embedded />
      </View>
    );
  }

  function renderAboutSection() {
    return (
      <Scroll style={{ flex: 1, width: "100%" }}>
        <View style={{ padding: 16, gap: 16, paddingBottom: 98 }}>
          <View
            style={{
              borderRadius: GRadii.lg,
              borderCurve: "continuous",
              backgroundColor: tonal().card,
              padding: 16,
              gap: 12,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  fontSize: 14,
                  color: tonal().onSurfaceVariant,
                }}
              >
                {t("app.name")}
              </Text>
              <Badge variant="outline">{`v${AppInfo.version}`}</Badge>
            </View>
            <Separator />
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Text
                style={{
                  fontSize: 14,
                  color: tonal().onSurfaceVariant,
                }}
              >
                Engine
              </Text>
              <Badge variant="default">{mpvStatus()}</Badge>
            </View>
          </View>
        </View>
      </Scroll>
    );
  }

  function renderActiveSection() {
    const current = section();
    if (current === "subtitles") return renderSubtitlesSection();
    if (current === "about") return renderAboutSection();
    return renderGeneralSection();
  }

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: tonal().page,
      }}
    >
      {/* Top Floating Liquid Glass Bar with Original HamburgerMenu Drawer */}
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
              gap: 10,
            },
          ]}
        >
          <DropdownMenu
            sheetTitle={t("settings.title")}
            trigger={
              <Button
                iconOnly
                accessibilityLabel={t("settings.title")}
                variant="ghost"
                size="sm"
              >
                <SGlyph name="list" size={16} color={tonal().onSurface} />
              </Button>
            }
          >
            <Each
              of={MOBILE_SETTINGS_SECTIONS.map((id, idx) => ({
                id,
                label: sectionItems()[idx] ?? id,
              }))}
              key={(item) => item.id}
            >
              {(item) => (
                <DropdownMenuItem
                  onSelect={() => {
                    Haptics.selection();
                    section.set(item().id);
                  }}
                >
                  <Text>{item().label}</Text>
                </DropdownMenuItem>
              )}
            </Each>
          </DropdownMenu>
          <Text
            style={{
              fontSize: 17,
              fontWeight: "700",
              color: tonal().onSurface,
              userSelect: "none",
            }}
          >
            {t("settings.title")}
          </Text>
          <Badge variant="secondary">{currentSectionLabel()}</Badge>
        </View>
      </View>

      {renderActiveSection()}
    </View>
  );
}
