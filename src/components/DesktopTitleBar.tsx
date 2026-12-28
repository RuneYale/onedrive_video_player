/**
 * [INPUT]: depends on View, Text, signal from nsh; depends on currentWindow from nsh/desktop; depends on t from ../i18n; depends on palette, PLAYER_SURFACE, SHair, SRadii from ../theme/smartisan; depends on SGlyph
 * [OUTPUT]: exports DesktopTitleBar custom 36px Windows desktop title bar component
 * [POS]: chrome header in src/components/, rendered at top of DesktopShell, LoginPage, and PlayerPage (dark mode)
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, signal } from "nsh";
import type { JSX } from "nsh";
import { currentWindow } from "nsh/desktop";
import type { WindowRef } from "nsh/desktop";
import { t } from "../i18n";
import { PLAYER_SURFACE, SHair, SRadii, palette } from "../theme/smartisan";
import { SGlyph } from "./SGlyph";

export const DESKTOP_TITLE_BAR_HEIGHT = 36;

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
  const borderColor = () =>
    props.dark ? "rgba(255, 255, 255, 0.08)" : palette().appBarBorder;
  const fgColor = () =>
    props.dark ? "rgba(255, 255, 255, 0.90)" : palette().title;
  const mutedFg = () =>
    props.dark ? "rgba(255, 255, 255, 0.72)" : palette().titleOther;
  const hoverBg = () =>
    props.dark ? "rgba(255, 255, 255, 0.10)" : palette().cardPressed;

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
          borderBottomWidth: SHair.base,
          borderBottomColor: borderColor(),
          paddingLeft: 12,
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
            opacity: isFocused() ? 1 : 0.55,
          }}
        >
          <If
            when={props.onBack}
            else={
              <View
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: SRadii.xs,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: props.dark
                    ? "rgba(91, 135, 235, 0.24)"
                    : palette().accentTint,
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
                borderRadius: SRadii.xs,
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: hoverBg() }}
            >
              <SGlyph name="arrowLeft" size={14} color={fgColor()} />
            </View>
          </If>

          {props.leading}

          <Text
            style={{
              flex: 1,
              fontSize: 12.5,
              fontWeight: "500",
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
              opacity: isFocused() ? 1 : 0.55,
              marginHorizontal: 8,
            }}
          >
            {props.center}
          </View>
        </If>

        {/* Right: Windows Caption Controls */}
        <View
          desktop={{ windowDrag: false }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            height: DESKTOP_TITLE_BAR_HEIGHT,
            opacity: isFocused() ? 1 : 0.55,
          }}
        >
          <View
            desktop={{ windowControl: "minimize" }}
            role="button"
            accessibilityLabel={t("common.minimize")}
            onPress={() => win?.minimize()}
            style={{
              width: 46,
              height: DESKTOP_TITLE_BAR_HEIGHT,
              alignItems: "center",
              justifyContent: "center",
              cursor: "default",
            }}
            hoverStyle={{ backgroundColor: hoverBg() }}
          >
            <View
              style={{
                width: 10,
                height: 1.2,
                backgroundColor: mutedFg(),
              }}
            />
          </View>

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
              width: 46,
              height: DESKTOP_TITLE_BAR_HEIGHT,
              alignItems: "center",
              justifyContent: "center",
              cursor: "default",
            }}
            hoverStyle={{ backgroundColor: hoverBg() }}
          >
            <If
              when={isMaximized()}
              else={
                <View
                  style={{
                    width: 9,
                    height: 9,
                    borderWidth: 1.2,
                    borderColor: mutedFg(),
                    borderRadius: 1,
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
                    width: 8,
                    height: 8,
                    borderWidth: 1.2,
                    borderColor: mutedFg(),
                    borderRadius: 1,
                  }}
                />
                <View
                  style={{
                    position: "absolute",
                    bottom: 0,
                    left: 0,
                    width: 8,
                    height: 8,
                    borderWidth: 1.2,
                    borderColor: mutedFg(),
                    backgroundColor: bgColor(),
                    borderRadius: 1,
                  }}
                />
              </View>
            </If>
          </View>

          <View
            desktop={{ windowControl: "close" }}
            role="button"
            accessibilityLabel={t("common.close")}
            onPress={() => win?.close()}
            onMouseEnter={() => closeHovered.set(true)}
            onMouseLeave={() => closeHovered.set(false)}
            style={{
              width: 46,
              height: DESKTOP_TITLE_BAR_HEIGHT,
              alignItems: "center",
              justifyContent: "center",
              cursor: "default",
            }}
            hoverStyle={{ backgroundColor: "#CD3F3A" }}
          >
            <SGlyph
              name="close"
              size={12}
              color={closeHovered() ? "#FFFFFF" : mutedFg()}
            />
          </View>
        </View>
      </View>
    </If>
  );
}
