/**
 * [INPUT]: depends on assets/fonts/smartisan_glyphs.ttf asset import and registerFont from nsh
 * [OUTPUT]: exports GLYPH_FONT_FAMILY, ensureGlyphFont(), SGlyphs Unicode table, and SGlyphName type
 * [POS]: icon glyph registry in src/theme/, consumed by SGlyph and all Smartisan UI components
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

import { registerFont } from "nsh";
import bundledGlyphFont from "../../assets/fonts/smartisan_glyphs.ttf";
import bundledGlyphFontUrl from "../../assets/fonts/smartisan_glyphs.ttf?url";

/** Registered family name for SmartisanGlyphs (Phosphor filled weight). */
export const GLYPH_FONT_FAMILY: string = bundledGlyphFont || "SmartisanGlyphs";

let fontRegisterPromise: Promise<string> | null = null;

/**
 * Ensures the SmartisanGlyphs font is registered in the runtime text engine.
 * Safe to call multiple times; caches the resolved family name.
 */
export function ensureGlyphFont(): Promise<string> {
  if (!fontRegisterPromise) {
    fontRegisterPromise = registerFont(bundledGlyphFontUrl)
      .then((res) => res.family || GLYPH_FONT_FAMILY)
      .catch(() => GLYPH_FONT_FAMILY);
  }
  return fontRegisterPromise;
}

/**
 * Exact Unicode Private Use Area codepoints matching lib/smartisan/smartisan_glyphs.dart.
 */
export const SGlyphs = {
  home: "\uE000",
  homeSimple: "\uE001",
  dynamic: "\uE002",
  user: "\uE003",
  search: "\uE004",
  arrowLeft: "\uE005",
  more: "\uE006",
  moreVertical: "\uE007",
  caretRight: "\uE008",
  caretDown: "\uE009",
  caretUp: "\uE00A",
  caretLeft: "\uE00B",
  star: "\uE00F",
  clock: "\uE018",
  history: "\uE019",
  timer: "\uE01B",
  download: "\uE01D",
  cloudDownload: "\uE021",
  settings: "\uE022",
  play: "\uE025",
  pause: "\uE026",
  playCircle: "\uE027",
  tv: "\uE028",
  category: "\uE02B",
  film: "\uE02C",
  filter: "\uE02E",
  sortAscending: "\uE02F",
  sortDescending: "\uE030",
  trash: "\uE031",
  edit: "\uE032",
  close: "\uE033",
  closeCircle: "\uE034",
  add: "\uE035",
  minus: "\uE037",
  check: "\uE039",
  checkCircle: "\uE03A",
  info: "\uE03B",
  warning: "\uE03C",
  warningCircle: "\uE03D",
  question: "\uE03E",
  lock: "\uE03F",
  eye: "\uE040",
  eyeSlash: "\uE041",
  link: "\uE042",
  openExternal: "\uE043",
  image: "\uE045",
  folder: "\uE046",
  cloud: "\uE047",
  refresh: "\uE048",
  undo: "\uE049",
  copy: "\uE04A",
  bookmark: "\uE04B",
  headphones: "\uE055",
  volume: "\uE056",
  mute: "\uE057",
  fullscreen: "\uE058",
  fullscreenExit: "\uE059",
  pip: "\uE05A",
  speed: "\uE05B",
  subtitles: "\uE05C",
  hd: "\uE05D",
  sliders: "\uE05E",
  list: "\uE05F",
  listNumbers: "\uE060",
  grid: "\uE061",
  calendar: "\uE062",
  shield: "\uE065",
  key: "\uE066",
  sun: "\uE068",
  moon: "\uE069",
  palette: "\uE06A",
  translate: "\uE06B",
  desktop: "\uE06F",
  signOut: "\uE070",
  arrowUp: "\uE079",
  arrowDown: "\uE07A",
  arrowsDownUp: "\uE07D",
  repeat: "\uE07F",
  skipNext: "\uE081",
  skipPrevious: "\uE082",
  rewind: "\uE083",
  fastForward: "\uE084",
  queue: "\uE085",
  playlist: "\uE086",
  textSize: "\uE097",
  file: "\uE09E",
  loading: "\uE0A2",
} as const;

export type SGlyphName = keyof typeof SGlyphs;
