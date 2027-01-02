/**
 * [INPUT]: none (self-contained prototype icons, simulated OneDrive dataset, and FlClash Liquid Glass reactive state)
 * [OUTPUT]: exposes global ICONS, FOLDERS, VIDEOS, SUB_TRACKS, state, makeArtSvg, renderSwitch, activeVideo, filteredVideos, and subtitleInlineStyle
 * [POS]: data, state, and FlClash primitive helper layer of design/, consumed by render-desktop.js and ui-redesign.js
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

const ICONS = {
  film: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="18" rx="4"/><path d="M7 3v18M17 3v18M2 9h5M17 9h5M2 15h5M17 15h5"/></svg>',
  folder: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M10.2 4H4.5A2.5 2.5 0 0 0 2 6.5v11A2.5 2.5 0 0 0 4.5 20h15a2.5 2.5 0 0 0 2.5-2.5v-9A2.5 2.5 0 0 0 19.5 6h-7.1l-2.2-2Z"/></svg>',
  cloud: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>',
  clock: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  settings: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1.02 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></svg>',
  search: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  play: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5.2v13.6c0 .8.9 1.3 1.6.8l10.6-6.8c.6-.4.6-1.2 0-1.6L8.6 4.4c-.7-.5-1.6 0-1.6.8Z"/></svg>',
  pause: '<svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>',
  prev: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6V6Zm3.5 6 8.5 6V6l-8.5 6Z"/></svg>',
  next: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M16 6h2v12h-2V6ZM6 18l8.5-6L6 6v12Z"/></svg>',
  back: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>',
  chevRight: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>',
  chevDown: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
  grid: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
  list: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>',
  subtitles: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 11h4M14 11h4M6 15h7M16 15h2"/></svg>',
  volume: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"/></svg>',
  playlist: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 6h12M3 12h12M3 18h8M18 14v6l4-3-4-3Z"/></svg>',
  sidebar: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="4" width="18" height="16" rx="3.5"/><path d="M9.5 4v16"/></svg>',
  lock: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  more: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>',
  fullscreen: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>',
  sparkle: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.5 14.4 9.6 21.5 12 14.4 14.4 12 21.5 9.6 14.4 2.5 12 9.6 9.6 12 2.5Z"/></svg>'
};

const FOLDERS = [
  { id: "scifi", name: "科幻电影 4K", count: "12 部视频", modified: "昨天" },
  { id: "anime", name: "日剧与动画番剧", count: "24 集 · 外挂 ASS", modified: "3 天前" },
  { id: "doc", name: "自然与地理纪录片", count: "8 部视频", modified: "上周" },
  { id: "live", name: "演唱会蓝光原盘", count: "5 部视频", modified: "2 周前" }
];

const VIDEOS = [
  {
    id: "v1",
    title: "Interstellar.2014.IMAX.2160p.UHD.HEVC.10bit.mkv",
    cleanTitle: "星际穿越 Interstellar (2014) · IMAX 4K",
    size: "18.4\u00A0GB",
    modified: "昨天",
    duration: "02:49:04",
    pos: "01:14:22",
    progress: 0.44,
    subs: "外挂双语 ASS",
    res: "3840×2160 · HEVC 10-bit · FLAC 5.1",
    scene: ["#0b1630", "#1f4782", "#f09848"]
  },
  {
    id: "v2",
    title: "Frieren.Beyond.Journeys.End.S01E28.1080p.BDRip.mkv",
    cleanTitle: "葬送的芙莉莲 S01E28 · 还会再相见吧",
    size: "2.15\u00A0GB",
    modified: "2 天前",
    duration: "24:12",
    pos: "16:40",
    progress: 0.69,
    subs: "简繁 ASS · 2",
    res: "1920×1080 · AVC · AAC 2.0",
    scene: ["#121f36", "#2c6178", "#a1eeff"]
  },
  {
    id: "v3",
    title: "Planet.Earth.III.E01.Coasts.2160p.HDR.DV.mkv",
    cleanTitle: "地球脉动 第三季 E01 · 海岸线",
    size: "8.92\u00A0GB",
    modified: "4 天前",
    duration: "58:10",
    pos: "11:05",
    progress: 0.19,
    subs: "外挂 SRT",
    res: "3840×2160 · HDR10 · E-AC3",
    scene: ["#072730", "#0f6a7d", "#62dff0"]
  },
  {
    id: "v4",
    title: "Dune.Part.Two.2024.2160p.WEB-DL.DDP5.1.Atmos.mkv",
    cleanTitle: "沙丘 2 Dune: Part Two (2024)",
    size: "15.7\u00A0GB",
    modified: "上周",
    duration: "02:45:48",
    pos: "",
    progress: 0,
    subs: "内嵌 + 外挂 3",
    res: "3840×2160 · HEVC · Atmos",
    scene: ["#2a1608", "#8f491b", "#ffb55e"]
  },
  {
    id: "v5",
    title: "Blade.Runner.2049.Open.Matte.2160p.HEVC.mkv",
    cleanTitle: "银翼杀手 2049 Open Matte 珍藏版",
    size: "21.3\u00A0GB",
    modified: "2 周前",
    duration: "02:43:26",
    pos: "",
    progress: 0,
    subs: "外挂 ASS",
    res: "3840×2160 · HEVC 10-bit",
    scene: ["#1f0d2b", "#6e2367", "#ff8159"]
  },
  {
    id: "v6",
    title: "Ryuichi.Sakamoto.Opus.2023.1080p.BluRay.FLAC.mkv",
    cleanTitle: "坂本龙一：杰作 Opus (2023) 无损音轨",
    size: "6.40\u00A0GB",
    modified: "3 周前",
    duration: "01:43:15",
    pos: "",
    progress: 0,
    subs: "CC · 1",
    res: "1920×1080 · PCM 24-bit",
    scene: ["#14161b", "#323744", "#e0e6f0"]
  }
];

const SUB_TRACKS = [
  { id: "ext-ass", label: "简体中文 + English 双语 (.ass)", badge: "OneDrive 自动匹配" },
  { id: "ext-srt", label: "简体中文 纯净字幕 (.srt)", badge: "OneDrive 自动匹配" },
  { id: "emb-en", label: "English SDH (PGS 内嵌)", badge: "内嵌轨 #1" },
  { id: "off", label: "关闭字幕", badge: "" }
];

const state = {
  platform: "desktop",
  theme: "dark",
  accent: "blue", // 'blue' | 'purple' | 'vermilion' | 'green'
  glassQuality: "ultra", // 'ultra' | 'standard'
  dScreen: "browse",
  dSidebarCollapsed: false,
  dViewMode: "grid",
  dFolder: null,
  dSearch: "",
  dSettingsTab: "general",
  dModalFolder: false,
  dRootName: "影视收藏",
  activeVideoId: "v1",
  playing: true,
  scrubRatio: 0.44,
  dTrackPopover: false,
  dPlaylistDrawer: false,
  selectedSub: "ext-ass",
  rate: "1.0×",
  mScreen: "browse",
  mDockStretch: false,
  mGrid: false,
  mSearch: "",
  mActionVideo: null,
  mPlayerDrawer: "none",
  mPlayerLocked: false,
  mPlayerBoostHud: false,
  subSize: 22,
  subWeight: "600",
  subPos: 86,
  subColor: "#FFFFFF",
  subBg: false,
  subOutline: true,
  hwdec: true,
  autoArchive95: true,
  liftingSwitch: ""
};

function renderSwitch(id, on) {
  const lifting = state.liftingSwitch === id ? "is-lifting" : "";
  return `<button type="button" role="switch" aria-checked="${on}" class="fc-switch ${on ? "is-on" : ""} ${lifting}" data-act="toggle-sw" data-val="${id}"><span class="fc-switch-thumb"></span></button>`;
}

function makeArtSvg(colors) {
  const [c1, c2, c3] = colors;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${c1}"/>
        <stop offset="56%" stop-color="${c2}"/>
        <stop offset="100%" stop-color="${c3}"/>
      </linearGradient>
      <radialGradient id="r" cx="72%" cy="32%" r="55%">
        <stop offset="0%" stop-color="${c3}" stop-opacity="0.62"/>
        <stop offset="100%" stop-color="${c1}" stop-opacity="0"/>
      </radialGradient>
    </defs>
    <rect width="320" height="180" fill="url(#g)"/>
    <rect width="320" height="180" fill="url(#r)"/>
    <circle cx="230" cy="56" r="36" fill="${c3}" fill-opacity="0.32"/>
    <path d="M0 136 Q95 106 182 130 T320 118 L320 180 L0 180 Z" fill="${c1}" fill-opacity="0.72"/>
    <path d="M0 154 Q130 126 240 148 T320 142 L320 180 L0 180 Z" fill="#07090e" fill-opacity="0.8"/>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function activeVideo() {
  return VIDEOS.find((v) => v.id === state.activeVideoId) || VIDEOS[0];
}

function filteredVideos(query) {
  const q = query.trim().toLowerCase();
  if (!q) return VIDEOS;
  return VIDEOS.filter(
    (v) => v.cleanTitle.toLowerCase().includes(q) || v.title.toLowerCase().includes(q)
  );
}

function subtitleInlineStyle(scale = 1) {
  const px = Math.round(state.subSize * scale);
  const bg = state.subBg ? "rgba(12, 15, 24, 0.68)" : "transparent";
  const blur = state.subBg ? "backdrop-filter:blur(10px);" : "";
  const shadow = state.subOutline
    ? "0 1px 3px rgba(0,0,0,0.95), 0 0 8px rgba(0,0,0,0.75)"
    : "none";
  return `font-size:${px}px;font-weight:${state.subWeight};color:${state.subColor};background:${bg};${blur}text-shadow:${shadow};`;
}
