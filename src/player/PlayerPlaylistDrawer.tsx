/**
 * [INPUT]: depends on List, Text, View from nsh; depends on t from ../i18n; depends on DriveItem from ../models/drive; depends on playbackStore from ../stores/playbackStore; depends on palette, SRadii, SHair from ../theme/smartisan; depends on uiColors from ../theme/shadcn; depends on SGlyph, SIconButton from ../components/
 * [OUTPUT]: exports PlayerPlaylistDrawer and PLAYLIST_DRAWER_WIDTH constant (300px)
 * [POS]: right-docked 300px playlist side drawer in src/player/, composed into PlayerOverlays without backdropFilter
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { List, Text, View } from "nsh";
import { t } from "../i18n";
import type { DriveItem } from "../models/drive";
import { playbackStore } from "../stores/playbackStore";
import { SHair, SRadii, palette } from "../theme/smartisan";
import { uiColors } from "../theme/shadcn";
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
        backgroundColor: uiColors().stagePanel,
        borderLeftWidth: SHair.base,
        borderLeftColor: uiColors().stageBorder,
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
          borderBottomColor: uiColors().stageDivider,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <SGlyph name="playlist" size={15} color={palette().accent} />
          <Text
            style={{
              fontSize: 13.5,
              fontWeight: "600",
              color: uiColors().stageText,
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
              backgroundColor: uiColors().stagePill,
            }}
          >
            <Text
              style={{
                fontSize: 11,
                fontWeight: "600",
                color: uiColors().stageTextMuted,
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

      {/* Episode List (virtualized) */}
      <List
        each={props.items}
        keyExtractor={(item) => item.id}
        estimatedItemSize={54}
        testID="playlist-drawer-list"
        style={{ flex: 1 }}
        contentStyle={{ padding: 8, gap: 4 }}
      >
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
              testID={`playlist-item-${item().id}`}
              onPress={() => props.onSelect(item())}
              style={{
                paddingHorizontal: 10,
                paddingVertical: 9,
                borderRadius: SRadii.md,
                backgroundColor: active()
                  ? uiColors().stageAccentTint
                  : "transparent",
                borderWidth: SHair.thin,
                borderColor: active()
                  ? uiColors().stageAccentBorder
                  : "transparent",
                gap: 6,
                cursor: "pointer",
              }}
              hoverStyle={{
                backgroundColor: active()
                  ? uiColors().stageAccentTintHover
                  : uiColors().stageDivider,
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
                          color: uiColors().stageTextSubtle,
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
                    color: active() ? uiColors().stageText : uiColors().stageTextHigh,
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
                    backgroundColor: uiColors().stagePill,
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
      </List>
    </View>
  );
}
