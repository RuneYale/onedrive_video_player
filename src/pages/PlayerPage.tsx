/**
 * [INPUT]: depends on View, signal, computed, effect, cleanup from nsh; depends on currentWindow from nsh/desktop; depends on localizeAppError, t from ../i18n; depends on DriveItem, isVideoFile from ../models/drive; depends on isPlaybackFinished, PLAYBACK_MIN_SAVE_SECONDS from ../models/playback; depends on AudioChoice, MpvTrack, SubtitleChoiceGroups from ../models/subtitle; depends on graphService from ../services/graphService; depends on matchExternalSubtitles, buildSubtitleChoices, buildAudioChoices, SUBTITLE_AUTO_ID, audioChoiceId from ../services/subtitleService; depends on driveStore, playbackStore, subtitleStyleStore from ../stores/; depends on SGlyphName from ../theme/glyphs; depends on PLAYER_SURFACE from ../theme/smartisan; depends on bindWindowPlacement from ../utils/windowPlacement; depends on DesktopTitleBar, SubtitleStyleDialog, toastStore from ../components/; depends on MpvVideoView, createMpvCommands, PlayerOverlays, PLAYBACK_RATES, bindPlayerShortcutsAndMediaSession, createPlayerSubtitleController, persistPlaybackProgress, prefetchEpisodeResources, updateMediaSessionMetadata from ../player/
 * [OUTPUT]: exports PlayerPage complete desktop video playback screen and state machine
 * [POS]: active playback screen in src/pages/, mounted by App.tsx when a video is launched from DesktopShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { View, cleanup, computed, effect, signal } from "nsh";
import type { NativeComponentRef, PressEvent, WheelEvent } from "nsh";
import { currentWindow, type WindowRef } from "nsh/desktop";
import { localizeAppError, t } from "../i18n";
import { isVideoFile, type DriveItem } from "../models/drive";
import { PLAYBACK_MIN_SAVE_SECONDS, isPlaybackFinished } from "../models/playback";
import type { AudioChoice, MpvTrack, SubtitleChoiceGroups } from "../models/subtitle";
import { graphService } from "../services/graphService";
import {
  SUBTITLE_AUTO_ID,
  audioChoiceId,
  buildAudioChoices,
  buildSubtitleChoices,
  matchExternalSubtitles,
} from "../services/subtitleService";
import { driveStore } from "../stores/driveStore";
import { playbackStore } from "../stores/playbackStore";
import { subtitleStyleStore } from "../stores/subtitleStyleStore";
import type { SGlyphName } from "../theme/glyphs";
import { PLAYER_SURFACE } from "../theme/smartisan";
import { bindWindowPlacement } from "../utils/windowPlacement";
import { DesktopTitleBar } from "../components/DesktopTitleBar";
import { toastStore } from "../components/SControls";
import { SubtitleStyleDialog } from "../components/SubtitleStyleStudio";
import { MpvVideoView, createMpvCommands } from "../player/MpvVideoView";
import { PLAYBACK_RATES, PlayerOverlays, type HudFeedback } from "../player/PlayerOverlays";
import {
  persistPlaybackProgress,
  prefetchEpisodeResources,
  updateMediaSessionMetadata,
} from "../player/playerStreamHelpers";
import { createPlayerSubtitleController } from "../player/playerSubtitleController";
import { createControlsAutoHide } from "../player/useControlsAutoHide";
import { bindPlayerShortcutsAndMediaSession } from "../player/usePlayerShortcuts";

const AUTO_HIDE_MS = 3000;
const SAVE_INTERVAL_MS = 30_000;

export interface PlayerPageProps {
  launchId?: number;
  initialVideo: DriveItem;
  playlist: DriveItem[];
  allFolderItems: DriveItem[];
  startFromBeginning?: boolean;
  persistPlacementKey?: string;
  onClose: () => void;
}

export function PlayerPage(props: PlayerPageProps) {
  let win: WindowRef | null = null;
  try {
    win = currentWindow();
  } catch {
    win = null;
  }
  if (props.persistPlacementKey) {
    bindWindowPlacement(win, props.persistPlacementKey);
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
  const hoveringBar = signal(false);
  const scrubbing = signal(false);
  const playlistOpen = signal(false);
  const speedOpen = signal(false);
  const tracksOpen = signal(false);
  const subtitleStudioOpen = signal(false);
  const hud = signal<HudFeedback | null>(null);

  let openSeq = 0;
  let mediaLoaded = false;
  let urlRetryCount = 0;
  let latestPosition = 0;
  let latestBuffered = 0;
  let lastPrefetchedNextId: string | null = null;
  let lastPopoverClosedAt = 0;
  let hudTimer: number | undefined;
  let styleTimer: number | undefined;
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
      parts.push(
        t("player.externalSubCount", { count: matchedExternalSubs().length }),
      );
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
    scrubbing() ||
    speedOpen() ||
    tracksOpen() ||
    playlistOpen() ||
    subtitleStudioOpen() ||
    error() !== null;

  const autoHide = createControlsAutoHide({
    autoHideMs: AUTO_HIDE_MS,
    isPinned: isControlsPinned,
    onWakeSync: () => {
      if (position() !== latestPosition) position.set(latestPosition);
      if (buffered() !== latestBuffered) buffered.set(latestBuffered);
    },
  });
  const controlsVisible = autoHide.visible;
  const keepControlsAwake = autoHide.wake;
  const resetTransientControls = () => {
    speedOpen.set(false);
    tracksOpen.set(false);
    hoveringBar.set(false);
    scrubbing.set(false);
  };
  const hideControlsNow = () => autoHide.hideNow(resetTransientControls);
  const toggleControlsVisibility = () => autoHide.toggle(resetTransientControls);
  const handleStageMouseMove = autoHide.onMouseMove;
  const handleStageMouseLeave = () =>
    autoHide.onMouseLeave(() => hoveringBar.set(false));

  let playerAlive = true;
  cleanup(() => {
    playerAlive = false;
  });

  // ==========================================================================
  // Progress Persistence (30s interval, Pause, Episode Switch, Exit, 95% clear)
  // ==========================================================================

  function persistCurrentProgress() {
    persistPlaybackProgress(currentVideo(), latestPosition, duration());
  }

  const saveInterval = setInterval(() => {
    if (playing()) persistCurrentProgress();
  }, SAVE_INTERVAL_MS);

  // ==========================================================================
  // Subtitle Controller & Audio Selection
  // ==========================================================================

  const subtitleController = createPlayerSubtitleController({
    commands,
    currentVideo,
    matchedExternalSubs,
    subtitleGroups,
    selectedSubtitleId,
    setSelectedSubtitleId: (id) => selectedSubtitleId.set(id),
    listFolderOnce: (folderId) => driveStore.listFolderOnce(folderId),
    showHud,
  });

  function applyAudioChoice(choice: AudioChoice) {
    selectedAudioId.set(choice.id);
    commands.setAudioTrack(choice.targetId);
    showHud("headphones", t("player.hudAudio", { label: choice.label }));
  }

  // Sync live subtitle style changes into mpv with 50ms trailing throttle during slider drags
  effect(() => {
    const s = subtitleStyleStore.style();
    if (styleTimer !== undefined) clearTimeout(styleTimer);
    styleTimer = setTimeout(() => {
      styleTimer = undefined;
      commands.setSubtitleStyle(s);
    }, 50);
  });

  function prefetchNextEpisode() {
    if (!hasNext()) return;
    const nextVid = playlist()[currentIndex() + 1];
    if (!nextVid || nextVid.id === lastPrefetchedNextId) return;
    lastPrefetchedNextId = nextVid.id;
    prefetchEpisodeResources(nextVid, folderItems(), () => playerAlive);
  }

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
      void subtitleController.syncCompanionFonts(vid, siblings);
      if (mediaLoaded) {
        void subtitleController.reconcileInitialSubtitle(vid);
        prefetchNextEpisode();
      }
    } catch {
      // Non-fatal: continue playing single video without sibling list
    }
  }

  async function openVideo(
    vid: DriveItem,
    fromBeginning = false,
    explicitResumeSeconds?: number,
    forceRefresh = false,
  ) {
    const seq = ++openSeq;
    mediaLoaded = false;
    latestPosition = 0;
    latestBuffered = 0;
    currentVideo.set(vid);
    loadingStream.set(true);
    buffering.set(true);
    error.set(null);
    duration.set(0);
    buffered.set(0);
    mpvSubtitles.set([]);
    mpvAudio.set([]);
    selectedSubtitleId.set(SUBTITLE_AUTO_ID);
    selectedAudioId.set("");
    resolution.set("");
    subtitleController.resetForVideo(vid.id);

    if (explicitResumeSeconds === undefined) {
      urlRetryCount = 0;
    }

    updateMediaSessionMetadata(vid, t("app.name"));

    // Hydrate folder items when launched from Recent
    void hydrateSiblingsIfNeeded(vid);

    try {
      const url = await graphService.getDownloadUrl(
        vid.id,
        forceRefresh ? { forceRefresh: true } : undefined,
      );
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

      latestPosition = startSeconds;
      position.set(startSeconds);
      loadingStream.set(false);
      if (mpvRef) {
        pendingOpen = null;
        commands.setSubtitleStyle(subtitleStyleStore.style());
        commands.setVolume(volume());
        commands.setMuted(muted());
        commands.setRate(rate());
        void subtitleController.syncCompanionFonts(vid, folderItems());
        commands.open({ url, startSeconds, paused: false });
      } else {
        pendingOpen = { url, startSeconds };
      }
      keepControlsAwake();
    } catch (err) {
      if (seq !== openSeq) return;
      loadingStream.set(false);
      buffering.set(false);
      error.set(localizeAppError(err));
    }
  }

  // Launch initial video on mount and switch cleanly when main window launches
  // a new video while this standalone player window is already open.
  let lastLaunchId = props.launchId;
  void openVideo(props.initialVideo, Boolean(props.startFromBeginning));
  effect(() => {
    const nextId = props.launchId;
    if (nextId === undefined || nextId === lastLaunchId) return;
    lastLaunchId = nextId;
    const nextVideo = props.initialVideo;
    const nextPlaylist =
      props.playlist.length > 0 ? props.playlist : [nextVideo];
    const nextFolderItems =
      props.allFolderItems.length > 0 ? props.allFolderItems : [nextVideo];
    const fromBeginning = Boolean(props.startFromBeginning);
    void Promise.resolve().then(() => {
      persistCurrentProgress();
      playlist.set(nextPlaylist);
      folderItems.set(nextFolderItems);
      void openVideo(nextVideo, fromBeginning);
    });
  });

  // ==========================================================================
  // Playback Transport Actions
  // ==========================================================================

  function togglePlay() {
    const nextPaused = playing();
    commands.setPaused(nextPaused);
    playing.set(!nextPaused);
    if (nextPaused) {
      persistCurrentProgress();
      showHud("pause", t("player.hudPaused"));
    } else {
      showHud("play", t("player.hudPlaying"));
    }
    keepControlsAwake();
  }

  function seekTo(seconds: number, hudLabel?: string) {
    const prevPos = latestPosition;
    const dur = duration();
    const clamped =
      dur > 0 ? Math.max(0, Math.min(dur, seconds)) : Math.max(0, seconds);
    latestPosition = clamped;
    position.set(clamped);
    commands.seek(clamped);
    if (hudLabel) {
      showHud(clamped >= prevPos ? "fastForward" : "rewind", hudLabel);
    }
    keepControlsAwake();
  }

  function seekBy(deltaSeconds: number) {
    const target = latestPosition + deltaSeconds;
    const dur = duration();
    const clamped =
      dur > 0 ? Math.max(0, Math.min(dur, target)) : Math.max(0, target);
    latestPosition = clamped;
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
      showHud(
        clamped <= 0 ? "mute" : "volume",
        t("player.hudVolume", { percent: clamped }),
      );
    }
    keepControlsAwake();
  }

  function toggleMute() {
    const next = !muted();
    muted.set(next);
    commands.setMuted(next);
    if (!next && volume() <= 0) {
      volume.set(50);
      commands.setVolume(50);
    }
    showHud(
      next ? "mute" : "volume",
      next ? t("player.hudMuted") : t("player.hudVolume", { percent: volume() }),
    );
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
    isFocused: () => win?.state()?.focused ?? true,
    isModalOpen: () => subtitleStudioOpen() || speedOpen() || tracksOpen(),
    onTogglePlay: togglePlay,
    onSeekBy: seekBy,
    onStepVolume: (delta) => setVolumeLevel(volume() + delta, true),
    onToggleMute: toggleMute,
    onToggleFullscreen: toggleFullscreen,
    onCycleSubtitle: () => subtitleController.cycleSubtitle(),
    onToggleControls: toggleControlsVisibility,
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
    if (hudTimer !== undefined) clearTimeout(hudTimer);
    if (styleTimer !== undefined) clearTimeout(styleTimer);
    if (singleClickTimer !== undefined) clearTimeout(singleClickTimer);
    persistCurrentProgress();
    commands.stop();
  });

  // ==========================================================================
  // Surface Mouse Interactions (Click = Play/Pause, DblClick = Fullscreen, Wheel = Volume)
  // ==========================================================================

  function handleSurfacePress(e: PressEvent) {
    keepControlsAwake();
    if (Date.now() - lastPopoverClosedAt < 120) {
      return;
    }
    if (speedOpen() || tracksOpen()) {
      speedOpen.set(false);
      tracksOpen.set(false);
      lastPopoverClosedAt = Date.now();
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
    }, 160);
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
        onMouseMove={handleStageMouseMove}
        onMouseLeave={handleStageMouseLeave}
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
          onRef={(node) => {
            mpvRef = node;
            commands.setSubtitleStyle(subtitleStyleStore.style());
            commands.setVolume(volume());
            commands.setMuted(muted());
            commands.setRate(rate());
            void subtitleController.syncCompanionFonts(currentVideo(), folderItems());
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
            mediaLoaded = true;
            duration.set(ev.duration > 0 ? ev.duration : 0);
            if (ev.width > 0 && ev.height > 0) {
              resolution.set(`${ev.width}×${ev.height}`);
            }
            buffering.set(false);
            playing.set(true);
            void subtitleController.reconcileInitialSubtitle(currentVideo());
            prefetchNextEpisode();
          }}
          onProgress={(ev) => {
            latestPosition = ev.position;
            latestBuffered = ev.buffered;
            if (ev.duration > 0 && Math.abs(ev.duration - duration()) >= 0.5) {
              duration.set(ev.duration);
            }
            if (controlsVisible()) {
              position.set(ev.position);
              buffered.set(ev.buffered);
            }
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
            if (mediaLoaded) {
              void subtitleController.reconcileInitialSubtitle(currentVideo());
            }
          }}
          onEnd={(ev) => {
            const vid = currentVideo();
            if (ev.reason === "eof") {
              void playbackStore.clearProgress(vid.id);
              if (hasNext()) {
                toastStore.show(t("player.toastPlayingNext"));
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
              showHud("refresh", t("player.hudRefreshingStream"));
              const resumePos = latestPosition > 0 ? latestPosition : undefined;
              void openVideo(vid, false, resumePos, true);
              return;
            }
            buffering.set(false);
            playing.set(false);
            error.set(ev.message || t("player.mpvDecodeFailed"));
          }}
        />

        {/* Click / Double-Click / Wheel Hit Surface over Video (under chrome bars & playlist drawer) */}
        <View
          onPress={handleSurfacePress}
          onWheel={handleSurfaceWheel}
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
            if (!open && speedOpen()) lastPopoverClosedAt = Date.now();
            speedOpen.set(open);
            if (open) tracksOpen.set(false);
          }}
          onTracksOpenChange={(open) => {
            if (!open && tracksOpen()) lastPopoverClosedAt = Date.now();
            tracksOpen.set(open);
            if (open) speedOpen.set(false);
          }}
          onHoverBarChange={(hover) => hoveringBar.set(hover)}
          onScrubbingChange={(s) => scrubbing.set(s)}
          onBack={exitPlayer}
          onRetry={() => {
            urlRetryCount = 0;
            const resumePos = latestPosition > 0 ? latestPosition : undefined;
            void openVideo(currentVideo(), false, resumePos, true);
          }}
          onTogglePlay={togglePlay}
          onPrev={playPrev}
          onNext={playNext}
          onSeek={(sec) => seekTo(sec)}
          onVolumeChange={(v) => setVolumeLevel(v, false)}
          onToggleMute={toggleMute}
          onRateChange={setPlaybackRate}
          onSelectSubtitle={(choice) =>
            void subtitleController.applyChoice(choice, true)
          }
          onSelectAudio={applyAudioChoice}
          onToggleFullscreen={toggleFullscreen}
          onTogglePlaylist={() => playlistOpen.update((v) => !v)}
          onSelectPlaylistItem={switchEpisode}
          onOpenSubtitleStyle={() => subtitleStudioOpen.set(true)}
          onHideControls={hideControlsNow}
        />
      </View>

      {/* Live Subtitle Style Studio Modal */}
      <SubtitleStyleDialog
        open={subtitleStudioOpen()}
        closeOnEscape={false}
        onClose={() => subtitleStudioOpen.set(false)}
      />
    </View>
  );
}
