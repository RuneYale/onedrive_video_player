/**
 * [INPUT]: depends on localizeSubtitleChoiceLabel, t from ../i18n; depends on DriveItem from ../models/drive; depends on SubtitleChoice, SubtitleChoiceGroups from ../models/subtitle; depends on graphService from ../services/graphService; depends on SUBTITLE_AUTO_ID, externalChoiceId, pickSubtitleForAutoLoad from ../services/subtitleService; depends on playbackStore from ../stores/playbackStore; depends on SGlyphName from ../theme/glyphs; depends on toastStore from ../components/SControls; depends on createMpvCommands from ./MpvVideoView
 * [OUTPUT]: exports createPlayerSubtitleController factory and PlayerSubtitleController interface
 * [POS]: subtitle selection, preference persistence, and async track/external-sub reconciliation controller in src/player/, used by PlayerPage
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { localizeSubtitleChoiceLabel, t } from "../i18n";
import type { DriveItem } from "../models/drive";
import type { SubtitleChoice, SubtitleChoiceGroups } from "../models/subtitle";
import { graphService } from "../services/graphService";
import {
  SUBTITLE_AUTO_ID,
  externalChoiceId,
  pickSubtitleForAutoLoad,
} from "../services/subtitleService";
import { playbackStore } from "../stores/playbackStore";
import type { SGlyphName } from "../theme/glyphs";
import { toastStore } from "../components/SControls";
import type { createMpvCommands } from "./MpvVideoView";

export interface PlayerSubtitleControllerDeps {
  commands: ReturnType<typeof createMpvCommands>;
  currentVideo: () => DriveItem;
  matchedExternalSubs: () => DriveItem[];
  subtitleGroups: () => SubtitleChoiceGroups;
  selectedSubtitleId: () => string;
  setSelectedSubtitleId: (id: string) => void;
  showHud: (icon: SGlyphName, label: string) => void;
}

export interface PlayerSubtitleController {
  resetForVideo: (videoId: string) => void;
  applyChoice: (choice: SubtitleChoice, savePreference?: boolean) => Promise<void>;
  reconcileInitialSubtitle: (vid: DriveItem) => Promise<void>;
  cycleSubtitle: () => void;
}

export function createPlayerSubtitleController(
  deps: PlayerSubtitleControllerDeps,
): PlayerSubtitleController {
  let activeVideoId = "";
  let userSelected = false;
  let lastAppliedChoiceId: string | null = null;
  let savedPrefVideoId: string | null = null;
  let savedPrefPromise: Promise<string | null> | null = null;

  function resetForVideo(videoId: string): void {
    activeVideoId = videoId;
    userSelected = false;
    lastAppliedChoiceId = null;
    savedPrefVideoId = null;
    savedPrefPromise = null;
  }

  function getSavedPreference(videoId: string): Promise<string | null> {
    if (savedPrefVideoId !== videoId || !savedPrefPromise) {
      savedPrefVideoId = videoId;
      savedPrefPromise = playbackStore
        .getSubtitlePreference(videoId)
        .catch(() => null);
    }
    return savedPrefPromise;
  }

  async function applyChoice(
    choice: SubtitleChoice,
    savePreference = true,
  ): Promise<void> {
    const vid = deps.currentVideo();
    if (savePreference) {
      userSelected = true;
      void playbackStore.saveSubtitlePreference(vid.id, choice.id);
    }

    lastAppliedChoiceId = choice.id;
    deps.setSelectedSubtitleId(choice.id);

    if (choice.kind === "off") {
      deps.commands.setSubtitleTrack("no");
      return;
    }

    if (choice.kind === "auto") {
      const autoExt = pickSubtitleForAutoLoad(vid, deps.matchedExternalSubs());
      if (autoExt) {
        try {
          const subUrl = await graphService.getDownloadUrl(autoExt.id);
          if (deps.currentVideo().id !== vid.id) return;
          deps.commands.loadExternalSubtitle(subUrl, autoExt.name);
          return;
        } catch {
          // Fall through to embedded auto selection
        }
      }
      deps.commands.setSubtitleTrack("auto");
      return;
    }

    if (choice.kind === "embedded" && choice.targetId) {
      deps.commands.setSubtitleTrack(choice.targetId);
      return;
    }

    if (choice.kind === "external" && choice.targetId) {
      try {
        const subUrl = await graphService.getDownloadUrl(choice.targetId);
        if (deps.currentVideo().id !== vid.id) return;
        deps.commands.loadExternalSubtitle(subUrl, choice.detail ?? choice.label);
      } catch {
        toastStore.show(t("player.toastExternalSubFailed"));
      }
    }
  }

  async function reconcileInitialSubtitle(vid: DriveItem): Promise<void> {
    if (userSelected || vid.id !== activeVideoId) return;

    const savedId = await getSavedPreference(vid.id);
    if (userSelected || deps.currentVideo().id !== vid.id) return;

    const groups = deps.subtitleGroups();
    const allChoices = groups.groups.flatMap((g) => g.choices);

    // 1. Honor saved preference as soon as the referenced choice is available
    if (savedId) {
      const matched = allChoices.find((c) => c.id === savedId);
      if (matched) {
        if (lastAppliedChoiceId !== matched.id) {
          await applyChoice(matched, false);
        }
        return;
      }
      // Saved embedded/external track hasn't arrived yet: keep temporary auto until it does
      if (lastAppliedChoiceId === null) {
        lastAppliedChoiceId = SUBTITLE_AUTO_ID;
        deps.setSelectedSubtitleId(SUBTITLE_AUTO_ID);
        deps.commands.setSubtitleTrack("auto");
      }
      return;
    }

    // 2. Default auto-load priority: external best match, otherwise mpv auto
    const autoExt = pickSubtitleForAutoLoad(vid, deps.matchedExternalSubs());
    if (autoExt) {
      const extChoice = groups.external.find(
        (c) => c.id === externalChoiceId(autoExt.id),
      );
      if (extChoice) {
        if (lastAppliedChoiceId !== extChoice.id) {
          await applyChoice(extChoice, false);
        }
        return;
      }
    }

    if (lastAppliedChoiceId === null) {
      lastAppliedChoiceId = SUBTITLE_AUTO_ID;
      deps.setSelectedSubtitleId(SUBTITLE_AUTO_ID);
      deps.commands.setSubtitleTrack("auto");
    }
  }

  function cycleSubtitle(): void {
    const flat = deps.subtitleGroups().groups.flatMap((g) => g.choices);
    if (flat.length === 0) return;
    const idx = flat.findIndex((c) => c.id === deps.selectedSubtitleId());
    const next = flat[(idx + 1) % flat.length];
    void applyChoice(next, true);
    deps.showHud(
      "subtitles",
      t("player.hudSubtitles", { label: localizeSubtitleChoiceLabel(next) }),
    );
  }

  return {
    resetForVideo,
    applyChoice,
    reconcileInitialSubtitle,
    cycleSubtitle,
  };
}
