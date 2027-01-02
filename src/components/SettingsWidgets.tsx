/**
 * [INPUT]: depends on Clipboard, Text, View from nsh; depends on Alert, AlertTitle, Badge, Button, Separator from nsh-ui; depends on t from ../i18n; depends on MpvProbeReport from ../services/nativeBridge; depends on localeStore from ../stores/localeStore; depends on AppearanceMode, uiColors from ../theme/shadcn; depends on SHair, SRadii, SType from ../theme/smartisan; depends on SIconButton, toastStore from ./SControls
 * [OUTPUT]: exports AppearancePreviewCard and MpvRuntimeCard reusable settings widgets
 * [POS]: components/ visual settings widgets shared by desktop and mobile settings pages
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Clipboard, Text, View } from "nsh";
import { Alert, AlertTitle, Badge, Button, Separator } from "nsh-ui";
import { t } from "../i18n";
import type { MpvProbeReport } from "../services/nativeBridge";
import { localeStore } from "../stores/localeStore";
import { type AppearanceMode, uiColors } from "../theme/shadcn";
import { SHair, SRadii, SType } from "../theme/smartisan";
import { SIconButton, toastStore } from "./SControls";

// ============================================================================
// Appearance Visual Preview Card (Dark / Light / System)
// ============================================================================

export interface AppearancePreviewCardProps {
  mode: AppearanceMode;
  label: string;
  selected: boolean;
  onPress: () => void;
}

export function AppearancePreviewCard(props: AppearancePreviewCardProps) {
  const isDarkPreview = () => props.mode === "dark";
  const isSystemPreview = () => props.mode === "system";

  return (
    <View
      role="radio"
      accessibilityLabel={props.label}
      accessibilityState={{ checked: props.selected }}
      onPress={props.onPress}
      style={{ gap: 8, cursor: "pointer", alignItems: "flex-start" }}
    >
      <View
        style={{
          width: 148,
          height: 92,
          borderRadius: 10,
          padding: 3,
          borderWidth: props.selected ? 2 : 1,
          borderColor: props.selected
            ? uiColors().foreground
            : uiColors().border,
          backgroundColor: uiColors().background,
        }}
      >
        <View
          style={{
            flex: 1,
            borderRadius: 7,
            overflow: "hidden",
            flexDirection: "row",
            backgroundColor: isDarkPreview() ? "#1C1F26" : "#F8F9FB",
            borderWidth: 1,
            borderColor: isDarkPreview() ? "#2B303B" : "#E5E7EB",
          }}
        >
          <View
            style={{
              width: isSystemPreview() ? "50%" : 28,
              backgroundColor: isDarkPreview()
                ? "#14171D"
                : isSystemPreview()
                  ? "#1C1F26"
                  : "#F1F3F6",
              borderRightWidth: 1,
              borderRightColor: isDarkPreview() ? "#2B303B" : "#E5E7EB",
              padding: 6,
              gap: 5,
            }}
          >
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: 3,
                backgroundColor: uiColors().primary,
              }}
            />
            <View
              style={{
                width: "80%",
                height: 4,
                borderRadius: 2,
                backgroundColor:
                  isDarkPreview() || isSystemPreview()
                    ? "rgba(255,255,255,0.22)"
                    : "rgba(0,0,0,0.12)",
              }}
            />
            <View
              style={{
                width: "60%",
                height: 4,
                borderRadius: 2,
                backgroundColor:
                  isDarkPreview() || isSystemPreview()
                    ? "rgba(255,255,255,0.14)"
                    : "rgba(0,0,0,0.08)",
              }}
            />
          </View>

          <View style={{ flex: 1 }}>
            <View
              style={{
                height: 16,
                backgroundColor: isDarkPreview() ? "#181B22" : "#FFFFFF",
                borderBottomWidth: 1,
                borderBottomColor: isDarkPreview() ? "#2B303B" : "#E5E7EB",
              }}
            />
            <View
              style={{
                flex: 1,
                backgroundColor: isDarkPreview() ? "#232833" : "#FFFFFF",
                padding: 8,
                gap: 6,
              }}
            >
              <View
                style={{
                  width: "55%",
                  height: 5,
                  borderRadius: 2,
                  backgroundColor: isDarkPreview()
                    ? "rgba(255,255,255,0.20)"
                    : "rgba(0,0,0,0.10)",
                }}
              />
              <View
                style={{
                  width: "85%",
                  height: 5,
                  borderRadius: 2,
                  backgroundColor: isDarkPreview()
                    ? "rgba(255,255,255,0.10)"
                    : "rgba(0,0,0,0.06)",
                }}
              />
            </View>
          </View>
        </View>
      </View>

      <Text
        style={{
          fontSize: SType.body,
          fontWeight: props.selected ? "600" : "400",
          color: props.selected
            ? uiColors().foreground
            : uiColors().mutedForeground,
          userSelect: "none",
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

// ============================================================================
// Structured libmpv + ANGLE Runtime Diagnostics Card
// ============================================================================

export interface MpvRuntimeCardProps {
  report: MpvProbeReport | null;
  probing: boolean;
  onReprobe: () => void;
}

export function MpvRuntimeCard(props: MpvRuntimeCardProps) {
  const isZh = () => localeStore.locale() === "zh-CN";

  const runtimeRows = () => {
    const r = props.report;
    if (!r) return [];
    return [
      {
        id: "mpv",
        name: "libmpv",
        role: isZh() ? "核心解码与播放引擎" : "Core Decoder & Playback Engine",
        path: r.mpvPath,
      },
      {
        id: "egl",
        name: "ANGLE EGL",
        role: isZh()
          ? "DirectComposition 图形上下文"
          : "DirectComposition Graphics Context",
        path: r.eglPath,
      },
      {
        id: "gles",
        name: "ANGLE GLESv2",
        role: isZh()
          ? "OpenGL ES 2.0 硬件渲染层"
          : "OpenGL ES 2.0 Hardware Renderer",
        path: r.glesPath,
      },
    ];
  };

  return (
    <View style={{ gap: 14 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Text
            style={{
              fontSize: SType.label,
              fontWeight: "600",
              color: uiColors().foreground,
              userSelect: "none",
            }}
          >
            {t("settings.mpvProbeTitle")}
          </Text>
          <Badge
            variant={
              props.probing
                ? "secondary"
                : props.report?.available
                  ? "default"
                  : "destructive"
            }
          >
            {props.probing
              ? t("settings.statusChecking")
              : props.report?.available
                ? t("settings.statusAvailable")
                : t("settings.statusUnavailable")}
          </Badge>
        </View>
        <SIconButton
          icon="refresh"
          label={t("settings.reprobeMpv")}
          size={28}
          iconSize={13}
          spin={props.probing}
          onPress={props.onReprobe}
        />
      </View>

      <If when={props.report?.error}>
        {(errMsg) => (
          <Alert variant="destructive">
            <AlertTitle>{errMsg()}</AlertTitle>
          </Alert>
        )}
      </If>

      <If
        when={props.report}
        else={
          <Text
            style={{
              fontSize: SType.body,
              lineHeight: 20,
              color: uiColors().mutedForeground,
            }}
          >
            {t("settings.mpvUnavailableFallback")}
          </Text>
        }
      >
        <View
          style={{
            borderRadius: SRadii.lg,
            borderWidth: SHair.thin,
            borderColor: uiColors().border,
            backgroundColor: uiColors().card,
            overflow: "hidden",
          }}
        >
          <Each of={runtimeRows()} key={(row) => row.id}>
            {(row, idx) => (
              <View>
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
                      gap: 10,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 8,
                        flex: 1,
                        minWidth: 0,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: SType.body,
                          fontWeight: "600",
                          color: uiColors().foreground,
                          userSelect: "none",
                        }}
                      >
                        {row().name}
                      </Text>
                      <Text
                        style={{
                          fontSize: SType.caption,
                          color: uiColors().mutedForeground,
                          numberOfLines: 1,
                          textOverflow: "ellipsis",
                          userSelect: "none",
                        }}
                      >
                        {row().role}
                      </Text>
                    </View>
                    <Badge
                      variant={row().path ? "secondary" : "destructive"}
                    >
                      {row().path
                        ? isZh()
                          ? "已加载"
                          : "Loaded"
                        : isZh()
                          ? "未找到"
                          : "Missing"}
                    </Badge>
                  </View>

                  <If when={row().path}>
                    {(dllPath) => (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: SRadii.sm,
                          backgroundColor: uiColors().muted,
                        }}
                      >
                        <Text
                          style={{
                            flex: 1,
                            fontSize: SType.caption,
                            color: uiColors().mutedForeground,
                            fontVariant: ["tabular-nums"],
                            userSelect: "text",
                          }}
                        >
                          {dllPath()}
                        </Text>
                        <Button
                          variant="ghost"
                          size="sm"
                          onPress={() => {
                            void Clipboard.writeText(dllPath());
                            toastStore.show(
                              isZh() ? "已复制路径" : "Path copied",
                            );
                          }}
                        >
                          {isZh() ? "复制路径" : "Copy path"}
                        </Button>
                      </View>
                    )}
                  </If>
                </View>
                <If when={idx() < runtimeRows().length - 1}>
                  <Separator />
                </If>
              </View>
            )}
          </Each>
        </View>
      </If>
    </View>
  );
}
