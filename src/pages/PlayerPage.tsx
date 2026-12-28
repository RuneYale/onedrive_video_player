/**
 * [INPUT]: depends on View, MediaSession, signal, computed, effect, cleanup from nsh; depends on currentWindow from nsh/desktop; depends on DriveItem, isVideoFile from ../models/drive; depends on isPlaybackFinished, PLAYBACK_MIN_SAVE_SECONDS from ../models/playback; depends on AudioChoice, MpvTrack, SubtitleChoice, SubtitleChoiceGroups from ../models/subtitle; depends on graphService from ../services/graphService; depends on matchExternalSubtitles, pickSubtitleForAutoLoad, buildSubtitleChoices, buildAudioChoices, SUBTITLE_AUTO_ID, externalChoiceId, audioChoiceId from ../services/subtitleService; depends on driveStore, playbackStore, subtitleStyleStore from ../stores/; depends on PLAYER_SURFACE from ../theme/smartisan; depends on DesktopTitleBar, SubtitleStyleDialog, toastStore from ../components/; depends on MpvVideoView, createMpvCommands, PlayerOverlays, PLAYBACK_RATES, bindPlayerShortcutsAndMediaSession from ../player/
 * [OUTPUT]: exports PlayerPage complete desktop video playback screen and state machine
 * [POS]: active playback screen in src/pages/, mounted by App.tsx when a video is launched from DesktopShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { MediaSession, View, cleanup, computed, effect, signal } from "nsh";
import type { NativeComponentRef, PressEvent, WheelEvent } from "nsh";
import { currentWindow, type WindowRef } from "nsh/desktop";
import { isVideoFile, type DriveItem } from "../models/drive";
import { PLAYBACK_MIN_SAVE_SECONDS, isPlaybackFinished } from "../models/playback";
import type { AudioChoice, MpvTrack, SubtitleChoice, SubtitleChoiceGroups } from "../models/subtitle";
import { graphService } from "../services/graphService";
import {
  SUBTITLE_AUTO_ID,
  audioChoiceId,
  buildAudioChoices,
  buildSubtitleChoices,
  externalChoiceId,
  matchExternalSubtitles,
  pickSubtitleForAutoLoad,
} from "../services/subtitleService";
import { driveStore } from "../stores/driveStore";
import { playbackStore } from "../stores/playbackStore";
import { subtitleStyleStore } from "../stores/subtitleStyleStore";
import type { SGlyphName } from "../theme/glyphs";
import { PLAYER_SURFACE } from "../theme/smartisan";
import { DesktopTitleBar } from "../components/DesktopTitleBar";
import { toastStore } from "../components/SControls";
import { SubtitleStyleDialog } from "../components/SubtitleStyleStudio";
import { MpvVideoView, createMpvCommands } from "../player/MpvVideoView";
import { PLAYBACK_RATES, PlayerOverlays, type HudFeedback } from "../player/PlayerOverlays";
import { bindPlayerShortcutsAndMediaSession } from "../player/usePlayerShortcuts";

const AUTO_HIDE_MS = 3000;
const SAVE_INTERVAL_MS = 30_000;

export interface PlayerPageProps {
  initialVideo: DriveItem;
  playlist: DriveItem[];
  allFolderItems: DriveItem[];
  startFromBeginning?: boolean;
  onClose: () => void;
}

export function PlayerPage(props: PlayerPageProps) {
  let win: WindowRef | null = null;
  try {
    win = currentWindow();
  } catch {
    win = null;
  }

  let mpvRef: NativeComponentRef | null = null;
  let pendingOpen: { url: string; startSeconds: number } | null = null;
  const commands = createMpvCommands(() => mpvRef);

  // Core playback signals
  const currentVideo = signal<DriveItem>(props.initialVideo);
  const playlist = signal<DriveItem[]>(
    props.playlist.length > 0 ? props.playlist : [props.initialVideo],
  );
  const folderItems = signal<DriveItem[]>(
    props.allFolderItems.length > 0 ? props.allFolderItems : [props.initialVideo],
  );

  const loadingStream = signal(true);
  const playing = signal(false);
  const buffering = signal(false);
  const error = signal<string | null>(null);
  const position = signal(0);
  const duration = signal(0);
  const buffered = signal(0);
  const volume = signal(100);
  const muted = signal(false);
  const rate = signal(1.0);
  const resolution = signal<string>("");

  // Tracks & Subtitle state
  const mpvSubtitles = signal<MpvTrack[]>([]);
  const mpvAudio = signal<MpvTrack[]>([]);
  const selectedSubtitleId = signal<string>(SUBTITLE_AUTO_ID);
  const selectedAudioId = signal<string>("");

  // Overlay & UI state
  const controlsVisible = signal(true);
  const hoveringBar = signal(false);
  const playlistOpen = signal(false);
  const speedOpen = signal(false);
  const tracksOpen = signal(false);
  const subtitleStudioOpen = signal(false);
  const hud = signal<HudFeedback | null>(null);

  let openSeq = 0;
  let urlRetryCount = 0;
  let initialSubtitleApplied = false;
  let hideTimer: number | undefined;
  let hudTimer: number | undefined;
  let singleClickTimer: number | undefined;

  const isFullscreen = () => win?.state()?.mode === "fullScreen";

  const currentIndex = computed<number>(() =>
    playlist().findIndex((item) => item.id === currentVideo().id),
  );
  const hasPrev = computed<boolean>(() => currentIndex() > 0);
  const hasNext = computed<boolean>(() => {
    const idx = currentIndex();
    return idx >= 0 && idx < playlist().length - 1;
  });

  const matchedExternalSubs = computed<DriveItem[]>(() =>
    matchExternalSubtitles(currentVideo(), folderItems()),
  );

  const subtitleGroups = computed<SubtitleChoiceGroups>(() =>
    buildSubtitleChoices(
      mpvSubtitles(),
      matchedExternalSubs(),
      currentVideo(),
    ),
  );

  const audioChoices = computed<AudioChoice[]>(() =>
    buildAudioChoices(mpvAudio()),
  );

  const subtitleInfoLine = computed<string>(() => {
    const parts: string[] = [];
    const list = playlist();
    const idx = currentIndex();
    if (list.length > 1 && idx >= 0) {
      parts.push(`${idx + 1} / ${list.length}`);
    }
    if (resolution()) parts.push(resolution());
    if (matchedExternalSubs().length > 0) {
      parts.push(`${matchedExternalSubs().length} external sub`);
    }
    return parts.join(" · ");
  });

  // ==========================================================================
  // Transient HUD & 3-Second Overlay Auto-Hide
  // ==========================================================================

  function showHud(icon: SGlyphName, label: string) {
    if (hudTimer !== undefined) clearTimeout(hudTimer);
    hud.set({ icon, label });
    hudTimer = setTimeout(() => {
      hud.set(null);
      hudTimer = undefined;
    }, 1100);
  }

  const isControlsPinned = () =>
    !playing() ||
    hoveringBar() ||
    speedOpen() ||
    tracksOpen() ||
    playlistOpen() ||
    subtitleStudioOpen() ||
    error() !== null;

  function keepControlsAwake() {
    controlsVisible.set(true);
    if (hideTimer !== undefined) {
      clearTimeout(hideTimer);
      hideTimer = undefined;
    }
    if (isControlsPinned()) return;
    hideTimer = setTimeout(() => {
      hideTimer = undefined;
      if (!isControlsPinned()) controlsVisible.set(false);
    }, AUTO_HIDE_MS);
  }

  let playerAlive = true;
  cleanup(() => {
    playerAlive = false;
  });

  effect(() => {
    const pinned = isControlsPinned();
    // Defer controlsVisible signal write past the effect flush.
    void Promise.resolve().then(() => {
      if (!playerAlive) return;
      void pinned;
      keepControlsAwake();
    });
  });

  // ==========================================================================
  // Progress Persistence (30s interval, Pause, Episode Switch, Exit, 95% clear)
  // ==========================================================================

  function persistCurrentProgress() {
    const vid = currentVideo();
    const pos = position();
    const dur = duration();
    if (dur > 0 && isPlaybackFinished({ position: pos, duration: dur })) {
      void playbackStore.clearProgress(vid.id);
      return;
    }
    if (pos < PLAYBACK_MIN_SAVE_SECONDS) return;
    void playbackStore.saveProgress(vid.id, pos, dur, {
      name: vid.name,
      thumbnailUrl: vid.thumbnailUrl,
      size: vid.size,
      parentId: vid.parentId,
    });
  }

  const saveInterval = setInterval(() => {
    if (playing()) persistCurrentProgress();
  }, SAVE_INTERVAL_MS);

  // ==========================================================================
  // Subtitle Application & Persistence
  // ==========================================================================

  async function applySubtitleChoice(
    choice: SubtitleChoice,
    savePreference = true,
  ) {
    const vid = currentVideo();
    selectedSubtitleId.set(choice.id);

    if (savePreference) {
      void playbackStore.saveSubtitlePreference(vid.id, choice.id);
    }

    if (choice.kind === "off") {
      commands.setSubtitleTrack("no");
      return;
    }

    if (choice.kind === "auto") {
      const autoExt = pickSubtitleForAutoLoad(vid, matchedExternalSubs());
      if (autoExt) {
        try {
          const subUrl = await graphService.getDownloadUrl(autoExt.id);
          if (currentVideo().id !== vid.id) return;
          commands.loadExternalSubtitle(subUrl, autoExt.name);
          return;
        } catch {
          // Fall through to embedded auto selection
        }
      }
      commands.setSubtitleTrack("auto");
      return;
    }

    if (choice.kind === "embedded" && choice.targetId) {
      commands.setSubtitleTrack(choice.targetId);
      return;
    }

    if (choice.kind === "external" && choice.targetId) {
      try {
        const subUrl = await graphService.getDownloadUrl(choice.targetId);
        if (currentVideo().id !== vid.id) return;
        commands.loadExternalSubtitle(subUrl, choice.detail ?? choice.label);
      } catch {
        toastStore.show("Failed to load external subtitle");
      }
    }
  }

  async function applyInitialSubtitleForVideo(vid: DriveItem) {
    if (initialSubtitleApplied) return;
    initialSubtitleApplied = true;

    const groups = subtitleGroups();
    const allChoices = groups.groups.flatMap((g) => g.choices);
    const savedId = await playbackStore.getSubtitlePreference(vid.id);
    if (currentVideo().id !== vid.id) return;

    if (savedId) {
      const matched = allChoices.find((c) => c.id === savedId);
      if (matched) {
        await applySubtitleChoice(matched, false);
        return;
      }
    }

    // Default auto-load priority: external best match, otherwise mpv auto
    const autoExt = pickSubtitleForAutoLoad(vid, matchedExternalSubs());
    if (autoExt) {
      const extChoice = groups.external.find(
        (c) => c.id === externalChoiceId(autoExt.id),
      );
      if (extChoice) {
        await applySubtitleChoice(extChoice, false);
        return;
      }
    }
    selectedSubtitleId.set(SUBTITLE_AUTO_ID);
    commands.setSubtitleTrack("auto");
  }

  function cycleSubtitleTrack() {
    const flat = subtitleGroups().groups.flatMap((g) => g.choices);
    if (flat.length === 0) return;
    const idx = flat.findIndex((c) => c.id === selectedSubtitleId());
    const next = flat[(idx + 1) % flat.length];
    void applySubtitleChoice(next, true);
    showHud("subtitles", `Subtitles: ${next.label}`);
  }

  function applyAudioChoice(choice: AudioChoice) {
    selectedAudioId.set(choice.id);
    commands.setAudioTrack(choice.targetId);
    showHud("headphones", `Audio: ${choice.label}`);
  }

  // Sync live subtitle style changes into mpv immediately
  effect(() => {
    const s = subtitleStyleStore.style();
    commands.setSubtitleStyle(s);
  });

  // ==========================================================================
  // Stream Loader & Expired URL Recovery
  // ==========================================================================

  async function hydrateSiblingsIfNeeded(vid: DriveItem) {
    if (!vid.parentId || folderItems().length > 1) return;
    try {
      const siblings = await driveStore.listFolderOnce(vid.parentId);
      if (currentVideo().id !== vid.id || siblings.length === 0) return;
      folderItems.set(siblings);
      const siblingVideos = siblings.filter(
        (s) => !s.isFolder && isVideoFile(s.name),
      );
      if (siblingVideos.length > 0) {
        playlist.set(siblingVideos);
      }
    } catch {
      // Non-fatal: continue playing single video without sibling list
    }
  }

  async function openVideo(
    vid: DriveItem,
    fromBeginning = false,
    explicitResumeSeconds?: number,
  ) {
    const seq = ++openSeq;
    currentVideo.set(vid);
    loadingStream.set(true);
    buffering.set(true);
    error.set(null);
    mpvSubtitles.set([]);
    mpvAudio.set([]);
    resolution.set("");
    initialSubtitleApplied = false;

    if (explicitResumeSeconds === undefined) {
      urlRetryCount = 0;
    }

    // Update OS MediaSession metadata
    try {
      MediaSession.metadata = {
        title: vid.name,
        artist: "OneDrive Video Player",
      };
    } catch {
      // Ignore if MediaSession capability is unavailable
    }

    // Hydrate folder items when launched from Recent
    void hydrateSiblingsIfNeeded(vid);

    try {
      const url = await graphService.getDownloadUrl(vid.id);
      if (seq !== openSeq) return;

      let startSeconds = 0;
      if (explicitResumeSeconds !== undefined) {
        startSeconds = Math.max(0, explicitResumeSeconds);
      } else if (!fromBeginning) {
        const saved = playbackStore.getProgress(vid.id);
        if (
          saved &&
          saved.position >= PLAYBACK_MIN_SAVE_SECONDS &&
          !isPlaybackFinished(saved)
        ) {
          startSeconds = saved.position;
        }
      }

      position.set(startSeconds);
      loadingStream.set(false);
      if (mpvRef) {
        pendingOpen = null;
        commands.setSubtitleStyle(subtitleStyleStore.style());
        commands.setVolume(volume());
        commands.setMuted(muted());
        commands.setRate(rate());
        commands.open({ url, startSeconds, paused: false });
      } else {
        pendingOpen = { url, startSeconds };
      }
      keepControlsAwake();
    } catch (err) {
      if (seq !== openSeq) return;
      loadingStream.set(false);
      buffering.set(false);
      error.set(err instanceof Error ? err.message : String(err));
    }
  }

  // Launch initial video on mount
  void openVideo(props.initialVideo, Boolean(props.startFromBeginning));

  // ==========================================================================
  // Playback Transport Actions
  // ==========================================================================

  function togglePlay() {
    const nextPaused = playing();
    commands.setPaused(nextPaused);
    playing.set(!nextPaused);
    if (nextPaused) {
      persistCurrentProgress();
      showHud("pause", "Paused");
    } else {
      showHud("play", "Playing");
    }
    keepControlsAwake();
  }

  function seekTo(seconds: number, hudLabel?: string) {
    const dur = duration();
    const clamped =
      dur > 0 ? Math.max(0, Math.min(dur, seconds)) : Math.max(0, seconds);
    position.set(clamped);
    commands.seek(clamped);
    if (hudLabel) {
      showHud(clamped >= position() ? "fastForward" : "rewind", hudLabel);
    }
    keepControlsAwake();
  }

  function seekBy(deltaSeconds: number) {
    const target = position() + deltaSeconds;
    const dur = duration();
    const clamped =
      dur > 0 ? Math.max(0, Math.min(dur, target)) : Math.max(0, target);
    position.set(clamped);
    commands.seek(clamped);
    showHud(
      deltaSeconds >= 0 ? "fastForward" : "rewind",
      `${deltaSeconds >= 0 ? "+" : ""}${deltaSeconds}s`,
    );
    keepControlsAwake();
  }

  function setVolumeLevel(nextVol: number, showFeedback = false) {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVol)));
    volume.set(clamped);
    if (clamped > 0 && muted()) {
      muted.set(false);
      commands.setMuted(false);
    }
    commands.setVolume(clamped);
    if (showFeedback) {
      showHud(clamped <= 0 ? "mute" : "volume", `Volume ${clamped}%`);
    }
    keepControlsAwake();
  }

  function toggleMute() {
    const next = !muted();
    muted.set(next);
    commands.setMuted(next);
    showHud(next ? "mute" : "volume", next ? "Muted" : `Volume ${volume()}%`);
    keepControlsAwake();
  }

  function setPlaybackRate(nextRate: number) {
    rate.set(nextRate);
    commands.setRate(nextRate);
    showHud("speed", `${nextRate}x`);
    keepControlsAwake();
  }

  function stepRate(delta: -1 | 1) {
    const current = rate();
    let bestIdx = 0;
    let bestDist = Infinity;
    PLAYBACK_RATES.forEach((r, idx) => {
      const d = Math.abs(r - current);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    const nextIdx = Math.max(
      0,
      Math.min(PLAYBACK_RATES.length - 1, bestIdx + delta),
    );
    setPlaybackRate(PLAYBACK_RATES[nextIdx]);
  }

  function toggleFullscreen() {
    if (!win) return;
    const nextMode = isFullscreen() ? "normal" : "fullScreen";
    win.setMode(nextMode);
    keepControlsAwake();
  }

  function switchEpisode(target: DriveItem) {
    if (target.id === currentVideo().id) return;
    persistCurrentProgress();
    void openVideo(target, false);
  }

  function playPrev() {
    const idx = currentIndex();
    if (idx > 0) switchEpisode(playlist()[idx - 1]);
  }

  function playNext() {
    const idx = currentIndex();
    const list = playlist();
    if (idx >= 0 && idx < list.length - 1) {
      switchEpisode(list[idx + 1]);
    }
  }

  function exitPlayer() {
    persistCurrentProgress();
    commands.stop();
    if (win && isFullscreen()) {
      win.setMode("normal");
    }
    props.onClose();
  }

  // ==========================================================================
  // Desktop Keyboard Shortcuts & OS MediaSession Integration
  // ==========================================================================

  bindPlayerShortcutsAndMediaSession({
    playing,
    onTogglePlay: togglePlay,
    onSeekBy: seekBy,
    onStepVolume: (delta) => setVolumeLevel(volume() + delta, true),
    onToggleMute: toggleMute,
    onToggleFullscreen: toggleFullscreen,
    onCycleSubtitle: cycleSubtitleTrack,
    onStepRate: stepRate,
    onEscape: () => {
      if (subtitleStudioOpen()) {
        subtitleStudioOpen.set(false);
        return;
      }
      if (speedOpen() || tracksOpen()) {
        speedOpen.set(false);
        tracksOpen.set(false);
        return;
      }
      if (playlistOpen()) {
        playlistOpen.set(false);
        return;
      }
      if (isFullscreen()) {
        toggleFullscreen();
        return;
      }
      exitPlayer();
    },
    onStop: exitPlayer,
  });

  // Cleanup timers and save final progress on unmount
  cleanup(() => {
    clearInterval(saveInterval);
    if (hideTimer !== undefined) clearTimeout(hideTimer);
    if (hudTimer !== undefined) clearTimeout(hudTimer);
    if (singleClickTimer !== undefined) clearTimeout(singleClickTimer);
    persistCurrentProgress();
    commands.stop();
  });

  // ==========================================================================
  // Surface Mouse Interactions (Click = Play/Pause, DblClick = Fullscreen, Wheel = Volume)
  // ==========================================================================

  function handleSurfacePress(e: PressEvent) {
    keepControlsAwake();
    if (speedOpen() || tracksOpen()) {
      speedOpen.set(false);
      tracksOpen.set(false);
      return;
    }
    if (e.clickCount >= 2) {
      if (singleClickTimer !== undefined) {
        clearTimeout(singleClickTimer);
        singleClickTimer = undefined;
      }
      toggleFullscreen();
      return;
    }
    if (singleClickTimer !== undefined) clearTimeout(singleClickTimer);
    singleClickTimer = setTimeout(() => {
      singleClickTimer = undefined;
      togglePlay();
    }, 210);
  }

  function handleSurfaceWheel(e: WheelEvent) {
    if (Math.abs(e.delta.y) < 0.01) return;
    const step = e.delta.y < 0 ? 5 : -5;
    setVolumeLevel(volume() + step, true);
  }

  // ==========================================================================
  // Render
  // ==========================================================================

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: PLAYER_SURFACE,
      }}
    >
      {/* Dark Desktop TitleBar (auto-hides in fullscreen) */}
      <DesktopTitleBar
        dark
        title={currentVideo().name}
        onBack={exitPlayer}
      />

      {/* Video Stage + Interactive Surface + Overlays */}
      <View
        onMouseMove={() => keepControlsAwake()}
        onWheel={handleSurfaceWheel}
        style={{
          flex: 1,
          position: "relative",
          backgroundColor: PLAYER_SURFACE,
          overflow: "hidden",
          cursor: controlsVisible() ? "default" : "none",
        }}
      >
        {/* Native libmpv Surface (driven exclusively via commands to avoid prop/command races) */}
        <MpvVideoView
          subtitleStyleJson={JSON.stringify(subtitleStyleStore.style())}
          onRef={(node) => {
            mpvRef = node;
            commands.setSubtitleStyle(subtitleStyleStore.style());
            commands.setVolume(volume());
            commands.setMuted(muted());
            commands.setRate(rate());
            if (pendingOpen) {
              const req = pendingOpen;
              pendingOpen = null;
              commands.open({
                url: req.url,
                startSeconds: req.startSeconds,
                paused: false,
              });
            }
          }}
          onLoad={(ev) => {
            duration.set(ev.duration > 0 ? ev.duration : 0);
            if (ev.width > 0 && ev.height > 0) {
              resolution.set(`${ev.width}×${ev.height}`);
            }
            buffering.set(false);
            playing.set(true);
            void applyInitialSubtitleForVideo(currentVideo());
          }}
          onProgress={(ev) => {
            position.set(ev.position);
            if (ev.duration > 0) duration.set(ev.duration);
            buffered.set(ev.buffered);
          }}
          onBuffer={(ev) => {
            buffering.set(ev.buffering);
          }}
          onState={(ev) => {
            playing.set(ev.playing && !ev.paused);
            if (Number.isFinite(ev.volume)) volume.set(Math.round(ev.volume));
            muted.set(ev.muted);
            if (Number.isFinite(ev.rate) && ev.rate > 0) rate.set(ev.rate);
          }}
          onTracks={(ev) => {
            mpvSubtitles.set(ev.subtitles ?? []);
            mpvAudio.set(ev.audio ?? []);
            const activeAudio = (ev.audio ?? []).find((t) => t.selected);
            if (activeAudio) {
              selectedAudioId.set(audioChoiceId(activeAudio.id));
            }
            void applyInitialSubtitleForVideo(currentVideo());
          }}
          onEnd={(ev) => {
            const vid = currentVideo();
            if (ev.reason === "eof") {
              void playbackStore.clearProgress(vid.id);
              if (hasNext()) {
                toastStore.show("Playing next video…");
                playNext();
              } else {
                playing.set(false);
                controlsVisible.set(true);
              }
            }
          }}
          onError={(ev) => {
            const vid = currentVideo();
            // Auto-refresh expired pre-authenticated OneDrive download URL once
            if (urlRetryCount < 1) {
              urlRetryCount += 1;
              showHud("refresh", "Refreshing stream link…");
              void openVideo(vid, false, position());
              return;
            }
            buffering.set(false);
            playing.set(false);
            error.set(ev.message || "libmpv failed to decode or stream this video.");
          }}
        />

        {/* Click / Double-Click Hit Surface over Video (under chrome bars) */}
        <View
          onPress={handleSurfacePress}
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            zIndex: 5,
          }}
        />

        {/* Gradient Controls, Popovers, Center HUD, & Playlist Drawer */}
        <PlayerOverlays
          visible={controlsVisible()}
          title={currentVideo().name}
          subtitleText={subtitleInfoLine()}
          playing={playing()}
          buffering={buffering()}
          loadingStream={loadingStream()}
          error={error()}
          position={position()}
          duration={duration()}
          buffered={buffered()}
          volume={volume()}
          muted={muted()}
          rate={rate()}
          fullscreen={isFullscreen()}
          hud={hud()}
          playlist={playlist()}
          currentVideoId={currentVideo().id}
          playlistOpen={playlistOpen()}
          hasPrev={hasPrev()}
          hasNext={hasNext()}
          subtitleGroups={subtitleGroups()}
          selectedSubtitleId={selectedSubtitleId()}
          audioChoices={audioChoices()}
          selectedAudioId={selectedAudioId()}
          speedOpen={speedOpen()}
          tracksOpen={tracksOpen()}
          onSpeedOpenChange={(open) => {
            speedOpen.set(open);
            if (open) tracksOpen.set(false);
          }}
          onTracksOpenChange={(open) => {
            tracksOpen.set(open);
            if (open) speedOpen.set(false);
          }}
          onHoverBarChange={(hover) => hoveringBar.set(hover)}
          onBack={exitPlayer}
          onRetry={() => {
            urlRetryCount = 0;
            void openVideo(currentVideo(), false, position());
          }}
          onTogglePlay={togglePlay}
          onPrev={playPrev}
          onNext={playNext}
          onSeek={(sec) => seekTo(sec)}
          onVolumeChange={(v) => setVolumeLevel(v, false)}
          onToggleMute={toggleMute}
          onRateChange={setPlaybackRate}
          onSelectSubtitle={(choice) => void applySubtitleChoice(choice, true)}
          onSelectAudio={applyAudioChoice}
          onToggleFullscreen={toggleFullscreen}
          onTogglePlaylist={() => playlistOpen.update((v) => !v)}
          onSelectPlaylistItem={switchEpisode}
          onOpenSubtitleStyle={() => subtitleStudioOpen.set(true)}
        />
      </View>

      {/* Live Subtitle Style Studio Modal */}
      <SubtitleStyleDialog
        open={subtitleStudioOpen()}
        onClose={() => subtitleStudioOpen.set(false)}
      />
    </View>
  );
}
