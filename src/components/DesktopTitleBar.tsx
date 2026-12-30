/**
 * [INPUT]: depends on View, Text, signal from nsh; depends on currentWindow from nsh/desktop; depends on t from ../i18n; depends on palette, PLAYER_SURFACE, SHair, SRadii from ../theme/smartisan; depends on SGlyph
 * [OUTPUT]: exports DesktopTitleBar custom 38px Smartisan OS desktop title bar component and DESKTOP_TITLE_BAR_HEIGHT
 * [POS]: chrome header in src/components/, rendered at top of DesktopShell, LoginPage, and PlayerPage (dark mode) with bespoke Smartisan gradient and tactile rounded window buttons
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, signal } from "nsh";
import type { JSX } from "nsh";
import { currentWindow } from "nsh/desktop";
import type { WindowRef } from "nsh/desktop";
import { t } from "../i18n";
import { PLAYER_SURFACE, SHair, SRadii, palette } from "../theme/smartisan";
import { SGlyph } from "./SGlyph";

export const DESKTOP_TITLE_BAR_HEIGHT = 38;

export interface DesktopTitleBarProps {
  title?: string;
  dark?: boolean;
  onBack?: () => void;
  leading?: JSX.Element;
  center?: JSX.Element;
}

export function DesktopTitleBar(props: DesktopTitleBarProps) {
  let win: WindowRef | null = null;
  try {
    win = currentWindow();
  } catch {
    win = null;
  }

  const isFullscreen = () => win?.state()?.mode === "fullScreen";
  const isMaximized = () => win?.state()?.mode === "maximized";
  const isFocused = () => win?.state()?.focused ?? true;
  const closeHovered = signal(false);

  const bgColor = () => (props.dark ? PLAYER_SURFACE : palette().appBar);
  const bgGradient = () =>
    props.dark
      ? "linear-gradient(180deg, #121218 0%, #0B0B0F 100%)"
      : palette().isDark
        ? "linear-gradient(180deg, #252525 0%, #1D1D1D 100%)"
        : "linear-gradient(180deg, #FFFFFF 0%, #F4F4F4 100%)";
  const borderColor = () =>
    props.dark ? "rgba(255, 255, 255, 0.08)" : palette().appBarBorder;
  const fgColor = () =>
    props.dark ? "rgba(255, 255, 255, 0.92)" : palette().title;
  const mutedFg = () =>
    props.dark ? "rgba(255, 255, 255, 0.72)" : palette().titleOther;
  const ctrlBg = () =>
    props.dark ? "rgba(255, 255, 255, 0.07)" : palette().card;
  const ctrlBorder = () =>
    props.dark ? "rgba(255, 255, 255, 0.12)" : palette().border;
  const ctrlHoverBg = () =>
    props.dark ? "rgba(255, 255, 255, 0.15)" : palette().knobHoverBottom;
  const ctrlActiveBg = () =>
    props.dark ? "rgba(255, 255, 255, 0.22)" : palette().knobPressedTop;

  return (
    <If when={!isFullscreen()}>
      <View
        desktop={{ windowDrag: true }}
        style={{
          height: DESKTOP_TITLE_BAR_HEIGHT,
          width: "100%",
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: bgColor(),
          backgroundImage: bgGradient(),
          borderBottomWidth: SHair.base,
          borderBottomColor: borderColor(),
          paddingLeft: 12,
          paddingRight: 10,
        }}
      >
        {/* Left: Back button or App emblem + Title */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            flex: 1,
            minWidth: 0,
            opacity: isFocused() ? 1 : 0.58,
          }}
        >
          <If
            when={props.onBack}
            else={
              <View
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: SRadii.sm,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: props.dark
                    ? "rgba(91, 135, 235, 0.24)"
                    : palette().accentTint,
                  borderWidth: SHair.thin,
                  borderColor: props.dark
                    ? "rgba(91, 135, 235, 0.42)"
                    : palette().accentTintStrong,
                }}
              >
                <SGlyph name="film" size={12} color={palette().accent} />
              </View>
            }
          >
            <View
              desktop={{ windowDrag: false }}
              role="button"
              accessibilityLabel={t("common.back")}
              onPress={() => props.onBack?.()}
              style={{
                width: 26,
                height: 26,
                borderRadius: SRadii.sm,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: ctrlBg(),
                borderWidth: SHair.thin,
                borderColor: ctrlBorder(),
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: ctrlHoverBg() }}
              activeStyle={{ backgroundColor: ctrlActiveBg() }}
            >
              <SGlyph name="arrowLeft" size={13} color={fgColor()} />
            </View>
          </If>

          {props.leading}

          <Text
            style={{
              flex: 1,
              fontSize: 12.5,
              fontWeight: "600",
              color: fgColor(),
              userSelect: "none",
              numberOfLines: 1,
              textOverflow: "ellipsis",
            }}
          >
            {props.title ?? t("app.name")}
          </Text>
        </View>

        {/* Optional Center Slot */}
        <If when={props.center}>
          <View
            desktop={{ windowDrag: false }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              opacity: isFocused() ? 1 : 0.58,
              marginHorizontal: 8,
            }}
          >
            {props.center}
          </View>
        </If>

        {/* Right: Custom Smartisan Tactile Rounded Window Controls */}
        <View
          desktop={{ windowDrag: false }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            opacity: isFocused() ? 1 : 0.58,
          }}
        >
          {/* Minimize */}
          <View
            desktop={{ windowControl: "minimize" }}
            role="button"
            accessibilityLabel={t("common.minimize")}
            onPress={() => win?.minimize()}
            style={{
              width: 26,
              height: 24,
              borderRadius: SRadii.sm,
              backgroundColor: ctrlBg(),
              borderWidth: SHair.thin,
              borderColor: ctrlBorder(),
              boxShadow: props.dark ? undefined : palette().buttonShadow,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
            hoverStyle={{
              backgroundColor: ctrlHoverBg(),
              borderColor: props.dark
                ? "rgba(255, 255, 255, 0.22)"
                : palette().borderStrong,
            }}
            activeStyle={{ backgroundColor: ctrlActiveBg() }}
          >
            <View
              style={{
                width: 9,
                height: 1.5,
                borderRadius: 1,
                backgroundColor: mutedFg(),
              }}
            />
          </View>

          {/* Maximize / Restore */}
          <View
            desktop={{ windowControl: "maximize" }}
            role="button"
            accessibilityLabel={
              isMaximized() ? t("common.restore") : t("common.maximize")
            }
            onPress={() =>
              win?.setMode(isMaximized() ? "normal" : "maximized")
            }
            style={{
              width: 26,
              height: 24,
              borderRadius: SRadii.sm,
              backgroundColor: ctrlBg(),
              borderWidth: SHair.thin,
              borderColor: ctrlBorder(),
              boxShadow: props.dark ? undefined : palette().buttonShadow,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
            hoverStyle={{
              backgroundColor: ctrlHoverBg(),
              borderColor: props.dark
                ? "rgba(255, 255, 255, 0.22)"
                : palette().borderStrong,
            }}
            activeStyle={{ backgroundColor: ctrlActiveBg() }}
          >
            <If
              when={isMaximized()}
              else={
                <View
                  style={{
                    width: 9,
                    height: 9,
                    borderWidth: 1.4,
                    borderColor: mutedFg(),
                    borderRadius: 2,
                  }}
                />
              }
            >
              <View style={{ width: 10, height: 10, position: "relative" }}>
                <View
                  style={{
                    position: "absolute",
                    top: 0,
                    right: 0,
                    width: 7.5,
                    height: 7.5,
                    borderWidth: 1.3,
                    borderColor: mutedFg(),
                    borderRadius: 1.5,
                  }}
                />
                <View
                  style={{
                    position: "absolute",
                    bottom: 0,
                    left: 0,
                    width: 7.5,
                    height: 7.5,
                    borderWidth: 1.3,
                    borderColor: mutedFg(),
                    backgroundColor: ctrlBg(),
                    borderRadius: 1.5,
                  }}
                />
              </View>
            </If>
          </View>

          {/* Close (Smartisan Red Tactile Accent) */}
          <View
            desktop={{ windowControl: "close" }}
            role="button"
            accessibilityLabel={t("common.close")}
            onPress={() => win?.close()}
            onMouseEnter={() => closeHovered.set(true)}
            onMouseLeave={() => closeHovered.set(false)}
            style={{
              width: 26,
              height: 24,
              borderRadius: SRadii.sm,
              backgroundColor: ctrlBg(),
              borderWidth: SHair.thin,
              borderColor: ctrlBorder(),
              boxShadow: props.dark ? undefined : palette().buttonShadow,
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
            hoverStyle={{
              backgroundColor: palette().red,
              borderColor: palette().red,
            }}
            activeStyle={{
              backgroundColor: "#B3332F",
              borderColor: "#B3332F",
            }}
          >
            <SGlyph
              name="close"
              size={11}
              color={closeHovered() ? "#FFFFFF" : mutedFg()}
            />
          </View>
        </View>
      </View>
    </If>
  );
}
