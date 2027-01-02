/**
 * [INPUT]: depends on View, Text, Scroll, signal, computed, effect, cleanup from nsh; depends on BackHandler, Haptics from nsh/mobile; depends on localizeAppError, t from ../i18n; depends on DriveItem, isVideoFile from ../models/drive; depends on isPlaybackFinished, PLAYBACK_MIN_SAVE_SECONDS from ../models/playback; depends on AudioChoice, MpvTrack, SubtitleChoiceGroups from ../models/subtitle; depends on graphService from ../services/graphService; depends on matchExternalSubtitles, buildSubtitleChoices, buildAudioChoices, SUBTITLE_AUTO_ID, audioChoiceId from ../services/subtitleService; depends on driveStore, playbackStore, subtitleStyleStore from ../stores/; depends on PLAYER_SURFACE, SRadii, palette from ../theme/smartisan; depends on safeTopInset, safeBottomInset from ../utils/platform; depends on SGlyph, SubtitleStyleDialog, toastStore from ../components/; depends on MpvVideoView, createMpvCommands, PlayerSeekBar, PLAYBACK_RATES, createPlayerSubtitleController, persistPlaybackProgress, prefetchEpisodeResources, updateMediaSessionMetadata from ../player/
 * [OUTPUT]: exports MobilePlayerPage touch-first Android/mobile libmpv playback screen
 * [POS]: active mobile video playback screen in src/pages/, rendered full-screen by App.tsx when a video is launched from MobileShell
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { Text, View, cleanup, computed, effect, signal } from "nsh";
import type { NativeComponentRef } from "nsh";
import { BackHandler, Haptics } from "nsh/mobile";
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
import { PLAYER_SURFACE, SRadii, palette } from "../theme/smartisan";
import { toastStore } from "../components/SControls";
import { SGlyph } from "../components/SGlyph";
import { SubtitleStyleDialog } from "../components/SubtitleStyleStudio";
import { MpvVideoView, createMpvCommands } from "../player/MpvVideoView";
import { MobilePlayerControls } from "../player/MobilePlayerControls";
import { MobilePlayerGestureLayer } from "../player/MobilePlayerGestureLayer";
import {
  MobilePlayerSheets,
  type MobileSheetKind,
} from "../player/MobilePlayerSheets";
import {
  persistPlaybackProgress,
  prefetchEpisodeResources,
  updateMediaSessionMetadata,
} from "../player/playerStreamHelpers";
import { createPlayerSubtitleController } from "../player/playerSubtitleController";
import type { PlayerPageProps } from "./PlayerPage";

const AUTO_HIDE_MS = 3500;
const SAVE_INTERVAL_MS = 30_000;

export function MobilePlayerPage(props: PlayerPageProps) {
  let mpvRef: NativeComponentRef | null = null;
  let pendingOpen: { url: string; startSeconds: number } | null = null;
  const commands = createMpvCommands(() => mpvRef);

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
  const brightness = signal(0.6);
  const rate = signal(1.0);
  const resolution = signal<string>("");

  const mpvSubtitles = signal<MpvTrack[]>([]);
  const mpvAudio = signal<MpvTrack[]>([]);
  const selectedSubtitleId = signal<string>(SUBTITLE_AUTO_ID);
  const selectedAudioId = signal<string>("");

  const controlsVisible = signal(true);
  const locked = signal(false);
  const isLandscape = signal(true);
  const scrubbing = signal(false);
  const activeSheet = signal<MobileSheetKind>("none");
  const subtitleStudioOpen = signal(false);

  let openSeq = 0;
  let mediaLoaded = false;
  let urlRetryCount = 0;
  let latestPosition = 0;
  let latestBuffered = 0;
  let baseRateBeforeBoost = 1.0;
  let lastPrefetchedNextId: string | null = null;
  let hideTimer: number | undefined;

  const currentIndex = computed<number>(() =>
    playlist().findIndex((item) => item.id === currentVideo().id),
  );
  const hasPrev = computed<boolean>(() => currentIndex() > 0);
  const hasNext = computed<boolean>(
    () => currentIndex() >= 0 && currentIndex() < playlist().length - 1,
  );
  const externalSubtitles = computed(() =>
    matchExternalSubtitles(currentVideo(), folderItems()),
  );
  const subtitleGroups = computed<SubtitleChoiceGroups>(() =>
    buildSubtitleChoices(mpvSubtitles(), externalSubtitles(), currentVideo()),
  );
  const audioChoices = computed<AudioChoice[]>(() =>
    buildAudioChoices(mpvAudio()),
  );

  function saveProgress(forceClearIfFinished = false) {
    if (!mediaLoaded) return;
    if (forceClearIfFinished) {
      void playbackStore.clearProgress(currentVideo().id);
      return;
    }
    persistPlaybackProgress(currentVideo(), latestPosition, duration());
  }

  function scheduleAutoHide() {
    if (hideTimer !== undefined) clearTimeout(hideTimer);
    if (
      !playing() ||
      scrubbing() ||
      activeSheet() !== "none" ||
      subtitleStudioOpen() ||
      error() !== null
    ) {
      return;
    }
    hideTimer = setTimeout(() => {
      controlsVisible.set(false);
    }, AUTO_HIDE_MS) as unknown as number;
  }

  function toggleControls() {
    const next = !controlsVisible();
    controlsVisible.set(next);
    if (next) scheduleAutoHide();
  }

  const subtitles = createPlayerSubtitleController({
    commands,
    currentVideo: () => currentVideo(),
    matchedExternalSubs: () => externalSubtitles(),
    subtitleGroups: () => subtitleGroups(),
    selectedSubtitleId: () => selectedSubtitleId(),
    setSelectedSubtitleId: (id) => selectedSubtitleId.set(id),
    listFolderOnce: (folderId) => driveStore.listFolderOnce(folderId),
    showHud: (_icon, label) => toastStore.show(label),
  });

  function selectAudioChoice(choice: AudioChoice) {
    selectedAudioId.set(choice.id);
    commands.setAudioTrack(choice.targetId);
    activeSheet.set("none");
  }

  async function openVideo(video: DriveItem, startFromBeginning = false) {
    const seq = ++openSeq;
    mediaLoaded = false;
    urlRetryCount = 0;
    latestPosition = 0;
    latestBuffered = 0;
    lastPrefetchedNextId = null;
    subtitles.resetForVideo(video.id);

    currentVideo.set(video);
    loadingStream.set(true);
    buffering.set(true);
    error.set(null);
    position.set(0);
    duration.set(0);
    buffered.set(0);
    resolution.set("");
    mpvSubtitles.set([]);
    mpvAudio.set([]);
    selectedSubtitleId.set(SUBTITLE_AUTO_ID);
    selectedAudioId.set("");
    controlsVisible.set(true);

    updateMediaSessionMetadata(video, t("app.name"));

    if (video.parentId && folderItems().length <= 1) {
      void driveStore
        .listFolderOnce(video.parentId)
        .then((items) => {
          if (seq !== openSeq || items.length === 0) return;
          folderItems.set(items);
          const videos = items.filter((it) => !it.isFolder && isVideoFile(it.name));
          if (videos.length > 0 && playlist().length <= 1) {
            playlist.set(videos);
          }
          if (mediaLoaded) {
            void subtitles.syncCompanionFonts(video, items);
            void subtitles.reconcileInitialSubtitle(video);
          }
        })
        .catch(() => {});
    }

    const saved = startFromBeginning ? undefined : playbackStore.getProgress(video.id);
    const resumeSeconds =
      saved && !isPlaybackFinished(saved) && saved.position >= PLAYBACK_MIN_SAVE_SECONDS
        ? saved.position
        : 0;

    try {
      const url = await graphService.getDownloadUrl(video.id);
      if (seq !== openSeq) return;
      loadingStream.set(false);
      if (mpvRef) {
        commands.open({ url, startSeconds: resumeSeconds, paused: false });
      } else {
        pendingOpen = { url, startSeconds: resumeSeconds };
      }
      void subtitles.syncCompanionFonts(video, folderItems());
    } catch (err) {
      if (seq !== openSeq) return;
      loadingStream.set(false);
      buffering.set(false);
      error.set(localizeAppError(err));
    }
  }

  function togglePlayPause() {
    Haptics.selection();
    const nextPaused = playing();
    commands.setPaused(nextPaused);
    controlsVisible.set(true);
    scheduleAutoHide();
  }

  function seekTo(seconds: number) {
    const dur = duration();
    const clamped =
      dur > 0 ? Math.max(0, Math.min(dur, seconds)) : Math.max(0, seconds);
    latestPosition = clamped;
    position.set(clamped);
    commands.seek(clamped);
    controlsVisible.set(true);
    scheduleAutoHide();
  }

  function seekRelative(delta: number) {
    Haptics.impact("light");
    seekTo(latestPosition + delta);
  }

  function setPlaybackRate(nextRate: number) {
    rate.set(nextRate);
    baseRateBeforeBoost = nextRate;
    commands.setRate(nextRate);
    activeSheet.set("none");
    toastStore.show(`${nextRate}x`);
  }

  function handleVolumeChange(nextVol: number) {
    volume.set(nextVol);
    commands.setVolume(nextVol);
    if (nextVol > 0) commands.setMuted(false);
  }

  function handleBrightnessChange(nextLevel: number) {
    brightness.set(nextLevel);
    commands.setBrightness(nextLevel);
  }

  function handleTempSpeedChange(active: boolean, boostRate: number) {
    if (active) {
      baseRateBeforeBoost = rate();
      commands.setRate(boostRate);
    } else {
      commands.setRate(baseRateBeforeBoost);
    }
  }

  function toggleOrientation() {
    Haptics.selection();
    const nextLandscape = !isLandscape();
    isLandscape.set(nextLandscape);
    commands.setOrientation(nextLandscape ? "landscape" : "portrait");
    commands.setImmersive(nextLandscape);
    controlsVisible.set(true);
    scheduleAutoHide();
  }

  function toggleLock() {
    Haptics.selection();
    const nextLocked = !locked();
    locked.set(nextLocked);
    controlsVisible.set(true);
    scheduleAutoHide();
  }

  function playIndex(idx: number) {
    const list = playlist();
    if (idx < 0 || idx >= list.length) return;
    saveProgress();
    activeSheet.set("none");
    void openVideo(list[idx], false);
  }

  function handleExit() {
    saveProgress();
    commands.setKeepScreenOn(false);
    commands.setImmersive(false);
    commands.setBrightness(-1);
    commands.setOrientation("auto");
    commands.stop();
    props.onClose();
  }

  // Android Back button: unlock / close overlay sheet first, otherwise exit player.
  const unsubscribeBack = BackHandler.on("press", () => {
    if (locked()) {
      locked.set(false);
      controlsVisible.set(true);
      return true;
    }
    if (subtitleStudioOpen()) {
      subtitleStudioOpen.set(false);
      return true;
    }
    if (activeSheet() !== "none") {
      activeSheet.set("none");
      return true;
    }
    handleExit();
    return true;
  });

  // Sync subtitle appearance changes directly to libmpv.
  effect(() => {
    const style = subtitleStyleStore.style();
    commands.setSubtitleStyle(style);
  });

  // Periodic resume save every 30s.
  const saveTimer = setInterval(() => {
    if (playing() && mediaLoaded) {
      saveProgress();
    }
  }, SAVE_INTERVAL_MS);

  cleanup(() => {
    unsubscribeBack();
    clearInterval(saveTimer);
    if (hideTimer !== undefined) clearTimeout(hideTimer);
    saveProgress();
    commands.stop();
  });

  void openVideo(props.initialVideo, props.startFromBeginning ?? false);

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        height: "100%",
        backgroundColor: PLAYER_SURFACE,
        position: "relative",
      }}
    >
      {/* Native Android SurfaceView + libmpv.so video surface */}
      <MpvVideoView
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
        }}
        subtitleStyleJson={JSON.stringify(subtitleStyleStore.style())}
        onRef={(node: NativeComponentRef) => {
          mpvRef = node;
          if (node) {
            commands.setKeepScreenOn(true);
            commands.setOrientation(isLandscape() ? "landscape" : "portrait");
            commands.setImmersive(isLandscape());
            if (pendingOpen) {
              const req = pendingOpen;
              pendingOpen = null;
              commands.open({
                url: req.url,
                startSeconds: req.startSeconds,
                paused: false,
              });
            }
          }
        }}
        onLoad={(e) => {
          mediaLoaded = true;
          loadingStream.set(false);
          buffering.set(false);
          error.set(null);
          if (e.duration > 0) duration.set(e.duration);
          if (e.width > 0 && e.height > 0) {
            resolution.set(`${e.width}×${e.height}`);
          }
          const vid = currentVideo();
          void subtitles.syncCompanionFonts(vid, folderItems());
          void subtitles.reconcileInitialSubtitle(vid);
        }}
        onProgress={(e) => {
          latestPosition = e.position;
          latestBuffered = e.buffered;
          if (!scrubbing()) {
            position.set(e.position);
          }
          if (e.duration > 0) duration.set(e.duration);
          buffered.set(e.buffered);

          // Prefetch next episode in the final 45 seconds.
          const dur = duration();
          const idx = currentIndex();
          if (
            dur > 60 &&
            dur - e.position <= 45 &&
            idx >= 0 &&
            idx + 1 < playlist().length
          ) {
            const nextItem = playlist()[idx + 1];
            if (lastPrefetchedNextId !== nextItem.id) {
              lastPrefetchedNextId = nextItem.id;
              const seq = openSeq;
              prefetchEpisodeResources(nextItem, folderItems(), () => seq === openSeq);
            }
          }
        }}
        onBuffer={(e) => {
          buffering.set(e.buffering);
        }}
        onState={(e) => {
          const wasPlaying = playing();
          playing.set(e.playing);
          volume.set(Math.round(e.volume));
          rate.set(e.rate);
          if (wasPlaying && !e.playing && mediaLoaded) {
            saveProgress();
          }
          if (e.playing) {
            scheduleAutoHide();
          } else {
            controlsVisible.set(true);
          }
        }}
        onTracks={(e) => {
          mpvSubtitles.set(e.subtitles);
          mpvAudio.set(e.audio);
          const activeAudio = e.audio.find((tr) => tr.selected);
          if (activeAudio) {
            selectedAudioId.set(audioChoiceId(activeAudio.id));
          }
          if (mediaLoaded) {
            void subtitles.reconcileInitialSubtitle(currentVideo());
          }
        }}
        onEnd={(e) => {
          if (e.reason === "eof") {
            saveProgress(true);
            if (hasNext()) {
              playIndex(currentIndex() + 1);
            } else {
              controlsVisible.set(true);
            }
          }
        }}
        onError={(e) => {
          if (urlRetryCount === 0 && !mediaLoaded) {
            urlRetryCount += 1;
            const resumeAt = latestPosition;
            void graphService
              .getDownloadUrl(currentVideo().id, { forceRefresh: true })
              .then((freshUrl) => {
                commands.open({
                  url: freshUrl,
                  startSeconds: resumeAt,
                  paused: false,
                });
              })
              .catch(() => {
                buffering.set(false);
                error.set(e.message);
                controlsVisible.set(true);
              });
            return;
          }
          buffering.set(false);
          error.set(e.message);
          controlsVisible.set(true);
        }}
      />

      {/* Full-surface touch gesture & HUD layer (tap, double-tap, 2x long-press, seek/brightness/volume swipe) */}
      <MobilePlayerGestureLayer
        locked={locked()}
        position={position()}
        duration={duration()}
        volume={volume()}
        brightness={brightness()}
        onToggleControls={toggleControls}
        onTogglePlayPause={togglePlayPause}
        onSeekRelative={seekRelative}
        onSeekCommit={seekTo}
        onVolumeChange={handleVolumeChange}
        onBrightnessChange={handleBrightnessChange}
        onTempSpeedChange={handleTempSpeedChange}
      />

      {/* Loading / Buffering Indicator */}
      <If when={(loadingStream() || buffering()) && !error()}>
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
              paddingHorizontal: 18,
              paddingVertical: 12,
              borderRadius: SRadii.lg,
              backgroundColor: "rgba(12, 12, 18, 0.78)",
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
            }}
          >
            <SGlyph name="loading" size={18} color="#FFFFFF" spin />
            <Text style={{ fontSize: 13, color: "#FFFFFF", userSelect: "none" }}>
              {loadingStream() ? t("player.preparingStream") : t("player.buffering")}
            </Text>
          </View>
        </View>
      </If>

      {/* Error State Overlay */}
      <If when={error() !== null}>
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            backgroundColor: "rgba(11, 11, 15, 0.84)",
            gap: 12,
          }}
        >
          <SGlyph name="warning" size={32} color="#F59E0B" />
          <Text
            style={{
              fontSize: 14,
              color: "#FFFFFF",
              textAlign: "center",
              userSelect: "none",
            }}
          >
            {error() ?? ""}
          </Text>
          <View style={{ flexDirection: "row", gap: 12 }}>
            <View
              onPress={() => void openVideo(currentVideo(), false)}
              style={{
                paddingHorizontal: 18,
                paddingVertical: 9,
                borderRadius: SRadii.md,
                backgroundColor: palette().accent,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: "#FFFFFF" }}>
                {t("common.retry")}
              </Text>
            </View>
            <View
              onPress={handleExit}
              style={{
                paddingHorizontal: 18,
                paddingVertical: 9,
                borderRadius: SRadii.md,
                backgroundColor: "rgba(255, 255, 255, 0.14)",
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: "#FFFFFF" }}>
                {t("common.back")}
              </Text>
            </View>
          </View>
        </View>
      </If>

      {/* Top Bar, Bottom Transport Bar & Lock-Screen Overlay */}
      <MobilePlayerControls
        visible={controlsVisible()}
        locked={locked()}
        isLandscape={isLandscape()}
        title={currentVideo().name}
        resolution={resolution()}
        playing={playing()}
        position={position()}
        duration={duration()}
        buffered={buffered()}
        rate={rate()}
        hasPrev={hasPrev()}
        hasNext={hasNext()}
        hasPlaylist={playlist().length > 1}
        onExit={handleExit}
        onToggleLock={toggleLock}
        onOpenSubtitleStudio={() => subtitleStudioOpen.set(true)}
        onScrubbingChange={(active) => scrubbing.set(active)}
        onSeek={seekTo}
        onSeekRelative={seekRelative}
        onTogglePlayPause={togglePlayPause}
        onPrev={() => playIndex(currentIndex() - 1)}
        onNext={() => playIndex(currentIndex() + 1)}
        onOpenSpeed={() => activeSheet.set("speed")}
        onOpenTracks={() => activeSheet.set("tracks")}
        onOpenPlaylist={() => activeSheet.set("playlist")}
        onToggleOrientation={toggleOrientation}
      />

      {/* Bottom Sheet Overlay (Speed / Tracks / Playlist) */}
      <MobilePlayerSheets
        kind={activeSheet()}
        rate={rate()}
        playlist={playlist()}
        currentVideoId={currentVideo().id}
        currentIndex={currentIndex()}
        subtitleGroups={subtitleGroups()}
        audioChoices={audioChoices()}
        selectedSubtitleId={selectedSubtitleId()}
        selectedAudioId={selectedAudioId()}
        onClose={() => activeSheet.set("none")}
        onSelectRate={setPlaybackRate}
        onSelectSubtitle={(choice) => {
          activeSheet.set("none");
          void subtitles.applyChoice(choice, true);
        }}
        onSelectAudio={selectAudioChoice}
        onSelectPlaylistIndex={playIndex}
      />

      <SubtitleStyleDialog
        open={subtitleStudioOpen()}
        onClose={() => subtitleStudioOpen.set(false)}
      />
    </View>
  );
}
