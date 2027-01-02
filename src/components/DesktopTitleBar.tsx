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
import { isDesktopPlatform } from "../utils/platform";
import { PLAYER_SURFACE, SRadii, palette } from "../theme/smartisan";
import { GRadii, SPRING_SNAPPY, tonal } from "../theme/liquidGlass";
import { uiColors } from "../theme/shadcn";
import { SGlyph } from "./SGlyph";

export const DESKTOP_TITLE_BAR_HEIGHT = 38;

export interface DesktopTitleBarProps {
  title?: string;
  dark?: boolean;
  /** Minimal transparent drag bar with window controls only (hides duplicate emblem & title). */
  minimal?: boolean;
  onBack?: () => void;
  leading?: JSX.Element;
  center?: JSX.Element;
}

export function DesktopTitleBar(props: DesktopTitleBarProps) {
  if (!isDesktopPlatform()) return null;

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

  const bgColor = () =>
    props.minimal ? "transparent" : props.dark ? PLAYER_SURFACE : tonal().page;
  const fgColor = () =>
    props.dark ? uiColors().stageTextHigh : tonal().onSurface;
  const mutedFg = () =>
    props.dark ? uiColors().stageTextMuted : tonal().onSurfaceVariant;
  const ctrlBg = () =>
    props.dark ? uiColors().stageDivider : tonal().block;
  const ctrlHoverBg = () =>
    props.dark ? uiColors().stagePillHover : tonal().inset;
  const ctrlActiveBg = () =>
    props.dark ? uiColors().stagePillActive : tonal().inset;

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
          paddingLeft: 14,
          paddingRight: 10,
        }}
      >
        {/* Left: Back button or App emblem + Title (hidden in minimal integrated mode) */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            flex: 1,
            minWidth: 0,
            opacity: isFocused() ? 1 : 0.62,
          }}
        >
          <If when={!props.minimal}>
            <If
              when={props.onBack}
              else={
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: GRadii.xs,
                    borderCurve: "continuous",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: props.dark
                      ? uiColors().stageEmblemBg
                      : tonal().primaryContainer,
                  }}
                >
                  <SGlyph
                    name="film"
                    size={12}
                    color={props.dark ? uiColors().stageEmblemFg : tonal().onPrimaryContainer}
                  />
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
                  borderRadius: GRadii.pill,
                  borderCurve: "continuous",
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: ctrlBg(),
                  cursor: "pointer",
                  transitionProperty: "background-color, transform",
                  transitionTimingFunction: SPRING_SNAPPY,
                }}
                hoverStyle={{ backgroundColor: ctrlHoverBg(), transform: "scale(1.06)" }}
                activeStyle={{ backgroundColor: ctrlActiveBg(), transform: "scale(0.94)" }}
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
          </If>
        </View>

        {/* Optional Center Slot */}
        <If when={props.center}>
          <View
            desktop={{ windowDrag: false }}
            style={{
              flexDirection: "row",
              alignItems: "center",
              opacity: isFocused() ? 1 : 0.62,
              marginHorizontal: 8,
            }}
          >
            {props.center}
          </View>
        </If>

        {/* Right: Borderless Tonal Pill Window Controls */}
        <View
          desktop={{ windowDrag: false }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            opacity: isFocused() ? 1 : 0.62,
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
              borderRadius: SRadii.md,
              borderCurve: "continuous",
              backgroundColor: ctrlBg(),
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              transitionProperty: "background-color, transform",
              transitionTimingFunction: SPRING_SNAPPY,
            }}
            hoverStyle={{ backgroundColor: ctrlHoverBg(), transform: "scale(1.05)" }}
            activeStyle={{ backgroundColor: ctrlActiveBg(), transform: "scale(0.94)" }}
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
              borderRadius: SRadii.md,
              borderCurve: "continuous",
              backgroundColor: ctrlBg(),
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              transitionProperty: "background-color, transform",
              transitionTimingFunction: SPRING_SNAPPY,
            }}
            hoverStyle={{ backgroundColor: ctrlHoverBg(), transform: "scale(1.05)" }}
            activeStyle={{ backgroundColor: ctrlActiveBg(), transform: "scale(0.94)" }}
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

          {/* Close */}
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
              borderRadius: SRadii.md,
              borderCurve: "continuous",
              backgroundColor: ctrlBg(),
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              transitionProperty: "background-color, transform",
              transitionTimingFunction: SPRING_SNAPPY,
            }}
            hoverStyle={{ backgroundColor: palette().red, transform: "scale(1.05)" }}
            activeStyle={{ backgroundColor: "#B3332F", transform: "scale(0.94)" }}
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
