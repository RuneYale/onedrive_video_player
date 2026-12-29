/**
 * [INPUT]: depends on mount, View, Text, linkedSignal, cleanup from nsh; depends on Window from nsh/desktop; depends on t from ./src/i18n; depends on ensureGlyphFont from ./src/theme/glyphs; depends on palette, SHair, SRadii from ./src/theme/smartisan; depends on authStore, driveStore, folderStore, playbackStore, subtitleStyleStore, desktopUiStore, localeStore from ./src/stores/; depends on DesktopTitleBar, SGlyph, ToastHost from ./src/components/; depends on DesktopShell, LoginPage, PlayerPage from ./src/pages/
 * [OUTPUT]: mounts the root OneDrive Video Player Windows desktop Window with font bootstrap, store initialization, auth/player routing, and global ToastHost
 * [POS]: NSH application entry point (nsh.json "entry")
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, cleanup, linkedSignal, mount } from "nsh";
import { Window } from "nsh/desktop";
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

// ============================================================================
// Startup Boot Screen
// ============================================================================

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

// ============================================================================
// Root Application Router
// ============================================================================

function App() {
  // Automatically resets to null whenever authStore.phase() changes (sign-out or session expiry)
  // without writing a signal inside an effect.
  const activePlayer = linkedSignal<PlayerLaunchRequest | null>(() => {
    void authStore.phase();
    return null;
  });

  // Flush any debounced subtitle style edits when the root App unmounts
  cleanup(() => {
    void subtitleStyleStore.flush();
  });

  // Register SmartisanGlyphs font and hydrate all stores on startup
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

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: palette().page,
      }}
    >
      <If
        when={authStore.phase() === "checking"}
        else={
          <If
            when={authStore.phase() === "signedIn"}
            else={<LoginPage />}
          >
            <If
              when={activePlayer()}
              else={
                <DesktopShell
                  onOpenPlayer={(req) => activePlayer.set(req)}
                />
              }
            >
              {(req) => (
                <PlayerPage
                  initialVideo={req().video}
                  playlist={req().playlist}
                  allFolderItems={req().allFolderItems}
                  startFromBeginning={req().startFromBeginning}
                  onClose={() => activePlayer.set(null)}
                />
              )}
            </If>
          </If>
        }
      >
        <CheckingSplash />
      </If>

      <ToastHost />
    </View>
  );
}

mount(() => (
  <Window
    id="main"
    title={t("app.name")}
    titleBar={{ style: "hidden", height: 36, controls: "app" }}
    defaultSize={{ width: 1240, height: 800 }}
    minSize={{ width: 920, height: 600 }}
    restoreBounds={true}
  >
    {() => <App />}
  </Window>
));
