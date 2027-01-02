/**
 * [INPUT]: depends on View, Text from nsh; depends on Slider from nsh/base; depends on t from ../i18n; depends on DriveItem from ../models/drive; depends on AudioChoice, SubtitleChoice, SubtitleChoiceGroups from ../models/subtitle; depends on formatDuration from ../utils/format; depends on SGlyphName from ../theme/glyphs; depends on palette, SRadii, SHair from ../theme/smartisan; depends on SGlyph, SIconButton, SPrimaryButton, SSecondaryButton from ../components/; depends on PlayerSeekBar, PlayerPlaylistDrawer, PLAYLIST_DRAWER_WIDTH, PlayerSpeedPopover, PlayerTrackPopover, PLAYBACK_RATES from ./
 * [OUTPUT]: exports PlayerOverlays, PLAYBACK_RATES, and HudFeedback type
 * [POS]: gradient-only (no backdropFilter) player chrome composing PlayerSeekBar, PlayerTrackPopovers, center HUD/error, and PlayerPlaylistDrawer
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, signal } from "nsh";
import { Slider } from "nsh/base";
import { t } from "../i18n";
import type { DriveItem } from "../models/drive";
import type {
  AudioChoice,
  SubtitleChoice,
  SubtitleChoiceGroups,
} from "../models/subtitle";
import { formatDuration } from "../utils/format";
import type { SGlyphName } from "../theme/glyphs";
import { SHair, SRadii, palette } from "../theme/smartisan";
import {
  SIconButton,
  SPrimaryButton,
  SSecondaryButton,
} from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import {
  PLAYLIST_DRAWER_WIDTH,
  PlayerPlaylistDrawer,
} from "./PlayerPlaylistDrawer";
import { PlayerSeekBar } from "./PlayerSeekBar";
import {
  PLAYBACK_RATES,
  PlayerSpeedPopover,
  PlayerTrackPopover,
} from "./PlayerTrackPopovers";

export { PLAYBACK_RATES };

export interface HudFeedback {
  icon: SGlyphName;
  label: string;
}

export interface PlayerOverlaysProps {
  visible: boolean;
  title: string;
  subtitleText?: string;
  playing: boolean;
  buffering: boolean;
  loadingStream: boolean;
  error: string | null;
  position: number;
  duration: number;
  buffered: number;
  volume: number;
  muted: boolean;
  rate: number;
  fullscreen: boolean;
  hud: HudFeedback | null;
  playlist: readonly DriveItem[];
  currentVideoId: string;
  playlistOpen: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  subtitleGroups: SubtitleChoiceGroups;
  selectedSubtitleId: string;
  audioChoices: readonly AudioChoice[];
  selectedAudioId: string;
  speedOpen: boolean;
  tracksOpen: boolean;
  onSpeedOpenChange: (open: boolean) => void;
  onTracksOpenChange: (open: boolean) => void;
  onHoverBarChange: (hovering: boolean) => void;
  onScrubbingChange?: (scrubbing: boolean) => void;
  onBack: () => void;
  onRetry: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (seconds: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onRateChange: (rate: number) => void;
  onSelectSubtitle: (choice: SubtitleChoice) => void;
  onSelectAudio: (choice: AudioChoice) => void;
  onToggleFullscreen: () => void;
  onTogglePlaylist: () => void;
  onSelectPlaylistItem: (item: DriveItem) => void;
  onOpenSubtitleStyle: () => void;
  onHideControls?: () => void;
}

export function PlayerOverlays(props: PlayerOverlaysProps) {
  const scrubPreview = signal<number | null>(null);
  const hasPlaylist = () => props.playlist.length > 1;
  const rightInset = () => (props.playlistOpen && hasPlaylist() ? PLAYLIST_DRAWER_WIDTH : 0);
  const displayPosition = () => scrubPreview() ?? props.position;

  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 10,
        pointerEvents: "box-none",
      }}
    >
      {/* Top Translucent Gradient Bar */}
      <View
        onMouseEnter={() => {
          if (props.visible) props.onHoverBarChange(true);
        }}
        onMouseLeave={() => props.onHoverBarChange(false)}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: rightInset(),
          paddingHorizontal: 18,
          paddingTop: 14,
          paddingBottom: 28,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          backgroundImage:
            "linear-gradient(180deg, rgba(11,11,15,0.88) 0%, rgba(11,11,15,0.44) 64%, rgba(11,11,15,0) 100%)",
          zIndex: 15,
          opacity: props.visible ? 1 : 0,
          transform: props.visible ? "translateY(0px)" : "translateY(-10px)",
          pointerEvents: props.visible ? "auto" : "none",
          transitionProperty: "opacity, transform",
          transitionDuration: 220,
          transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              flex: 1,
              minWidth: 0,
            }}
          >
            {/* Show back button and full title in fullscreen (when DesktopTitleBar is hidden) */}
            <If when={props.fullscreen}>
              <SIconButton
                icon="arrowLeft"
                label={t("player.backToLibrary")}
                dark
                size={34}
                iconSize={16}
                onPress={props.onBack}
              />
            </If>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <If when={props.fullscreen}>
                <Text
                  style={{
                    fontSize: 14.5,
                    fontWeight: "600",
                    color: "#FFFFFF",
                    numberOfLines: 1,
                    textOverflow: "ellipsis",
                    userSelect: "none",
                  }}
                >
                  {props.title}
                </Text>
              </If>
              <If when={props.subtitleText}>
                {(sub) => (
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "500",
                      color: "rgba(255, 255, 255, 0.72)",
                      fontVariant: ["tabular-nums"],
                      numberOfLines: 1,
                      textOverflow: "ellipsis",
                      userSelect: "none",
                    }}
                  >
                    {sub()}
                  </Text>
                )}
              </If>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <If when={props.onHideControls}>
              <SIconButton
                icon="eyeSlash"
                label={t("player.hideControls")}
                dark
                size={32}
                iconSize={15}
                onPress={() => props.onHideControls?.()}
              />
            </If>
            <SIconButton
              icon="sliders"
              label={t("player.subtitleAppearance")}
              dark
              size={32}
              iconSize={15}
              onPress={props.onOpenSubtitleStyle}
            />
            <If when={hasPlaylist()}>
              <View
                role="button"
                accessibilityLabel={t("player.togglePlaylist")}
                onPress={props.onTogglePlaylist}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  height: 32,
                  paddingHorizontal: 10,
                  borderRadius: SRadii.sm,
                  backgroundColor: props.playlistOpen
                    ? "rgba(91, 135, 235, 0.34)"
                    : "rgba(255, 255, 255, 0.10)",
                  borderWidth: SHair.thin,
                  borderColor: props.playlistOpen
                    ? "rgba(91, 135, 235, 0.65)"
                    : "rgba(255, 255, 255, 0.12)",
                  cursor: "pointer",
                }}
                hoverStyle={{
                  backgroundColor: props.playlistOpen
                    ? "rgba(91, 135, 235, 0.42)"
                    : "rgba(255, 255, 255, 0.18)",
                }}
              >
                <SGlyph name="playlist" size={14} color="#FFFFFF" />
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: "600",
                    color: "#FFFFFF",
                    fontVariant: ["tabular-nums"],
                    userSelect: "none",
                  }}
                >
                  {props.playlist.length}
                </Text>
              </View>
            </If>
          </View>
        </View>

      {/* Center Buffering Indicator */}
      <If when={(props.buffering || props.loadingStream) && !props.error}>
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            right: rightInset(),
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 12,
          }}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderRadius: SRadii.pill,
              backgroundColor: "rgba(14, 14, 18, 0.84)",
              borderWidth: SHair.base,
              borderColor: "rgba(255, 255, 255, 0.14)",
            }}
          >
            <SGlyph name="loading" size={16} color={palette().accent} spin />
            <Text
              style={{
                fontSize: 13,
                fontWeight: "500",
                color: "#FFFFFF",
                userSelect: "none",
              }}
            >
              {props.loadingStream
                ? t("player.preparingStream")
                : t("player.buffering")}
            </Text>
          </View>
        </View>
      </If>

      {/* Upper-Center Transient HUD Capsule (never collides with center buffering pill) */}
      <If when={props.error ? null : props.hud}>
        {(hud) => (
          <View
            style={{
              position: "absolute",
              top: 52,
              left: 0,
              right: rightInset(),
              alignItems: "center",
              pointerEvents: "none",
              zIndex: 18,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 9,
                paddingHorizontal: 18,
                paddingVertical: 10,
                borderRadius: SRadii.pill,
                backgroundColor: "rgba(14, 14, 18, 0.86)",
                borderWidth: SHair.base,
                borderColor: "rgba(255, 255, 255, 0.16)",
                boxShadow: "0 8px 24px rgba(0, 0, 0, 0.45)",
              }}
            >
              <SGlyph name={hud().icon} size={16} color="#FFFFFF" />
              <Text
                style={{
                  fontSize: 13.5,
                  fontWeight: "600",
                  color: "#FFFFFF",
                  fontVariant: ["tabular-nums"],
                  userSelect: "none",
                }}
              >
                {hud().label}
              </Text>
            </View>
          </View>
        )}
      </If>

      {/* Center Error Overlay */}
      <If when={props.error}>
        {(err) => (
          <View
            style={{
              position: "absolute",
              top: 0,
              bottom: 0,
              left: 0,
              right: rightInset(),
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: "rgba(11, 11, 15, 0.78)",
              padding: 24,
              zIndex: 20,
            }}
          >
            <View
              style={{
                width: 420,
                maxWidth: "100%",
                padding: 22,
                borderRadius: SRadii.xl,
                backgroundColor: "rgba(24, 24, 30, 0.96)",
                borderWidth: SHair.base,
                borderColor: "rgba(255, 255, 255, 0.14)",
                alignItems: "center",
                gap: 12,
              }}
            >
              <SGlyph name="warningCircle" size={28} color="#E5645A" />
              <Text
                style={{
                  fontSize: 15,
                  fontWeight: "600",
                  color: "#FFFFFF",
                  textAlign: "center",
                }}
              >
                {t("player.playbackFailed")}
              </Text>
              <Text
                style={{
                  fontSize: 12.5,
                  lineHeight: 19,
                  color: "rgba(255, 255, 255, 0.72)",
                  textAlign: "center",
                }}
              >
                {err()}
              </Text>
              <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
                <SPrimaryButton
                  label={t("common.retry")}
                  icon="refresh"
                  compact
                  onPress={props.onRetry}
                />
                <SSecondaryButton
                  label={t("common.back")}
                  compact
                  dark
                  onPress={props.onBack}
                />
              </View>
            </View>
          </View>
        )}
      </If>

      {/* Bottom Floating Native Liquid Glass Controls Dock */}
      <View
        onMouseEnter={() => {
          if (props.visible) props.onHoverBarChange(true);
        }}
        onMouseLeave={() => props.onHoverBarChange(false)}
        style={{
          position: "absolute",
          left: 16,
          right: rightInset() + 16,
          bottom: 16,
          borderRadius: 22,
          borderCurve: "continuous",
          glassEffect: "regular interactive",
          glassTintColor: "rgba(18, 20, 28, 0.62)",
          backgroundColor: "rgba(18, 20, 28, 0.62)",
          boxShadow:
            "0 0 0 0.7px rgba(0, 0, 0, 0.45), inset 0 1px 0.6px rgba(255, 255, 255, 0.24), inset 0 -0.8px 0.6px rgba(255, 255, 255, 0.08), 0 14px 36px rgba(0, 0, 0, 0.48)",
          paddingHorizontal: 18,
          paddingTop: 28,
          paddingBottom: 14,
          gap: 8,
          backgroundImage:
            "linear-gradient(0deg, rgba(11,11,15,0.94) 0%, rgba(11,11,15,0.68) 62%, rgba(11,11,15,0) 100%)",
          zIndex: 15,
          opacity: props.visible ? 1 : 0,
          transform: props.visible ? "translateY(0px)" : "translateY(14px)",
          pointerEvents: props.visible ? "auto" : "none",
          transitionProperty: "opacity, transform",
          transitionDuration: 220,
          transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
        }}
      >
          <PlayerSeekBar
            position={props.position}
            duration={props.duration}
            buffered={props.buffered}
            onSeek={props.onSeek}
            onScrubbingChange={props.onScrubbingChange}
            onScrubPreview={(sec) => scrubPreview.set(sec)}
          />

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
            }}
          >
            {/* Left Transport + Volume + Time */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <If when={hasPlaylist()}>
                <SIconButton
                  icon="skipPrevious"
                  label={t("player.previousVideo")}
                  dark
                  size={32}
                  iconSize={15}
                  disabled={!props.hasPrev}
                  onPress={props.onPrev}
                />
              </If>
              <View
                role="button"
                accessibilityLabel={
                  props.playing ? t("player.pause") : t("player.play")
                }
                onPress={props.onTogglePlay}
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "rgba(255, 255, 255, 0.14)",
                  borderWidth: SHair.thin,
                  borderColor: "rgba(255, 255, 255, 0.18)",
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: "rgba(255, 255, 255, 0.22)" }}
              >
                <SGlyph
                  name={props.playing ? "pause" : "play"}
                  size={16}
                  color="#FFFFFF"
                />
              </View>
              <If when={hasPlaylist()}>
                <SIconButton
                  icon="skipNext"
                  label={t("player.nextVideo")}
                  dark
                  size={32}
                  iconSize={15}
                  disabled={!props.hasNext}
                  onPress={props.onNext}
                />
              </If>

              {/* Inline Volume */}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  marginLeft: 6,
                }}
              >
                <SIconButton
                  icon={props.muted || props.volume <= 0 ? "mute" : "volume"}
                  label={props.muted ? t("player.unmute") : t("player.mute")}
                  dark
                  size={30}
                  iconSize={15}
                  onPress={props.onToggleMute}
                />
                <Slider
                  value={props.muted ? 0 : props.volume}
                  min={0}
                  max={100}
                  step={1}
                  accessibilityLabel={t("player.volume")}
                  onChange={(e) => {
                    const val = Array.isArray(e.value) ? e.value[0] : e.value;
                    props.onVolumeChange(Math.round(val));
                  }}
                  style={{ width: 78 }}
                  trackStyle={{
                    height: 22,
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                  indicatorStyle={{
                    height: 3.5,
                    borderRadius: 2,
                    backgroundColor: "rgba(255, 255, 255, 0.24)",
                  }}
                  rangeStyle={{
                    height: 3.5,
                    borderRadius: 2,
                    backgroundColor: "#FFFFFF",
                  }}
                  thumbStyle={{
                    width: 11,
                    height: 11,
                    borderRadius: 6,
                    backgroundColor: "#FFFFFF",
                  }}
                />
              </View>

              <Text
                style={{
                  marginLeft: 8,
                  fontSize: 12.5,
                  fontWeight: "500",
                  color: "rgba(255, 255, 255, 0.88)",
                  fontVariant: ["tabular-nums"],
                  userSelect: "none",
                }}
              >
                {`${formatDuration(Math.floor(displayPosition()))} / ${formatDuration(Math.floor(props.duration))}`}
              </Text>
            </View>

            {/* Right Popovers + Fullscreen */}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <PlayerSpeedPopover
                open={props.speedOpen}
                rate={props.rate}
                onOpenChange={props.onSpeedOpenChange}
                onRateChange={props.onRateChange}
              />
              <PlayerTrackPopover
                open={props.tracksOpen}
                subtitleGroups={props.subtitleGroups}
                selectedSubtitleId={props.selectedSubtitleId}
                audioChoices={props.audioChoices}
                selectedAudioId={props.selectedAudioId}
                onOpenChange={props.onTracksOpenChange}
                onSelectSubtitle={props.onSelectSubtitle}
                onSelectAudio={props.onSelectAudio}
                onOpenSubtitleStyle={props.onOpenSubtitleStyle}
              />
              <SIconButton
                icon={props.fullscreen ? "fullscreenExit" : "fullscreen"}
                label={
                  props.fullscreen
                    ? t("player.exitFullscreen")
                    : t("player.fullscreen")
                }
                dark
                size={32}
                iconSize={15}
                onPress={props.onToggleFullscreen}
              />
            </View>
          </View>
        </View>

      {/* Right-Side 300px Playlist Drawer */}
      <If when={props.playlistOpen && hasPlaylist()}>
        <PlayerPlaylistDrawer
          items={props.playlist}
          currentId={props.currentVideoId}
          onSelect={props.onSelectPlaylistItem}
          onClose={props.onTogglePlaylist}
        />
      </If>
    </View>
  );
}
