/**
 * [INPUT]: depends on View, Text, Scroll from nsh; depends on t from ../i18n; depends on DriveItem from ../models/drive; depends on AudioChoice, SubtitleChoice, SubtitleChoiceGroups from ../models/subtitle; depends on SRadii, palette from ../theme/smartisan; depends on safeBottomInset from ../utils/platform; depends on PLAYBACK_RATES from ./PlayerOverlays
 * [OUTPUT]: exports MobileSheetKind and MobilePlayerSheets touch bottom-sheet selector (speed, subtitles/audio tracks, playlist)
 * [POS]: touch modal sheet component in src/player/, mounted by MobilePlayerPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View } from "nsh";
import { t } from "../i18n";
import type { DriveItem } from "../models/drive";
import type {
  AudioChoice,
  SubtitleChoice,
  SubtitleChoiceGroups,
} from "../models/subtitle";
import { SRadii, palette } from "../theme/smartisan";
import { safeBottomInset } from "../utils/platform";
import { PLAYBACK_RATES } from "./PlayerOverlays";

export type MobileSheetKind = "none" | "playlist" | "tracks" | "speed";

export interface MobilePlayerSheetsProps {
  kind: MobileSheetKind;
  rate: number;
  playlist: DriveItem[];
  currentVideoId: string;
  currentIndex: number;
  subtitleGroups: SubtitleChoiceGroups;
  audioChoices: AudioChoice[];
  selectedSubtitleId: string;
  selectedAudioId: string;
  onClose: () => void;
  onSelectRate: (rate: number) => void;
  onSelectSubtitle: (choice: SubtitleChoice) => void;
  onSelectAudio: (choice: AudioChoice) => void;
  onSelectPlaylistIndex: (index: number) => void;
}

export function MobilePlayerSheets(props: MobilePlayerSheetsProps) {
  return (
    <If when={props.kind !== "none"}>
      <View
        onPress={props.onClose}
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: "rgba(0, 0, 0, 0.55)",
          justifyContent: "flex-end",
        }}
      >
        <View
          onPress={() => {}}
          style={{
            maxHeight: "65%",
            backgroundColor: "#181820",
            borderTopLeftRadius: SRadii.xl,
            borderTopRightRadius: SRadii.xl,
            paddingTop: 14,
            paddingBottom: safeBottomInset() + 14,
            paddingHorizontal: 16,
            gap: 10,
          }}
        >
          <If when={props.kind === "speed"}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: "#FFFFFF" }}>
              {t("player.playbackSpeed")}
            </Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Each of={PLAYBACK_RATES} key={(r) => String(r)}>
                {(r) => (
                  <View
                    onPress={() => props.onSelectRate(r())}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 8,
                      borderRadius: SRadii.md,
                      backgroundColor:
                        Math.abs(props.rate - r()) < 0.01
                          ? palette().accent
                          : "rgba(255, 255, 255, 0.1)",
                    }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: "600", color: "#FFFFFF" }}>
                      {`${r()}x`}
                    </Text>
                  </View>
                )}
              </Each>
            </View>
          </If>

          <If when={props.kind === "tracks"}>
            <Scroll style={{ maxHeight: 320 }}>
              <View style={{ gap: 10 }}>
                <Text style={{ fontSize: 13, fontWeight: "600", color: "rgba(255,255,255,0.7)" }}>
                  {t("player.subtitlesAndAudio")}
                </Text>
                <Each
                  of={[
                    ...props.subtitleGroups.state,
                    ...props.subtitleGroups.embedded,
                    ...props.subtitleGroups.external,
                  ]}
                  key={(c) => c.id}
                >
                  {(choice) => (
                    <View
                      onPress={() => props.onSelectSubtitle(choice())}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 10,
                        borderRadius: SRadii.md,
                        backgroundColor:
                          props.selectedSubtitleId === choice().id
                            ? palette().accent
                            : "rgba(255, 255, 255, 0.08)",
                      }}
                    >
                      <Text style={{ fontSize: 13, color: "#FFFFFF" }}>
                        {choice().label}
                      </Text>
                    </View>
                  )}
                </Each>

                <If when={props.audioChoices.length > 0}>
                  <Text
                    style={{
                      fontSize: 13,
                      fontWeight: "600",
                      color: "rgba(255,255,255,0.7)",
                      marginTop: 6,
                    }}
                  >
                    {t("player.audioTracks")}
                  </Text>
                  <Each of={props.audioChoices} key={(a) => a.id}>
                    {(choice) => (
                      <View
                        onPress={() => props.onSelectAudio(choice())}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                          borderRadius: SRadii.md,
                          backgroundColor:
                            props.selectedAudioId === choice().id
                              ? palette().accent
                              : "rgba(255, 255, 255, 0.08)",
                        }}
                      >
                        <Text style={{ fontSize: 13, color: "#FFFFFF" }}>
                          {choice().label}
                        </Text>
                      </View>
                    )}
                  </Each>
                </If>
              </View>
            </Scroll>
          </If>

          <If when={props.kind === "playlist"}>
            <Text style={{ fontSize: 14, fontWeight: "600", color: "#FFFFFF" }}>
              {`${t("player.playlist")} (${props.currentIndex + 1}/${props.playlist.length})`}
            </Text>
            <Scroll style={{ maxHeight: 320 }}>
              <View style={{ gap: 6 }}>
                <Each of={props.playlist} key={(item) => item.id}>
                  {(item, idx) => {
                    const active = () => item().id === props.currentVideoId;
                    return (
                      <View
                        onPress={() => props.onSelectPlaylistIndex(idx())}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                          borderRadius: SRadii.md,
                          backgroundColor: active()
                            ? palette().accent
                            : "rgba(255, 255, 255, 0.08)",
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: active() ? "600" : "400",
                            color: "#FFFFFF",
                          }}
                        >
                          {item().name}
                        </Text>
                      </View>
                    );
                  }}
                </Each>
              </View>
            </Scroll>
          </If>
        </View>
      </View>
    </If>
  );
}
