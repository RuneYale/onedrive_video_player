/**
 * [INPUT]: depends on View, Text, signal from nsh; depends on GestureResponderEvent from nsh; depends on formatDuration from ../utils/format; depends on palette, SRadii, SHair from ../theme/smartisan; depends on uiColors from ../theme/shadcn
 * [OUTPUT]: exports PlayerSeekBar interactive buffered seekbar with pointer drag scrubbing and hover timestamp preview
 * [POS]: seek timeline primitive in src/player/, composed into PlayerOverlays bottom bar
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, signal } from "nsh";
import type { GestureResponderEvent } from "nsh";
import { formatDuration } from "../utils/format";
import { SHair, SRadii, palette } from "../theme/smartisan";
import { uiColors } from "../theme/shadcn";

export interface PlayerSeekBarProps {
  position: number;
  duration: number;
  buffered: number;
  onSeek: (seconds: number) => void;
  onScrubbingChange?: (scrubbing: boolean) => void;
  onScrubPreview?: (seconds: number | null) => void;
}

export function PlayerSeekBar(props: PlayerSeekBarProps) {
  const barWidth = signal(0);
  const bubbleWidth = signal(56);
  const dragging = signal(false);
  const dragSeconds = signal(0);
  const hoverX = signal<number | null>(null);

  const safeDuration = () => (props.duration > 0 ? props.duration : 0);
  const effectivePosition = () => (dragging() ? dragSeconds() : props.position);

  function xToSeconds(localX: number): number {
    const w = barWidth();
    const dur = safeDuration();
    if (w <= 0 || dur <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, localX / w));
    return ratio * dur;
  }

  function handleGrant(e: GestureResponderEvent) {
    if (safeDuration() <= 0) return;
    const sec = xToSeconds(e.locationX);
    dragging.set(true);
    dragSeconds.set(sec);
    props.onScrubbingChange?.(true);
    props.onScrubPreview?.(sec);
  }

  function handleMove(e: GestureResponderEvent) {
    if (!dragging()) return;
    const sec = xToSeconds(e.locationX);
    dragSeconds.set(sec);
    props.onScrubPreview?.(sec);
  }

  function handleRelease(e: GestureResponderEvent) {
    if (!dragging()) return;
    const target = xToSeconds(e.locationX);
    dragging.set(false);
    props.onScrubbingChange?.(false);
    props.onScrubPreview?.(null);
    props.onSeek(target);
  }

  const playedPercent = () => {
    const dur = safeDuration();
    if (dur <= 0) return 0;
    return Math.max(0, Math.min(100, (effectivePosition() / dur) * 100));
  };

  const bufferedPercent = () => {
    const dur = safeDuration();
    if (dur <= 0) return 0;
    return Math.max(0, Math.min(100, (props.buffered / dur) * 100));
  };

  const hoverSeconds = () => {
    const hx = hoverX();
    if (hx === null) return null;
    return xToSeconds(hx);
  };

  return (
    <View
      onLayout={(e) => barWidth.set(e.bounds.size.width)}
      onMouseMove={(e) => {
        const rx = Math.round(e.position.x);
        if (hoverX() !== rx) hoverX.set(rx);
      }}
      onMouseLeave={() => {
        if (hoverX() !== null) hoverX.set(null);
      }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={handleGrant}
      onResponderMove={handleMove}
      onResponderRelease={handleRelease}
      onResponderTerminate={() => {
        dragging.set(false);
        props.onScrubbingChange?.(false);
        props.onScrubPreview?.(null);
      }}
      style={{
        height: 22,
        width: "100%",
        justifyContent: "center",
        position: "relative",
        cursor: safeDuration() > 0 ? "pointer" : "default",
      }}
    >
      {/* Hover / Drag Timestamp Bubble */}
      <If when={(hoverX() !== null || dragging()) && safeDuration() > 0}>
        <View
          onLayout={(e) => {
            const w = Math.round(e.bounds.size.width);
            if (w > 0 && bubbleWidth() !== w) bubbleWidth.set(w);
          }}
          style={{
            position: "absolute",
            bottom: 24,
            left: Math.max(
              0,
              Math.min(
                Math.max(0, barWidth() - bubbleWidth()),
                (dragging()
                  ? (playedPercent() / 100) * barWidth()
                  : (hoverX() ?? 0)) -
                  bubbleWidth() / 2,
              ),
            ),
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderRadius: SRadii.xs,
            backgroundColor: uiColors().stagePanel,
            borderWidth: SHair.thin,
            borderColor: uiColors().stageBorder,
            pointerEvents: "none",
          }}
        >
          <Text
            style={{
              fontSize: 11,
              fontWeight: "600",
              color: uiColors().stageText,
              fontVariant: ["tabular-nums"],
              userSelect: "none",
            }}
          >
            {formatDuration(
              dragging() ? dragSeconds() : (hoverSeconds() ?? props.position),
            )}
          </Text>
        </View>
      </If>

      {/* Track Rail */}
      <View
        style={{
          height: hoverX() !== null || dragging() ? 6 : 4,
          width: "100%",
          borderRadius: 3,
          backgroundColor: uiColors().stagePillHover,
          overflow: "hidden",
          position: "relative",
        }}
      >
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width: `${bufferedPercent()}%`,
            backgroundColor: uiColors().stagePillActive,
          }}
        />
        <View
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width: `${playedPercent()}%`,
            backgroundColor: palette().accent,
          }}
        />
      </View>

      {/* Thumb */}
      <If when={safeDuration() > 0}>
        <View
          style={{
            position: "absolute",
            left: `${playedPercent()}%`,
            marginLeft: -7,
            width: 14,
            height: 14,
            borderRadius: 7,
            backgroundColor: uiColors().stageText,
            borderWidth: 2,
            borderColor: palette().accent,
            boxShadow: "0 1px 6px rgba(0, 0, 0, 0.48)",
            opacity: hoverX() !== null || dragging() ? 1 : 0.88,
            pointerEvents: "none",
          }}
        />
      </If>
    </View>
  );
}
