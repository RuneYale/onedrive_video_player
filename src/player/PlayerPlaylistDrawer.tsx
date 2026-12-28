/**
 * [INPUT]: depends on View, Text, Scroll from nsh; depends on t from ../i18n; depends on DriveItem from ../models/drive; depends on playbackStore from ../stores/playbackStore; depends on palette, SRadii, SHair from ../theme/smartisan; depends on SGlyph, SIconButton from ../components/
 * [OUTPUT]: exports PlayerPlaylistDrawer and PLAYLIST_DRAWER_WIDTH constant (300px)
 * [POS]: right-docked 300px playlist side drawer in src/player/, composed into PlayerOverlays without backdropFilter
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View } from "nsh";
import { t } from "../i18n";
import type { DriveItem } from "../models/drive";
import { playbackStore } from "../stores/playbackStore";
import { SHair, SRadii, palette } from "../theme/smartisan";
import { SIconButton } from "../components/SControls";
import { SGlyph } from "../components/SGlyph";

export const PLAYLIST_DRAWER_WIDTH = 300;

export interface PlayerPlaylistDrawerProps {
  items: readonly DriveItem[];
  currentId: string;
  onSelect: (item: DriveItem) => void;
  onClose: () => void;
}

export function PlayerPlaylistDrawer(props: PlayerPlaylistDrawerProps) {
  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        width: PLAYLIST_DRAWER_WIDTH,
        backgroundColor: "rgba(16, 16, 22, 0.96)",
        borderLeftWidth: SHair.base,
        borderLeftColor: "rgba(255, 255, 255, 0.10)",
        zIndex: 25,
      }}
    >
      {/* Header */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingHorizontal: 14,
          paddingVertical: 12,
          borderBottomWidth: SHair.base,
          borderBottomColor: "rgba(255, 255, 255, 0.08)",
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <SGlyph name="playlist" size={15} color={palette().accent} />
          <Text
            style={{
              fontSize: 13.5,
              fontWeight: "600",
              color: "#FFFFFF",
              userSelect: "none",
            }}
          >
            {t("player.playlist")}
          </Text>
          <View
            style={{
              paddingHorizontal: 6,
              paddingVertical: 1,
              borderRadius: SRadii.pill,
              backgroundColor: "rgba(255, 255, 255, 0.12)",
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: "rgba(255, 255, 255, 0.78)",
                fontVariant: ["tabular-nums"],
                userSelect: "none",
              }}
            >
              {props.items.length}
            </Text>
          </View>
        </View>
        <SIconButton
          icon="close"
          label={t("player.closePlaylist")}
          dark
          size={26}
          onPress={props.onClose}
        />
      </View>

      {/* Episode List */}
      <Scroll style={{ flex: 1 }} contentStyle={{ padding: 8, gap: 4 }}>
        <Each of={props.items} key={(item) => item.id}>
          {(item, index) => {
            const active = () => item().id === props.currentId;
            const prog = () => playbackStore.getProgress(item().id);
            const ratio = () => {
              const p = prog();
              if (!p || p.duration <= 0) return 0;
              return Math.max(0, Math.min(1, p.position / p.duration));
            };

            return (
              <View
                role="button"
                onPress={() => props.onSelect(item())}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 9,
                  borderRadius: SRadii.md,
                  backgroundColor: active()
                    ? "rgba(91, 135, 235, 0.22)"
                    : "transparent",
                  borderWidth: SHair.thin,
                  borderColor: active()
                    ? "rgba(91, 135, 235, 0.45)"
                    : "transparent",
                  gap: 6,
                  cursor: "pointer",
                }}
                hoverStyle={{
                  backgroundColor: active()
                    ? "rgba(91, 135, 235, 0.28)"
                    : "rgba(255, 255, 255, 0.08)",
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View
                    style={{
                      width: 20,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <If
                      when={active()}
                      else={
                        <Text
                          style={{
                            fontSize: 11.5,
                            color: "rgba(255, 255, 255, 0.45)",
                            fontVariant: ["tabular-nums"],
                            userSelect: "none",
                          }}
                        >
                          {index() + 1}
                        </Text>
                      }
                    >
                      <SGlyph name="play" size={11} color={palette().accent} />
                    </If>
                  </View>
                  <Text
                    style={{
                      flex: 1,
                      fontSize: 12.5,
                      fontWeight: active() ? "600" : "400",
                      color: active() ? "#FFFFFF" : "rgba(255, 255, 255, 0.84)",
                      numberOfLines: 2,
                      textOverflow: "ellipsis",
                      userSelect: "none",
                    }}
                  >
                    {item().name}
                  </Text>
                </View>

                <If when={ratio() > 0.01}>
                  <View
                    style={{
                      height: 3,
                      borderRadius: 1.5,
                      backgroundColor: "rgba(255, 255, 255, 0.14)",
                      overflow: "hidden",
                      marginLeft: 28,
                    }}
                  >
                    <View
                      style={{
                        height: 3,
                        width: `${Math.round(ratio() * 100)}%`,
                        backgroundColor: palette().accent,
                      }}
                    />
                  </View>
                </If>
              </View>
            );
          }}
        </Each>
      </Scroll>
    </View>
  );
}
