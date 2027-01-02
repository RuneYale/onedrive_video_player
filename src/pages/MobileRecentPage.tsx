/**
 * [INPUT]: depends on View, Text, Scroll, signal from nsh; depends on AlertDialog from nsh/base; depends on Haptics from nsh/mobile; depends on ActionSheet, Button, EmptyState from ely/shadcn; depends on formatRelativeTimeLocalized, t from ../i18n; depends on RecentPlayItem, getProgressFraction from ../models/playback; depends on playbackStore from ../stores/; depends on formatDuration from ../utils/format; depends on uiColors from ../theme/shadcn; depends on VideoRowCard, toastStore from ../components/
 * [OUTPUT]: exports MobileRecentPage ELY NSH Shadcn phone watch-history list with native ActionSheet actions
 * [POS]: mobile recent plays tab in src/pages/, mounted inside MobileShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Scroll, Text, View, signal } from "nsh";
import { AlertDialog } from "nsh/base";
import { Haptics } from "nsh/mobile";
import { ActionSheet, Button, EmptyState } from "ely/shadcn";
import { formatRelativeTimeLocalized, t } from "../i18n";
import { type RecentPlayItem, getProgressFraction } from "../models/playback";
import { playbackStore } from "../stores/playbackStore";
import { formatDuration } from "../utils/format";
import { tonal } from "../theme/liquidGlass";
import { VideoRowCard } from "../components/MediaCards";
import { toastStore } from "../components/SControls";

export interface MobileRecentPageProps {
  onPlayRecent: (item: RecentPlayItem, fromBeginning?: boolean) => void;
  onBrowse: () => void;
}

export function MobileRecentPage(props: MobileRecentPageProps) {
  const actionItem = signal<RecentPlayItem | null>(null);

  async function confirmClearAll() {
    Haptics.selection();
    const res = await AlertDialog.show({
      title: t("recent.clearAllConfirmTitle"),
      description: t("recent.clearAllConfirmDesc"),
      actions: [
        { id: "cancel", label: t("common.cancel"), role: "cancel" },
        { id: "clear", label: t("common.clearAll"), role: "destructive" },
      ],
    });
    if (res.action === "clear") {
      await playbackStore.clearAllProgress();
      toastStore.show(t("recent.toastHistoryCleared"));
    }
  }

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: tonal().page,
      }}
    >
      {/* Borderless Top App Bar */}
      <View
        style={{
          height: 56,
          paddingHorizontal: 18,
          backgroundColor: tonal().page,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text
          style={{
            fontSize: 20,
            fontWeight: "700",
            letterSpacing: -0.3,
            color: tonal().onSurface,
            userSelect: "none",
          }}
        >
          {t("recent.title")}
        </Text>

        <If when={playbackStore.recentItems().length > 0}>
          <Button
            label={t("common.clearAll")}
            variant="destructive"
            size="small"
            onPress={() => void confirmClearAll()}
          />
        </If>
      </View>

      <If
        when={playbackStore.recentItems().length > 0}
        else={
          <View
            style={{
              flex: 1,
              alignItems: "center",
              justifyContent: "center",
              padding: 24,
            }}
          >
            <EmptyState
              glyph="clock"
              title={t("recent.emptyNoHistoryTitle")}
              body={t("recent.emptyNoHistoryMessage")}
              action={t("recent.browseLibrary")}
              onAction={props.onBrowse}
            />
          </View>
        }
      >
        <Scroll style={{ flex: 1, width: "100%" }}>
          <View
            style={{
              paddingHorizontal: 16,
              paddingTop: 8,
              paddingBottom: 98,
              gap: 10,
            }}
          >
            <Each of={playbackStore.recentItems()} key={(item) => item.id}>
              {(item) => {
                const frac = () => getProgressFraction(item());
                return (
                  <VideoRowCard
                    title={item().name ?? item().id}
                    thumbnailUrl={item().thumbnailUrl}
                    progressFraction={frac()}
                    accentMeta={
                      item().duration > 0
                        ? `${formatDuration(item().position)} / ${formatDuration(item().duration)}`
                        : formatDuration(item().position)
                    }
                    secondaryMeta={formatRelativeTimeLocalized(item().updatedAt)}
                    onPress={() => {
                      Haptics.selection();
                      props.onPlayRecent(item(), false);
                    }}
                    onMorePress={() => {
                      Haptics.selection();
                      actionItem.set(item());
                    }}
                  />
                );
              }}
            </Each>
          </View>
        </Scroll>
      </If>

      {/* Native ELY NSH Shadcn ActionSheet */}
      <ActionSheet
        open={actionItem() !== null}
        title={actionItem()?.name ?? actionItem()?.id ?? ""}
        actions={[
          t("browser.resumePlayback"),
          t("browser.playFromBeginning"),
          t("recent.removeFromHistory"),
        ]}
        danger={t("recent.removeFromHistory")}
        cancel={t("common.cancel")}
        onSelect={(e) => {
          const target = actionItem();
          actionItem.set(null);
          if (!target) return;
          if (e.index === 0) {
            props.onPlayRecent(target, false);
          } else if (e.index === 1) {
            props.onPlayRecent(target, true);
          } else if (e.index === 2) {
            void playbackStore.clearProgress(target.id);
            toastStore.show(t("recent.toastRemoved"));
          }
        }}
        onCancel={() => actionItem.set(null)}
      />
    </View>
  );
}
