/**
 * [INPUT]: depends on describe, expect, test from nsh/test; depends on extractSiblingVideos, pickSteppedRate, resolveResumeSeconds from ../src/player/playerLoadHelpers; depends on uiColors from ../src/theme/shadcn
 * [OUTPUT]: smoke tests covering extracted playerLoadHelpers and semantic stage theme token accessors
 * [POS]: tests/ regression tests verifying coding-guide refactoring invariants
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { describe, expect, test } from "nsh/test";
import {
  extractSiblingVideos,
  pickSteppedRate,
  resolveResumeSeconds,
} from "../src/player/playerLoadHelpers";
import { uiColors } from "../src/theme/shadcn";

describe("playerLoadHelpers", () => {
  test("pickSteppedRate steps cleanly within PLAYBACK_RATES bounds", () => {
    expect(pickSteppedRate(1.0, 1)).toBeGreaterThan(1.0);
    expect(pickSteppedRate(1.0, -1)).toBeLessThan(1.0);
    expect(pickSteppedRate(0.1, -1)).toBeGreaterThanOrEqual(0.25);
    expect(pickSteppedRate(99, 1)).toBeLessThanOrEqual(4.0);
  });

  test("resolveResumeSeconds honors explicit timestamp and fromBeginning flag", () => {
    expect(resolveResumeSeconds("v-1", false, 42)).toBe(42);
    expect(resolveResumeSeconds("v-1", false, -5)).toBe(0);
    expect(resolveResumeSeconds("v-1", true)).toBe(0);
  });

  test("extractSiblingVideos filters out folders and subtitle files", () => {
    const videos = extractSiblingVideos([
      { id: "1", name: "Ep01.mp4", isFolder: false },
      { id: "2", name: "Ep01.zh.srt", isFolder: false },
      { id: "3", name: "Fonts", isFolder: true },
      { id: "4", name: "Ep02.mkv", isFolder: false },
    ]);
    expect(videos.map((v) => v.id)).toEqual(["1", "4"]);
  });
});

describe("semantic stage theme tokens", () => {
  test("uiColors exposes non-empty stage tokens for overlays and drawers", () => {
    const colors = uiColors();
    expect(colors.stageSurface.length).toBeGreaterThan(0);
    expect(colors.stagePanel.length).toBeGreaterThan(0);
    expect(colors.stageBorder.length).toBeGreaterThan(0);
    expect(colors.stageText.length).toBeGreaterThan(0);
    expect(colors.stageAccentTint.length).toBeGreaterThan(0);
  });
});
