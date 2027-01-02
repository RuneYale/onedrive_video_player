/**
 * [INPUT]: depends on View, nativeComponent from nsh; depends on NativeComponentRef, StyleProp, ViewStyle from nsh; depends on MpvTrack, SubtitleStyle from ../models/subtitle; depends on PLAYER_SURFACE from ../theme/smartisan
 * [OUTPUT]: exports MpvVideoView component, createMpvCommands typed command helper, and native event payload types
 * [POS]: native libmpv surface wrapper in src/player/, mounted exclusively by PlayerPage with #0B0B0F anti-flash backing
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { View, nativeComponent } from "nsh";
import type { NativeComponentRef, StyleProp, ViewStyle } from "nsh";
import type { MpvTrack, SubtitleStyle } from "../models/subtitle";
import { PLAYER_SURFACE } from "../theme/smartisan";

// ============================================================================
// Native Component Contract (com.odvp.mpv_video)
// ============================================================================

export interface MpvLoadEvent {
  duration: number;
  width: number;
  height: number;
}

export interface MpvProgressEvent {
  position: number;
  duration: number;
  buffered: number;
}

export interface MpvBufferEvent {
  buffering: boolean;
}

export interface MpvEndEvent {
  reason: string;
}

export interface MpvErrorEvent {
  message: string;
}

export interface MpvTracksEvent {
  subtitles: MpvTrack[];
  audio: MpvTrack[];
}

export interface MpvStateEvent {
  playing: boolean;
  paused: boolean;
  volume: number;
  muted: boolean;
  rate: number;
}

export interface SubtitleFontAsset {
  name: string;
  url: string;
}

export interface MpvVideoNativeProps {
  src?: string;
  paused?: boolean;
  volume?: number;
  muted?: boolean;
  rate?: number;
  subtitleStyleJson?: string;
}

export interface MpvVideoNativeEvents {
  load: MpvLoadEvent;
  progress: MpvProgressEvent;
  buffer: MpvBufferEvent;
  end: MpvEndEvent;
  error: MpvErrorEvent;
  tracks: MpvTracksEvent;
  state: MpvStateEvent;
}

const RawMpvVideo = nativeComponent<MpvVideoNativeProps, MpvVideoNativeEvents>(
  "com.odvp.mpv_video",
  {
    props: ["src", "paused", "volume", "muted", "rate", "subtitleStyleJson"],
    events: ["load", "progress", "buffer", "end", "error", "tracks", "state"],
  },
);

// ============================================================================
// Typed Command Dispatch Helper
// ============================================================================

export function createMpvCommands(getRef: () => NativeComponentRef | null) {
  return {
    open(args: { url: string; startSeconds?: number; paused?: boolean }): void {
      getRef()?.command("open", args);
    },
    seek(seconds: number): void {
      getRef()?.command("seek", { seconds: Math.max(0, seconds) });
    },
    setPaused(paused: boolean): void {
      getRef()?.command("setPaused", { paused });
    },
    setVolume(volume: number): void {
      getRef()?.command("setVolume", { volume: Math.max(0, Math.min(100, volume)) });
    },
    setMuted(muted: boolean): void {
      getRef()?.command("setMuted", { muted });
    },
    setRate(rate: number): void {
      getRef()?.command("setRate", { rate });
    },
    setAudioTrack(id: string): void {
      getRef()?.command("setAudioTrack", { id });
    },
    setSubtitleTrack(id: string): void {
      getRef()?.command("setSubtitleTrack", { id });
    },
    loadExternalSubtitle(url: string, title?: string): void {
      getRef()?.command("loadExternalSubtitle", { url, title });
    },
    setSubtitleFonts(scope: string, fonts: SubtitleFontAsset[]): void {
      if (fonts.length === 0) return;
      getRef()?.command("setSubtitleFonts", { scope, fonts });
    },
    setSubtitleStyle(style: SubtitleStyle): void {
      getRef()?.command("setSubtitleStyle", style);
    },
    setOrientation(mode: "landscape" | "portrait" | "auto"): void {
      getRef()?.command("setOrientation", { mode });
    },
    setBrightness(level: number): void {
      getRef()?.command("setBrightness", { level });
    },
    setKeepScreenOn(enabled: boolean): void {
      getRef()?.command("setKeepScreenOn", { enabled });
    },
    setImmersive(enabled: boolean): void {
      getRef()?.command("setImmersive", { enabled });
    },
    stop(): void {
      getRef()?.command("stop", {});
    },
  };
}

// ============================================================================
// Anti-Flash Video Surface Component
// ============================================================================

export interface MpvVideoViewProps extends MpvVideoNativeProps {
  onRef?: (node: NativeComponentRef) => void;
  onLoad?: (data: MpvLoadEvent) => void;
  onProgress?: (data: MpvProgressEvent) => void;
  onBuffer?: (data: MpvBufferEvent) => void;
  onEnd?: (data: MpvEndEvent) => void;
  onError?: (data: MpvErrorEvent) => void;
  onTracks?: (data: MpvTracksEvent) => void;
  onState?: (data: MpvStateEvent) => void;
  style?: StyleProp<ViewStyle>;
}

export function MpvVideoView(props: MpvVideoViewProps) {
  return (
    <View
      style={[
        {
          flex: 1,
          width: "100%",
          height: "100%",
          backgroundColor: PLAYER_SURFACE,
          overflow: "hidden",
        },
        props.style,
      ]}
    >
      <RawMpvVideo
        ref={props.onRef}
        src={props.src}
        paused={props.paused}
        volume={props.volume}
        muted={props.muted}
        rate={props.rate}
        subtitleStyleJson={props.subtitleStyleJson}
        onLoad={props.onLoad}
        onProgress={props.onProgress}
        onBuffer={props.onBuffer}
        onEnd={props.onEnd}
        onError={props.onError}
        onTracks={props.onTracks}
        onState={props.onState}
        style={{
          flex: 1,
          width: "100%",
          height: "100%",
          backgroundColor: PLAYER_SURFACE,
        }}
      />
    </View>
  );
}
