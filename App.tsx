/**
 * [INPUT]: depends on mount, View, Text, linkedSignal, cleanup from nsh; depends on Window, WindowRef from nsh/desktop; depends on t from ./src/i18n; depends on ensureGlyphFont from ./src/theme/glyphs; depends on palette, SHair, SRadii from ./src/theme/smartisan; depends on authStore, driveStore, folderStore, playbackStore, subtitleStyleStore, desktopUiStore, localeStore from ./src/stores/; depends on DesktopTitleBar, SGlyph, ToastHost from ./src/components/; depends on DesktopShell, LoginPage, PlayerPage from ./src/pages/
 * [OUTPUT]: mounts the multi-window OneDrive Video Player desktop application (main library window + up to 3 simultaneous standalone player windows)
 * [POS]: NSH application entry point (nsh.json "entry")
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, cleanup, linkedSignal, mount } from "nsh";
import { Window, type WindowRef } from "nsh/desktop";
import { t } from "./src/i18n";
import { DesktopTitleBar } from "./src/components/DesktopTitleBar";
import { ToastHost } from "./src/components/SControls";
import { SGlyph } from "./src/components/SGlyph";
import { DesktopShell, type PlayerLaunchRequest } from "./src/pages/DesktopShell";
import { LoginPage } from "./src/pages/LoginPage";
import { PlayerPage } from "./src/pages/PlayerPage";
import { authStore } from "./src/stores/authStore";
import { desktopUiStore } from "./src/stores/desktopUiStore";
import { driveStore } from "./src/stores/driveStore";
import { folderStore } from "./src/stores/folderStore";
import { localeStore } from "./src/stores/localeStore";
import { playbackStore } from "./src/stores/playbackStore";
import { subtitleStyleStore } from "./src/stores/subtitleStyleStore";
import { ensureGlyphFont } from "./src/theme/glyphs";
import { SHair, SRadii, palette } from "./src/theme/smartisan";

/**
 * Cap concurrent player windows at 3: each window owns an independent libmpv
 * hardware decoder, DirectComposition swapchain, and 10-worker HTTP Range proxy
 * (up to 192 MiB LRU cache), keeping OneDrive traffic below 429 burst limits.
 */
const MAX_PLAYER_WINDOWS = 3;

interface ActivePlayerSession extends PlayerLaunchRequest {
  windowId: string;
  launchId: number;
}

function CheckingSplash() {
  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: palette().page,
      }}
    >
      <DesktopTitleBar title={t("app.name")} />
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          gap: 14,
        }}
      >
        <View
          style={{
            width: 54,
            height: 54,
            borderRadius: SRadii.xl,
            backgroundColor: palette().accent,
            backgroundImage: palette().primaryGradient,
            borderWidth: SHair.base,
            borderColor: palette().accentBorder,
            boxShadow: palette().buttonShadow,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <SGlyph name="film" size={26} color="#FFFFFF" />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <SGlyph name="loading" size={14} color={palette().accent} spin />
          <Text
            style={{
              fontSize: 13.5,
              fontWeight: "500",
              color: palette().subtitle,
              userSelect: "none",
            }}
          >
            {t("app.restoringSession")}
          </Text>
        </View>
      </View>
    </View>
  );
}

function Root() {
  let nextWindowSeq = 0;
  let nextLaunchId = 0;
  const playerWindows = new Map<string, WindowRef>();

  // Closes all standalone player windows whenever authStore.phase() changes
  // (sign-out or session expiry) without writing a signal inside an effect.
  const playerSessions = linkedSignal<ActivePlayerSession[]>(() => {
    void authStore.phase();
    playerWindows.clear();
    return [];
  });

  cleanup(() => {
    void subtitleStyleStore.flush();
  });

  void ensureGlyphFont().catch(() => {});
  void Promise.allSettled([
    localeStore.load(),
    desktopUiStore.load(),
    subtitleStyleStore.load(),
    playbackStore.load(),
    folderStore.load(),
    driveStore.hydrateCache(),
    authStore.restore(),
  ]);

  function focusPlayerWindow(windowId: string) {
    const ref = playerWindows.get(windowId);
    if (!ref) return;
    ref.show();
    ref.focus();
  }

  function closePlayerWindow(windowId: string) {
    playerWindows.delete(windowId);
    playerSessions.set(playerSessions().filter((s) => s.windowId !== windowId));
  }

  function openPlayerWindow(req: PlayerLaunchRequest) {
    const current = playerSessions();
    const existing = current.find((s) => s.video.id === req.video.id);
    if (existing) {
      if (req.startFromBeginning) {
        nextLaunchId += 1;
        const updatedId = nextLaunchId;
        playerSessions.set(
          current.map((s) =>
            s.windowId === existing.windowId
              ? { ...req, windowId: s.windowId, launchId: updatedId }
              : s,
          ),
        );
      }
      focusPlayerWindow(existing.windowId);
      return;
    }

    nextLaunchId += 1;
    if (current.length < MAX_PLAYER_WINDOWS) {
      nextWindowSeq += 1;
      const windowId = `player-${nextWindowSeq}`;
      playerSessions.set([
        ...current,
        { ...req, windowId, launchId: nextLaunchId },
      ]);
      return;
    }

    // At window cap: reuse the oldest player window so playback starts immediately.
    const oldest = current[0];
    const reused: ActivePlayerSession = {
      ...req,
      windowId: oldest.windowId,
      launchId: nextLaunchId,
    };
    playerSessions.set([...current.slice(1), reused]);
    focusPlayerWindow(oldest.windowId);
  }

  function renderMainScreen() {
    const phase = authStore.phase();
    if (phase === "checking") {
      return <CheckingSplash />;
    }
    if (phase !== "signedIn") {
      return <LoginPage />;
    }
    return <DesktopShell onOpenPlayer={openPlayerWindow} />;
  }

  return (
    <>
      <Window
        id="main"
        title={t("app.name")}
        titleBar={{ style: "hidden", height: 38, controls: "app" }}
        defaultSize={{ width: 1240, height: 800 }}
        minSize={{ width: 920, height: 600 }}
        restoreBounds={true}
      >
        {() => (
          <View
            style={{
              flex: 1,
              width: "100%",
              height: "100%",
              backgroundColor: palette().page,
            }}
          >
            {renderMainScreen()}
            <ToastHost />
          </View>
        )}
      </Window>

      <Each of={playerSessions()} key={(s) => s.windowId}>
        {(session) => (
          <Window
            id={session().windowId}
            open={true}
            onOpenChange={(e) => {
              if (!e.open) closePlayerWindow(session().windowId);
            }}
            ref={(node) => {
              playerWindows.set(session().windowId, node);
            }}
            title={session().video.name}
            titleBar={{ style: "hidden", height: 38, controls: "app" }}
            defaultSize={{ width: 1120, height: 670 }}
            minSize={{ width: 640, height: 400 }}
            restoreBounds={session().windowId === "player-1"}
          >
            {() => (
              <PlayerPage
                launchId={session().launchId}
                initialVideo={session().video}
                playlist={session().playlist}
                allFolderItems={session().allFolderItems}
                startFromBeginning={session().startFromBeginning}
                onClose={() => closePlayerWindow(session().windowId)}
              />
            )}
          </Window>
        )}
      </Each>
    </>
  );
}

mount(() => <Root />);
