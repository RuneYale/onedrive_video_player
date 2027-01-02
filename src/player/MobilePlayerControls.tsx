/**
 * [INPUT]: depends on View, Text from nsh; depends on SRadii, palette from ../theme/smartisan; depends on formatDuration from ../utils/format; depends on safeBottomInset, safeTopInset from ../utils/platform; depends on SGlyph from ../components/SGlyph; depends on PlayerSeekBar from ./PlayerSeekBar
 * [OUTPUT]: exports MobilePlayerControls top bar, bottom touch transport bar, orientation toggle, and lock-screen unlock overlay
 * [POS]: mobile touch HUD chrome in src/player/, mounted by MobilePlayerPage (mobile counterpart to PlayerOverlays)
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View } from "nsh";
import { SRadii, palette } from "../theme/smartisan";
import { GRadii, liquidGlassStyle } from "../theme/liquidGlass";
import { formatDuration } from "../utils/format";
import { safeBottomInset, safeTopInset } from "../utils/platform";
import { SGlyph } from "../components/SGlyph";
import { PlayerSeekBar } from "./PlayerSeekBar";

export interface MobilePlayerControlsProps {
  visible: boolean;
  locked: boolean;
  isLandscape: boolean;
  title: string;
  resolution: string;
  playing: boolean;
  position: number;
  duration: number;
  buffered: number;
  rate: number;
  hasPrev: boolean;
  hasNext: boolean;
  hasPlaylist: boolean;
  onExit: () => void;
  onToggleLock: () => void;
  onOpenSubtitleStudio: () => void;
  onScrubbingChange: (scrubbing: boolean) => void;
  onSeek: (seconds: number) => void;
  onSeekRelative: (delta: number) => void;
  onTogglePlayPause: () => void;
  onPrev: () => void;
  onNext: () => void;
  onOpenSpeed: () => void;
  onOpenTracks: () => void;
  onOpenPlaylist: () => void;
  onToggleOrientation: () => void;
}

export function MobilePlayerControls(props: MobilePlayerControlsProps) {
  return (
    <>
      {/* Unlock Floating Button (visible when locked + tapped) */}
      <If when={props.locked && props.visible}>
        <View
          style={{
            position: "absolute",
            left: 18,
            top: "50%",
            marginTop: -22,
          }}
        >
          <View
            onPress={props.onToggleLock}
            style={[
              liquidGlassStyle({ variant: "player", interactive: true, radius: 24 }),
              {
                width: 48,
                height: 48,
                alignItems: "center",
                justifyContent: "center",
              },
            ]}
          >
            <SGlyph name="lock" size={20} color={palette().accent} />
          </View>
        </View>
      </If>

      {/* Top & Bottom Touch Controls (hidden while locked) */}
      <If when={props.visible && !props.locked}>
        {/* Floating Liquid Glass Top Bar */}
        <View
          style={{
            position: "absolute",
            top: props.isLandscape ? 12 : safeTopInset() + 10,
            left: 14,
            right: 14,
            pointerEvents: "box-none",
          }}
        >
          <View
            style={[
              liquidGlassStyle({ variant: "player", interactive: true, radius: GRadii.pill }),
              {
                paddingVertical: 6,
                paddingHorizontal: 8,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
              },
            ]}
          >
          <View
            onPress={props.onExit}
            style={{
              width: 38,
              height: 38,
              borderRadius: 19,
              backgroundColor: "rgba(255, 255, 255, 0.14)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SGlyph name="arrowLeft" size={18} color="#FFFFFF" />
          </View>

          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              style={{
                fontSize: 14,
                fontWeight: "600",
                color: "#FFFFFF",
                userSelect: "none",
              }}
            >
              {props.title}
            </Text>
            <If when={props.resolution.length > 0}>
              <Text
                style={{
                  fontSize: 11,
                  color: "rgba(255, 255, 255, 0.68)",
                  userSelect: "none",
                }}
              >
                {props.resolution}
              </Text>
            </If>
          </View>

          <View
            onPress={props.onToggleLock}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: "rgba(255, 255, 255, 0.14)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SGlyph name="lock" size={16} color="#FFFFFF" />
          </View>

          <View
            onPress={props.onOpenSubtitleStudio}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: "rgba(255, 255, 255, 0.14)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <SGlyph name="sliders" size={17} color="#FFFFFF" />
          </View>
          </View>
        </View>

        {/* Floating Liquid Glass Bottom Transport Dock */}
        <View
          style={[
            liquidGlassStyle({ variant: "player", interactive: true, radius: 24 }),
            {
              position: "absolute",
              left: 14,
              right: 14,
              bottom: props.isLandscape ? 12 : Math.max(12, safeBottomInset() + 8),
              paddingTop: 12,
              paddingBottom: 12,
              paddingHorizontal: 16,
              gap: 10,
            },
          ]}
        >
          {/* Seek Bar + Timestamps */}
          <View style={{ gap: 4 }}>
            <PlayerSeekBar
              position={props.position}
              duration={props.duration}
              buffered={props.buffered}
              onScrubbingChange={props.onScrubbingChange}
              onSeek={props.onSeek}
            />
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
              }}
            >
              <Text style={{ fontSize: 11, color: "rgba(255, 255, 255, 0.85)" }}>
                {formatDuration(props.position)}
              </Text>
              <Text style={{ fontSize: 11, color: "rgba(255, 255, 255, 0.65)" }}>
                {formatDuration(props.duration)}
              </Text>
            </View>
          </View>

          {/* Primary Touch Transport & Sheet Triggers */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <If when={props.hasPrev}>
                <View
                  onPress={props.onPrev}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: "rgba(255, 255, 255, 0.12)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <SGlyph name="skipPrevious" size={17} color="#FFFFFF" />
                </View>
              </If>

              <View
                onPress={() => props.onSeekRelative(-10)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: "rgba(255, 255, 255, 0.12)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <SGlyph name="rewind" size={17} color="#FFFFFF" />
              </View>

              <View
                onPress={props.onTogglePlayPause}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: palette().accent,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <SGlyph
                  name={props.playing ? "pause" : "play"}
                  size={20}
                  color="#FFFFFF"
                />
              </View>

              <View
                onPress={() => props.onSeekRelative(10)}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  backgroundColor: "rgba(255, 255, 255, 0.12)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <SGlyph name="fastForward" size={17} color="#FFFFFF" />
              </View>

              <If when={props.hasNext}>
                <View
                  onPress={props.onNext}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 18,
                    backgroundColor: "rgba(255, 255, 255, 0.12)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <SGlyph name="skipNext" size={17} color="#FFFFFF" />
                </View>
              </If>
            </View>

            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <View
                onPress={props.onOpenSpeed}
                style={{
                  paddingHorizontal: 10,
                  height: 34,
                  borderRadius: SRadii.sm,
                  backgroundColor: "rgba(255, 255, 255, 0.14)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "600", color: "#FFFFFF" }}>
                  {`${props.rate}x`}
                </Text>
              </View>

              <View
                onPress={props.onOpenTracks}
                style={{
                  width: 36,
                  height: 34,
                  borderRadius: SRadii.sm,
                  backgroundColor: "rgba(255, 255, 255, 0.14)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <SGlyph name="subtitles" size={17} color="#FFFFFF" />
              </View>

              <If when={props.hasPlaylist}>
                <View
                  onPress={props.onOpenPlaylist}
                  style={{
                    width: 36,
                    height: 34,
                    borderRadius: SRadii.sm,
                    backgroundColor: "rgba(255, 255, 255, 0.14)",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <SGlyph name="playlist" size={17} color="#FFFFFF" />
                </View>
              </If>

              <View
                onPress={props.onToggleOrientation}
                style={{
                  width: 36,
                  height: 34,
                  borderRadius: SRadii.sm,
                  backgroundColor: "rgba(255, 255, 255, 0.14)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <SGlyph
                  name={props.isLandscape ? "fullscreenExit" : "fullscreen"}
                  size={17}
                  color="#FFFFFF"
                />
              </View>
            </View>
          </View>
        </View>
      </If>
    </>
  );
}
