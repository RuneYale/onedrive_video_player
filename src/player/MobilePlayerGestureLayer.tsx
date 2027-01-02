/**
 * [INPUT]: depends on View, Text, signal, cleanup from nsh; depends on GestureResponderEvent from nsh; depends on Haptics from nsh/mobile; depends on SGlyphName from ../theme/glyphs; depends on SRadii, palette from ../theme/smartisan; depends on formatDuration from ../utils/format; depends on SGlyph from ../components/SGlyph
 * [OUTPUT]: exports MobilePlayerGestureLayer handling single/double tap, long-press 2x speed, horizontal seek, left-edge brightness, and right-edge volume gestures with live HUD
 * [POS]: touch gesture recognition and HUD overlay layer in src/player/, mounted inside MobilePlayerPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, cleanup, signal } from "nsh";
import type { GestureResponderEvent } from "nsh";
import { Haptics } from "nsh/mobile";
import type { SGlyphName } from "../theme/glyphs";
import { SRadii, palette } from "../theme/smartisan";
import { formatDuration } from "../utils/format";
import { SGlyph } from "../components/SGlyph";

const MOVE_THRESHOLD_PX = 14;
const EDGE_GUARD_PX = 22;
const DOUBLE_TAP_WINDOW_MS = 260;
const LONG_PRESS_MS = 450;
const DOUBLE_TAP_SEEK_SECONDS = 10;
const LONG_PRESS_RATE = 2.0;

type DragMode = "none" | "seek" | "brightness" | "volume";

interface GestureHudState {
  icon: SGlyphName;
  label: string;
  detail?: string;
  progress?: number; // 0..1 when showing brightness/volume bar
}

export interface MobilePlayerGestureLayerProps {
  locked: boolean;
  position: number;
  duration: number;
  volume: number; // 0..100
  brightness: number; // 0.05..1.0
  onToggleControls: () => void;
  onTogglePlayPause: () => void;
  onSeekRelative: (deltaSeconds: number) => void;
  onSeekCommit: (targetSeconds: number) => void;
  onVolumeChange: (nextVolume: number) => void;
  onBrightnessChange: (nextBrightness: number) => void;
  onTempSpeedChange: (active: boolean, rate: number) => void;
}

export function MobilePlayerGestureLayer(props: MobilePlayerGestureLayerProps) {
  const surfaceW = signal(0);
  const surfaceH = signal(0);
  const hud = signal<GestureHudState | null>(null);
  const longPressBoost = signal(false);

  let startX = 0;
  let startY = 0;
  let dragMode: DragMode = "none";
  let startPosition = 0;
  let startVolume = 100;
  let startBrightness = 0.5;
  let seekTarget = 0;
  let moved = false;

  let lastTapTime = 0;
  let lastTapX = 0;
  let singleTapTimer: number | undefined;
  let longPressTimer: number | undefined;
  let hudHideTimer: number | undefined;

  function clearLongPressTimer() {
    if (longPressTimer !== undefined) {
      clearTimeout(longPressTimer);
      longPressTimer = undefined;
    }
  }

  function showTransientHud(next: GestureHudState, durationMs = 950) {
    if (hudHideTimer !== undefined) clearTimeout(hudHideTimer);
    hud.set(next);
    if (durationMs > 0) {
      hudHideTimer = setTimeout(() => {
        hud.set(null);
      }, durationMs) as unknown as number;
    }
  }

  function hideHudNow() {
    if (hudHideTimer !== undefined) {
      clearTimeout(hudHideTimer);
      hudHideTimer = undefined;
    }
    hud.set(null);
  }

  function cancelBoostIfActive() {
    if (longPressBoost()) {
      longPressBoost.set(false);
      props.onTempSpeedChange(false, LONG_PRESS_RATE);
    }
  }

  function handleGrant(e: GestureResponderEvent) {
    startX = e.locationX;
    startY = e.locationY;
    dragMode = "none";
    moved = false;
    startPosition = props.position;
    startVolume = props.volume;
    startBrightness = props.brightness;
    seekTarget = props.position;

    clearLongPressTimer();
    if (!props.locked) {
      longPressTimer = setTimeout(() => {
        if (moved || dragMode !== "none") return;
        Haptics.impact("medium");
        longPressBoost.set(true);
        props.onTempSpeedChange(true, LONG_PRESS_RATE);
      }, LONG_PRESS_MS) as unknown as number;
    }
  }

  function handleMove(e: GestureResponderEvent) {
    if (props.locked) return;
    const dx = e.locationX - startX;
    const dy = e.locationY - startY;

    if (!moved) {
      if (Math.hypot(dx, dy) < MOVE_THRESHOLD_PX) return;
      moved = true;
      clearLongPressTimer();
      cancelBoostIfActive();

      const w = Math.max(1, surfaceW());
      const h = Math.max(1, surfaceH());
      // Ignore drags starting inside system edge gesture zones.
      if (
        startX < EDGE_GUARD_PX ||
        startX > w - EDGE_GUARD_PX ||
        startY < EDGE_GUARD_PX ||
        startY > h - EDGE_GUARD_PX
      ) {
        return;
      }

      if (Math.abs(dx) >= Math.abs(dy)) {
        if (props.duration > 0) {
          dragMode = "seek";
        }
      } else {
        dragMode = startX < w * 0.5 ? "brightness" : "volume";
      }
    }

    if (dragMode === "seek") {
      const w = Math.max(240, surfaceW());
      // Full horizontal sweep across ~65% width scrubs up to 120s (or full duration if shorter).
      const span = Math.min(120, Math.max(30, props.duration * 0.4));
      const delta = (dx / (w * 0.65)) * span;
      seekTarget = Math.max(0, Math.min(props.duration, startPosition + delta));
      const signed = Math.round(seekTarget - startPosition);
      const sign = signed >= 0 ? "+" : "";
      showTransientHud(
        {
          icon: signed >= 0 ? "fastForward" : "rewind",
          label: `${formatDuration(seekTarget)} / ${formatDuration(props.duration)}`,
          detail: `${sign}${signed}s`,
        },
        0,
      );
      return;
    }

    if (dragMode === "brightness") {
      const h = Math.max(200, surfaceH());
      const delta = -dy / (h * 0.62);
      const next = Math.max(0.05, Math.min(1.0, startBrightness + delta));
      props.onBrightnessChange(next);
      showTransientHud(
        {
          icon: "sun",
          label: `${Math.round(next * 100)}%`,
          progress: next,
        },
        0,
      );
      return;
    }

    if (dragMode === "volume") {
      const h = Math.max(200, surfaceH());
      const delta = (-dy / (h * 0.62)) * 100;
      const next = Math.round(Math.max(0, Math.min(100, startVolume + delta)));
      props.onVolumeChange(next);
      showTransientHud(
        {
          icon: next === 0 ? "mute" : "volume",
          label: `${next}%`,
          progress: next / 100,
        },
        0,
      );
    }
  }

  function handleRelease(e: GestureResponderEvent) {
    clearLongPressTimer();

    if (longPressBoost()) {
      cancelBoostIfActive();
      return;
    }

    if (dragMode === "seek") {
      const target = seekTarget;
      dragMode = "none";
      hideHudNow();
      props.onSeekCommit(target);
      return;
    }

    if (dragMode === "brightness" || dragMode === "volume") {
      dragMode = "none";
      hudHideTimer = setTimeout(() => hud.set(null), 650) as unknown as number;
      return;
    }

    if (moved) return;

    // Locked mode: single tap only toggles unlock control visibility.
    if (props.locked) {
      props.onToggleControls();
      return;
    }

    // Distinguish single tap vs double tap.
    const now = Date.now();
    const isDouble =
      now - lastTapTime <= DOUBLE_TAP_WINDOW_MS &&
      Math.abs(e.locationX - lastTapX) < 80;

    if (isDouble) {
      if (singleTapTimer !== undefined) {
        clearTimeout(singleTapTimer);
        singleTapTimer = undefined;
      }
      lastTapTime = 0;

      const w = Math.max(1, surfaceW());
      const ratio = e.locationX / w;
      if (ratio < 0.3) {
        Haptics.impact("light");
        props.onSeekRelative(-DOUBLE_TAP_SEEK_SECONDS);
        showTransientHud({
          icon: "rewind",
          label: `-${DOUBLE_TAP_SEEK_SECONDS}s`,
        });
      } else if (ratio > 0.7) {
        Haptics.impact("light");
        props.onSeekRelative(DOUBLE_TAP_SEEK_SECONDS);
        showTransientHud({
          icon: "fastForward",
          label: `+${DOUBLE_TAP_SEEK_SECONDS}s`,
        });
      } else {
        props.onTogglePlayPause();
      }
      return;
    }

    lastTapTime = now;
    lastTapX = e.locationX;
    if (singleTapTimer !== undefined) clearTimeout(singleTapTimer);
    singleTapTimer = setTimeout(() => {
      singleTapTimer = undefined;
      props.onToggleControls();
    }, DOUBLE_TAP_WINDOW_MS) as unknown as number;
  }

  function handleTerminate() {
    clearLongPressTimer();
    cancelBoostIfActive();
    dragMode = "none";
    hideHudNow();
  }

  cleanup(() => {
    clearLongPressTimer();
    if (singleTapTimer !== undefined) clearTimeout(singleTapTimer);
    if (hudHideTimer !== undefined) clearTimeout(hudHideTimer);
    cancelBoostIfActive();
  });

  return (
    <View
      onLayout={(e) => {
        surfaceW.set(e.bounds.size.width);
        surfaceH.set(e.bounds.size.height);
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderRelease={handleRelease}
      onResponderTerminate={handleTerminate}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
      }}
    >
      {/* Long-press 2.0x speed pill at top center */}
      <If when={longPressBoost()}>
        <View
          style={{
            position: "absolute",
            top: 26,
            left: 0,
            right: 0,
            alignItems: "center",
            pointerEvents: "none",
          }}
        >
          <View
            style={{
              paddingHorizontal: 14,
              paddingVertical: 6,
              borderRadius: SRadii.lg,
              backgroundColor: "rgba(12, 12, 18, 0.82)",
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
            }}
          >
            <SGlyph name="fastForward" size={14} color={palette().accent} />
            <Text style={{ fontSize: 12.5, fontWeight: "600", color: "#FFFFFF" }}>
              {`${LONG_PRESS_RATE.toFixed(1)}x`}
            </Text>
          </View>
        </View>
      </If>

      {/* Center Gesture HUD (Seek / Brightness / Volume / Double-tap) */}
      <If when={hud()}>
        {(state) => (
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              alignItems: "center",
              justifyContent: "center",
              pointerEvents: "none",
            }}
          >
            <View
              style={{
                minWidth: 136,
                paddingHorizontal: 18,
                paddingVertical: 14,
                borderRadius: SRadii.lg,
                backgroundColor: "rgba(12, 12, 18, 0.82)",
                alignItems: "center",
                gap: 8,
              }}
            >
              <SGlyph name={state().icon} size={24} color="#FFFFFF" />
              <Text
                style={{
                  fontSize: 14,
                  fontWeight: "600",
                  color: "#FFFFFF",
                  userSelect: "none",
                }}
              >
                {state().label}
              </Text>
              <If when={state().detail}>
                {(detail) => (
                  <Text
                    style={{
                      fontSize: 12,
                      color: "rgba(255, 255, 255, 0.72)",
                      userSelect: "none",
                    }}
                  >
                    {detail()}
                  </Text>
                )}
              </If>
              <If when={state().progress !== undefined}>
                <View
                  style={{
                    width: 112,
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: "rgba(255, 255, 255, 0.22)",
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      width: `${Math.round((state().progress ?? 0) * 100)}%`,
                      height: "100%",
                      backgroundColor: palette().accent,
                      borderRadius: 2,
                    }}
                  />
                </View>
              </If>
            </View>
          </View>
        )}
      </If>
    </View>
  );
}
