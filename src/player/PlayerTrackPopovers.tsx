/**
 * [INPUT]: depends on View, Text, Scroll from nsh; depends on Popover from nsh/base; depends on localizeSubtitleChoiceLabel, localizeSubtitleGroupLabel, t from ../i18n; depends on AudioChoice, SubtitleChoice, SubtitleChoiceGroups from ../models/subtitle; depends on palette, SRadii, SHair from ../theme/smartisan; depends on SGlyph from ../components/
 * [OUTPUT]: exports PlayerSpeedPopover, PlayerTrackPopover, and PLAYBACK_RATES constant
 * [POS]: dark translucent (no backdropFilter) speed and audio/subtitle popovers in src/player/, mounted in PlayerOverlays bottom bar
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View } from "nsh";
import { Popover } from "nsh/base";
import {
  localizeSubtitleChoiceLabel,
  localizeSubtitleGroupLabel,
  t,
} from "../i18n";
import type {
  AudioChoice,
  SubtitleChoice,
  SubtitleChoiceGroups,
} from "../models/subtitle";
import { SHair, SRadii, palette } from "../theme/smartisan";
import { SGlyph } from "../components/SGlyph";

export const PLAYBACK_RATES = [
  0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0,
] as const;

const POPOVER_SURFACE_STYLE = {
  backgroundColor: "rgba(20, 20, 26, 0.96)",
  borderWidth: SHair.base,
  borderColor: "rgba(255, 255, 255, 0.14)",
  borderRadius: SRadii.lg,
  boxShadow: "0 14px 36px rgba(0, 0, 0, 0.52)",
  padding: 6,
} as const;

function PopoverOptionRow(props: {
  label: string;
  badge?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <View
      role="menuitem"
      onPress={props.onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        paddingHorizontal: 10,
        paddingVertical: 7,
        borderRadius: SRadii.sm,
        backgroundColor: props.selected
          ? "rgba(91, 135, 235, 0.24)"
          : "transparent",
        cursor: "pointer",
      }}
      hoverStyle={{
        backgroundColor: props.selected
          ? "rgba(91, 135, 235, 0.30)"
          : "rgba(255, 255, 255, 0.08)",
      }}
    >
      <Text
        style={{
          flex: 1,
          fontSize: 12.5,
          fontWeight: props.selected ? "600" : "400",
          color: props.selected ? "#FFFFFF" : "rgba(255, 255, 255, 0.84)",
          numberOfLines: 1,
          textOverflow: "ellipsis",
          userSelect: "none",
        }}
      >
        {props.label}
      </Text>
      <If when={props.badge}>
        {(b) => (
          <View
            style={{
              paddingHorizontal: 5,
              paddingVertical: 1,
              borderRadius: 3,
              backgroundColor: "rgba(255, 255, 255, 0.12)",
            }}
          >
            <Text
              style={{
                fontSize: 10,
                fontWeight: "600",
                color: "rgba(255, 255, 255, 0.72)",
                userSelect: "none",
              }}
            >
              {b()}
            </Text>
          </View>
        )}
      </If>
      <If when={props.selected}>
        <SGlyph name="check" size={12} color={palette().accent} />
      </If>
    </View>
  );
}

function PopoverGroupHeading(props: { title: string }) {
  return (
    <Text
      style={{
        fontSize: 10.5,
        fontWeight: "600",
        letterSpacing: 0.6,
        textTransform: "uppercase",
        color: "rgba(255, 255, 255, 0.48)",
        paddingHorizontal: 10,
        paddingTop: 8,
        paddingBottom: 4,
        userSelect: "none",
      }}
    >
      {props.title}
    </Text>
  );
}

// ============================================================================
// Speed Popover (0.25x .. 2.0x)
// ============================================================================

export interface PlayerSpeedPopoverProps {
  open: boolean;
  rate: number;
  onOpenChange: (open: boolean) => void;
  onRateChange: (rate: number) => void;
}

export function PlayerSpeedPopover(props: PlayerSpeedPopoverProps) {
  return (
    <Popover
      open={props.open}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      closeOnEscape={false}
      placement="top"
      align="end"
      offset={10}
      popupStyle={[POPOVER_SURFACE_STYLE, { width: 136 }]}
      trigger={
        <View
          role="button"
          accessibilityLabel={t("player.playbackSpeed")}
          style={{
            height: 32,
            paddingHorizontal: 10,
            borderRadius: SRadii.sm,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
            backgroundColor: props.open
              ? "rgba(91, 135, 235, 0.32)"
              : "rgba(255, 255, 255, 0.08)",
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: "rgba(255, 255, 255, 0.16)" }}
        >
          <SGlyph name="speed" size={13} color="rgba(255,255,255,0.86)" />
          <Text
            style={{
              fontSize: 12,
              fontWeight: "600",
              color: "#FFFFFF",
              fontVariant: ["tabular-nums"],
              userSelect: "none",
            }}
          >
            {`${props.rate}x`}
          </Text>
        </View>
      }
    >
      <View style={{ gap: 2 }}>
        <PopoverGroupHeading title={t("player.playbackSpeed")} />
        <Each of={PLAYBACK_RATES} key={(r) => r}>
          {(r) => (
            <PopoverOptionRow
              label={r() === 1 ? t("player.speedNormal") : `${r()}x`}
              selected={Math.abs(props.rate - r()) < 0.01}
              onPress={() => {
                props.onRateChange(r());
                props.onOpenChange(false);
              }}
            />
          )}
        </Each>
      </View>
    </Popover>
  );
}

// ============================================================================
// Subtitles & Audio Track Popover
// ============================================================================

export interface PlayerTrackPopoverProps {
  open: boolean;
  subtitleGroups: SubtitleChoiceGroups;
  selectedSubtitleId: string;
  audioChoices: readonly AudioChoice[];
  selectedAudioId: string;
  onOpenChange: (open: boolean) => void;
  onSelectSubtitle: (choice: SubtitleChoice) => void;
  onSelectAudio: (choice: AudioChoice) => void;
  onOpenSubtitleStyle: () => void;
}

export function PlayerTrackPopover(props: PlayerTrackPopoverProps) {
  const trackLabel = () => {
    const all = props.subtitleGroups.groups.flatMap((g) => g.choices);
    const active = all.find((c) => c.id === props.selectedSubtitleId);
    if (!active || active.kind === "off") return t("player.subButtonShort");
    if (active.kind === "auto") return t("player.subButtonAuto");
    return active.kind === "external" ? "EXT" : "CC";
  };

  return (
    <Popover
      open={props.open}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      closeOnEscape={false}
      placement="top"
      align="end"
      offset={10}
      popupStyle={[POPOVER_SURFACE_STYLE, { width: 276, maxHeight: 380 }]}
      trigger={
        <View
          role="button"
          accessibilityLabel={t("player.subtitlesAndAudio")}
          style={{
            height: 32,
            paddingHorizontal: 10,
            borderRadius: SRadii.sm,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 5,
            backgroundColor: props.open
              ? "rgba(91, 135, 235, 0.32)"
              : props.selectedSubtitleId !== "off"
                ? "rgba(91, 135, 235, 0.22)"
                : "rgba(255, 255, 255, 0.08)",
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: "rgba(255, 255, 255, 0.16)" }}
        >
          <SGlyph name="subtitles" size={14} color="#FFFFFF" />
          <Text
            style={{
              fontSize: 12,
              fontWeight: "600",
              color: "#FFFFFF",
              userSelect: "none",
            }}
          >
            {trackLabel()}
          </Text>
          <If when={props.audioChoices.length > 1}>
            <SGlyph name="headphones" size={12} color="rgba(255, 255, 255, 0.78)" />
          </If>
        </View>
      }
    >
      <Scroll
        style={{ maxHeight: 356 }}
        contentStyle={{ gap: 2, paddingBottom: 4 }}
      >
        <Each of={props.subtitleGroups.groups} key={(g) => g.label}>
          {(group) => (
            <View style={{ gap: 2 }}>
              <PopoverGroupHeading
                title={localizeSubtitleGroupLabel(group().label)}
              />
              <Each of={group().choices} key={(c) => c.id}>
                {(choice) => (
                  <PopoverOptionRow
                    label={localizeSubtitleChoiceLabel(choice())}
                    badge={
                      choice().kind === "external"
                        ? "EXT"
                        : choice().kind === "auto"
                          ? t("player.subButtonAuto")
                          : undefined
                    }
                    selected={props.selectedSubtitleId === choice().id}
                    onPress={() => {
                      props.onSelectSubtitle(choice());
                      props.onOpenChange(false);
                    }}
                  />
                )}
              </Each>
            </View>
          )}
        </Each>

        <If when={props.audioChoices.length > 0}>
          <View
            style={{
              height: 1,
              backgroundColor: "rgba(255, 255, 255, 0.10)",
              marginVertical: 6,
              marginHorizontal: 8,
            }}
          />
          <PopoverGroupHeading title={t("player.audioTracks")} />
          <Each of={props.audioChoices} key={(a) => a.id}>
            {(audio) => (
              <PopoverOptionRow
                label={audio().label}
                badge={audio().detail}
                selected={props.selectedAudioId === audio().id}
                onPress={() => {
                  props.onSelectAudio(audio());
                  props.onOpenChange(false);
                }}
              />
            )}
          </Each>
        </If>

        <View
          style={{
            height: 1,
            backgroundColor: "rgba(255, 255, 255, 0.10)",
            marginVertical: 6,
            marginHorizontal: 8,
          }}
        />
        <View
          role="menuitem"
          onPress={() => {
            props.onOpenChange(false);
            props.onOpenSubtitleStyle();
          }}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 10,
            paddingVertical: 8,
            borderRadius: SRadii.sm,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: "rgba(255, 255, 255, 0.08)" }}
        >
          <SGlyph name="sliders" size={13} color={palette().accent} />
          <Text
            style={{
              fontSize: 12.5,
              fontWeight: "500",
              color: "#FFFFFF",
              userSelect: "none",
            }}
          >
            {t("player.subtitleAppearanceEllipsis")}
          </Text>
        </View>
      </Scroll>
    </Popover>
  );
}
