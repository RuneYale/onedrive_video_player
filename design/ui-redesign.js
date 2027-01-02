/**
 * [INPUT]: depends on mock-data.js, renderDesktopWindow from render-desktop.js, and DOM containers in ui-redesign.html
 * [OUTPUT]: provides FlClash Mobile renderers (Floating Liquid Glass Top Bar, GooSurface Docked Search, NavigationDock with Lifted Jelly Lens, Landscape Glass Player), dual animated cinema canvases, pointer-tracking LiquidGlass.glow, and event delegation
 * [POS]: main runtime entry script of design/
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

function mobileDockIndex() {
  if (state.mScreen === "recent") return 1;
  if (state.mScreen === "settings") return 2;
  return 0;
}

function renderMobileFrame() {
  if (state.mScreen === "player") {
    const v = activeVideo();
    return `
      <div class="phone-frame is-landscape">
        <div class="phone-screen" style="background:#06080d;color:#fff">
          <canvas id="mobile-video-canvas" class="cinema-canvas" style="position:absolute;inset:0" width="800" height="369"></canvas>

          <div class="sub-live-overlay" style="bottom:${state.mPlayerLocked ? "56px" : "100px"};right:${state.mPlayerDrawer !== "none" ? "294px" : "16px"};z-index:12">
            <div class="sub-live-text" style="${subtitleInlineStyle(0.72)}">
              不要温和地走进那个良夜 · Do not go gentle into that good night
            </div>
          </div>

          ${state.mPlayerBoostHud ? `
            <div class="lg-pill" style="position:absolute;top:14px;left:50%;transform:translateX(-50%);padding:6px 16px;border-radius:999px;font-size:12px;font-weight:600;z-index:24">
              ⏩ 长按 2.0× 液态倍速播放中
            </div>
          ` : ""}

          <!-- Floating Liquid Glass Screen Lock Pill -->
          <button class="lg-pill elastic" style="position:absolute;left:14px;top:50%;transform:translateY(-50%);width:42px;height:42px;border-radius:999px;display:flex;align-items:center;justify-content:center;color:#fff;z-index:22" data-act="m-toggle-lock" title="防误触锁屏">
            ${ICONS.lock}
          </button>

          ${state.mPlayerLocked ? `
            <div class="lg-pill" style="position:absolute;bottom:18px;left:50%;transform:translateX(-50%);font-size:12px;padding:7px 16px;border-radius:999px">
              屏幕已锁定 · 点击左侧液态玻璃锁图标解锁
            </div>
          ` : `
            <!-- Floating Liquid Glass Top Header Capsule -->
            <div class="lg-pill" style="position:absolute;top:12px;left:14px;right:${state.mPlayerDrawer !== "none" ? "294px" : "14px"};height:42px;padding:0 12px 0 8px;border-radius:21px;display:flex;align-items:center;justify-content:space-between;gap:10px;z-index:16">
              <div style="display:flex;align-items:center;gap:8px;min-width:0">
                <button class="osd-btn" style="width:30px;height:30px;padding:0" data-act="m-screen" data-val="browse">${ICONS.back}</button>
                <span style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${v.cleanTitle}</span>
              </div>
              <button class="osd-btn" style="height:28px;font-size:11.5px" data-act="m-toggle-boost">2× 手势</button>
            </div>

            <!-- Floating Liquid Glass Bottom Transport Capsule -->
            <div class="lg-pill" style="position:absolute;left:14px;right:${state.mPlayerDrawer !== "none" ? "294px" : "14px"};bottom:12px;padding:10px 16px 12px;border-radius:24px;display:flex;flex-direction:column;gap:8px;z-index:16">
              <div class="seek-row">
                <span class="seek-time tabular">16:40</span>
                <div class="seek-track" data-act="scrub">
                  <div class="seek-buffered" style="width:${Math.min(100, Math.round(state.scrubRatio * 100) + 20)}%"></div>
                  <div class="seek-fill" style="width:${Math.round(state.scrubRatio * 100)}%"></div>
                  <div class="seek-thumb" style="left:${Math.round(state.scrubRatio * 100)}%"></div>
                </div>
                <span class="seek-time tabular" style="text-align:right">${v.duration}</span>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between">
                <div style="display:flex;align-items:center;gap:8px">
                  <button class="osd-play-main lg-lens" style="width:38px;height:38px" data-act="toggle-play">${state.playing ? ICONS.pause : ICONS.play}</button>
                  <button class="osd-btn">${ICONS.next} 下一集</button>
                </div>
                <div style="display:flex;align-items:center;gap:4px">
                  <button class="osd-btn tabular" data-act="cycle-rate">${state.rate}</button>
                  <button class="osd-btn ${state.mPlayerDrawer === "tracks" ? "is-active" : ""}" data-act="m-drawer" data-val="tracks">${ICONS.subtitles} 字幕</button>
                  <button class="osd-btn ${state.mPlayerDrawer === "episodes" ? "is-active" : ""}" data-act="m-drawer" data-val="episodes">${ICONS.playlist} 选集</button>
                </div>
              </div>
            </div>

            <!-- Landscape Right-Side Liquid Glass Drawer -->
            ${state.mPlayerDrawer !== "none" ? `
              <div class="lg-menu se" style="position:absolute;top:12px;right:12px;bottom:12px;width:272px;border-radius:26px;z-index:26;display:flex;flex-direction:column;overflow:hidden">
                <div style="padding:12px 14px;border-bottom:1px solid rgba(255,255,255,0.1);display:flex;justify-content:space-between;align-items:center">
                  <span style="font-size:13px;font-weight:700">${state.mPlayerDrawer === "tracks" ? "音轨与外挂字幕" : "当前目录选集"}</span>
                  <button class="osd-btn" style="height:26px;min-width:26px;padding:0" data-act="m-drawer" data-val="none">✕</button>
                </div>
                <div style="flex:1;overflow-y:auto;padding:8px;display:flex;flex-direction:column;gap:4px">
                  ${state.mPlayerDrawer === "tracks"
                    ? SUB_TRACKS.map((tr) => `
                        <button class="track-opt ${state.selectedSub === tr.id ? "is-selected" : ""}" data-act="select-sub" data-val="${tr.id}">
                          <span>${tr.label}</span>
                          <span>${state.selectedSub === tr.id ? "✓" : ""}</span>
                        </button>
                      `).join("")
                    : VIDEOS.map((item, i) => `
                        <button class="track-opt ${item.id === v.id ? "is-selected" : ""}" data-act="m-play" data-id="${item.id}">
                          <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${i + 1}. ${item.cleanTitle}</span>
                        </button>
                      `).join("")}
                </div>
              </div>
            ` : ""}
          `}
        </div>
      </div>
    `;
  }

  const vids = filteredVideos(state.mSearch);
  const actVid = VIDEOS.find((v) => v.id === state.mActionVideo);
  const dockIdx = mobileDockIndex();

  return `
    <div class="phone-frame">
      <div class="phone-screen">
        <div class="m-statusbar tabular">
          <span>9:41</span>
          <i class="m-punch-hole"></i>
          <span style="font-size:11.5px;color:var(--on-surface-variant)">5G · 98%</span>
        </div>

        ${state.mScreen === "login" ? `
          <div style="flex:1;padding:24px 20px 28px;display:flex;flex-direction:column;justify-content:space-between">
            <div style="display:flex;flex-direction:column;align-items:center;text-align:center;gap:14px;padding-top:32px">
              <div class="fc-badge is-primary se" style="width:64px;height:64px;border-radius:22px">${ICONS.film}</div>
              <h2 style="font-size:22px;font-weight:700">OneDrive 影音播放器</h2>
              <p class="setting-desc">直连云端蓝光原盘 · FlClash 液态玻璃质感界面</p>
            </div>
            <div class="fc-group-card se" style="text-align:center;gap:14px">
              <span style="font-size:11px;font-weight:600;color:var(--muted)">已自动复制设备验证码</span>
              <div class="tabular" style="font-size:28px;font-weight:700;letter-spacing:0.14em;font-family:var(--mono);color:var(--primary)">F8K9 - M2X4</div>
              <button class="btn btn-primary" style="height:46px;border-radius:23px;width:100%" data-act="m-screen" data-val="browse">打开浏览器完成 Microsoft 授权</button>
            </div>
          </div>
        ` : state.mScreen === "settings" ? `
          <div class="m-floating-top">
            <span class="m-title-pill lg-pill">设置</span>
            <button class="lg-icon-pill lg-pill" style="height:38px;padding:0 14px" data-act="m-screen" data-val="login">登录页</button>
          </div>

          <div class="m-scroll">
            <div class="fc-group-card se" style="padding:14px 16px;flex-direction:row;align-items:center;gap:12px">
              <div class="avatar-circle" style="width:44px;height:44px;font-size:16px">Y</div>
              <div style="flex:1;min-width:0">
                <div style="font-size:15.5px;font-weight:700">Yoytsugi</div>
                <div style="font-size:12px;color:var(--on-surface-variant)">yoytsugi@outlook.com</div>
              </div>
              <span class="np-chip">已连接</span>
            </div>

            <div class="fc-group-card se" style="padding:14px">
              <div class="fc-group-head" style="font-size:13px">${ICONS.sparkle} <span>液态玻璃与外观</span></div>
              <div class="fc-block-list">
                <div class="fc-block-row se" style="min-height:52px;padding:10px 12px">
                  <span class="setting-title" style="font-size:13.5px">深浅模式</span>
                  <div class="fc-segs">
                    <button class="fc-seg ${state.theme === "dark" ? "is-active" : ""}" style="height:30px;padding:0 11px;font-size:12px" data-act="theme" data-val="dark">深色</button>
                    <button class="fc-seg ${state.theme === "light" ? "is-active" : ""}" style="height:30px;padding:0 11px;font-size:12px" data-act="theme" data-val="light">浅色</button>
                  </div>
                </div>
                <div class="fc-block-row se" style="min-height:52px;padding:10px 12px">
                  <span class="setting-title" style="font-size:13.5px">毛玻璃字幕底衬</span>
                  ${renderSwitch("subBg", state.subBg)}
                </div>
                <div class="fc-block-row se" style="min-height:52px;padding:10px 12px">
                  <span class="setting-title" style="font-size:13.5px">libmpv 硬件解码</span>
                  ${renderSwitch("hwdec", state.hwdec)}
                </div>
              </div>
            </div>

            <div class="fc-group-card se" style="padding:14px">
              <div class="fc-group-head" style="font-size:13px">${ICONS.folder} <span>媒体源与字幕</span></div>
              <div class="fc-block-list">
                <div class="fc-block-row se" style="min-height:52px;padding:10px 12px">
                  <div class="setting-info"><span class="setting-title" style="font-size:13.5px">根目录</span><span class="setting-desc">OneDrive / ${state.dRootName}</span></div>
                  <span style="color:var(--muted)">${ICONS.chevRight}</span>
                </div>
                <div class="fc-block-row se" style="min-height:52px;padding:10px 12px">
                  <div class="setting-info"><span class="setting-title" style="font-size:13.5px">字幕字号</span><span class="setting-desc tabular">${state.subSize}\u00A0px</span></div>
                  <div class="fc-segs">
                    <button class="fc-seg" style="height:30px;padding:0 11px;font-size:12px" data-act="m-sub-step" data-val="-2">A-</button>
                    <button class="fc-seg" style="height:30px;padding:0 11px;font-size:12px" data-act="m-sub-step" data-val="2">A+</button>
                  </div>
                </div>
              </div>
            </div>

            <button class="btn btn-danger" style="height:44px;border-radius:22px;width:100%">退出 Microsoft 账号</button>
          </div>
        ` : state.mScreen === "recent" ? `
          <div class="m-floating-top">
            <span class="m-title-pill lg-pill">最近播放</span>
            <button class="lg-icon-pill lg-pill" style="height:38px;padding:0 14px;color:var(--danger)">清空</button>
          </div>

          <div class="m-scroll">
            <div class="m-video-list">
              ${VIDEOS.filter((v) => v.progress > 0).map((v) => `
                <div class="m-video-card se elastic" data-act="m-play" data-id="${v.id}">
                  <div class="m-thumb se">
                    <img class="poster-art" src="${makeArtSvg(v.scene)}" alt="" />
                    <div class="poster-progress"><span style="width:${Math.round(v.progress * 100)}%"></span></div>
                  </div>
                  <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:5px">
                    <div class="media-title" style="font-size:13.5px">${v.cleanTitle}</div>
                    <div class="tabular" style="font-size:12px;color:var(--primary);font-weight:600">${v.pos} / ${v.duration}</div>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        ` : `
          <!-- Mobile Portrait Library: Floating Liquid Glass Header + Scrolling Content -->
          <div class="m-floating-top">
            <button class="m-title-pill lg-pill elastic" data-act="open-folder-modal">${state.dRootName} <span style="color:var(--on-surface-variant)">${ICONS.chevDown}</span></button>
            <div class="lg-btn-group lg-pill">
              <button class="lg-icon-pill ${!state.mGrid ? "is-active" : ""}" style="padding:0 10px" data-act="m-set-grid" data-val="0">${ICONS.list}</button>
              <button class="lg-icon-pill ${state.mGrid ? "is-active" : ""}" style="padding:0 10px" data-act="m-set-grid" data-val="1">${ICONS.grid}</button>
            </div>
          </div>

          <div class="m-scroll">
            ${!state.mSearch ? `
              <div class="section-block" style="gap:10px">
                <div class="section-head"><h2 style="font-size:14px">文件夹</h2></div>
                <div class="m-folder-grid">
                  ${FOLDERS.map((f) => `
                    <button class="m-folder-card se elastic">
                      <span class="fc-badge is-tint se" style="width:32px;height:32px;border-radius:11px">${ICONS.folder}</span>
                      <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${f.name}</span>
                    </button>
                  `).join("")}
                </div>
              </div>
            ` : ""}

            <div class="section-block" style="gap:10px">
              <div class="section-head">
                <h2 style="font-size:14px">视频列表</h2>
                <span class="section-count tabular">${vids.length} 部 · 向下滚体验液态底栏折射</span>
              </div>

              ${state.mGrid ? `
                <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 10px">
                  ${vids.map((v) => `
                    <div class="media-card se elastic" style="padding:8px 8px 10px;border-radius:20px;gap:7px" data-act="m-play" data-id="${v.id}">
                      <div class="poster-frame se" style="border-radius:13px">
                        <img class="poster-art" src="${makeArtSvg(v.scene)}" alt="" />
                        <span class="poster-time-br tabular" style="font-size:10px;padding:2px 6px">${v.duration}</span>
                        ${v.progress > 0 ? `<div class="poster-progress"><span style="width:${Math.round(v.progress * 100)}%"></span></div>` : ""}
                      </div>
                      <div class="media-title" style="font-size:12.5px;padding:0 2px">${v.cleanTitle}</div>
                    </div>
                  `).join("")}
                </div>
              ` : `
                <div class="m-video-list">
                  ${vids.map((v) => `
                    <div class="m-video-card se elastic" data-act="m-play" data-id="${v.id}">
                      <div class="m-thumb se">
                        <img class="poster-art" src="${makeArtSvg(v.scene)}" alt="" />
                        <span class="poster-time-br tabular" style="font-size:10px;right:5px;bottom:7px;padding:1px 6px">${v.duration}</span>
                        ${v.progress > 0 ? `<div class="poster-progress"><span style="width:${Math.round(v.progress * 100)}%"></span></div>` : ""}
                      </div>
                      <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:4px">
                        <div class="media-title" style="font-size:13.5px">${v.cleanTitle}</div>
                        <div class="tabular" style="font-size:11.5px;color:var(--on-surface-variant)">
                          ${v.progress > 0 ? `<span style="color:var(--primary);font-weight:600">续播 ${v.pos}</span> · ` : ""}${v.size}
                        </div>
                      </div>
                      <button class="lg-icon-pill" style="padding:0;width:30px;height:30px;color:var(--on-surface-variant)" data-act="m-more" data-id="${v.id}" onclick="event.stopPropagation()">${ICONS.more}</button>
                    </div>
                  `).join("")}
                </div>
              `}
            </div>
          </div>
        `}

        <!-- FlClash GooSurface Docked Search + Floating Liquid Glass NavigationDock with Lifted Lens! -->
        ${state.mScreen !== "login" ? `
          <div class="m-bottom-float">
            ${state.mScreen === "browse" ? `
              <label class="m-docked-search lg-pill">
                <span style="color:var(--on-surface-variant)">${ICONS.search}</span>
                <input type="text" placeholder="搜索 OneDrive 视频..." value="${state.mSearch}" data-input="m-search" />
              </label>
            ` : ""}

            <nav class="fc-nav-dock lg-pill ${state.mDockStretch ? "is-stretching" : ""}" style="--dock-idx:${dockIdx}">
              <div class="fc-dock-lens lg-lens" style="transform:translateX(calc(${dockIdx} * 100%))${state.mDockStretch ? " scaleX(1.12) scaleY(0.92)" : ""}"></div>
              <button class="fc-dock-item ${state.mScreen === "browse" ? "is-active" : ""}" data-act="m-dock" data-val="browse">${ICONS.folder}<span>媒体库</span></button>
              <button class="fc-dock-item ${state.mScreen === "recent" ? "is-active" : ""}" data-act="m-dock" data-val="recent">${ICONS.clock}<span>最近播放</span></button>
              <button class="fc-dock-item ${state.mScreen === "settings" ? "is-active" : ""}" data-act="m-dock" data-val="settings">${ICONS.settings}<span>设置</span></button>
            </nav>
          </div>
        ` : ""}

        ${actVid ? `
          <div class="bottom-sheet-scrim" data-act="m-close-sheet">
            <div class="bottom-sheet lg-menu se" onclick="event.stopPropagation()">
              <div style="width:38px;height:4px;border-radius:99px;background:rgba(255,255,255,0.3);align-self:center;margin-bottom:4px"></div>
              <div style="font-size:13px;font-weight:700;padding:4px 8px;color:var(--on-surface)">${actVid.cleanTitle}</div>
              <button class="fc-block-row se elastic" style="min-height:46px;background:rgba(255,255,255,0.1)" data-act="m-play" data-id="${actVid.id}"><span>▶ 继续播放 (${actVid.pos || "00:00"})</span></button>
              <button class="fc-block-row se elastic" style="min-height:46px;background:rgba(255,255,255,0.08)" data-act="m-play" data-id="${actVid.id}"><span>↺ 从头开始播放</span></button>
              <button class="fc-block-row se elastic" style="min-height:46px;background:var(--danger-container);color:var(--danger)" data-act="m-close-sheet"><span>✕ 清除播放进度</span></button>
            </div>
          </div>
        ` : ""}
      </div>
    </div>
  `;
}

let animFrame = 0;
function drawCinemaSceneOn(canvas) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const v = activeVideo();
  const [c1, c2, c3] = v.scene;
  const w = canvas.width;
  const h = canvas.height;
  const t = performance.now() * 0.0006;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, c1);
  grad.addColorStop(0.55, c2);
  grad.addColorStop(1, "#070910");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const glowX = w * (0.58 + Math.sin(t) * 0.14);
  const glowY = h * (0.42 + Math.cos(t * 0.8) * 0.08);
  const rad = ctx.createRadialGradient(glowX, glowY, 10, glowX, glowY, w * 0.36);
  rad.addColorStop(0, c3 + "aa");
  rad.addColorStop(1, "transparent");
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, w, h);

  // Subtle glowing horizon light right behind the bottom Liquid Glass dock so refraction is clearly visible!
  const dockGlow = ctx.createRadialGradient(w * (0.45 + Math.cos(t) * 0.18), h * 0.88, 8, w * 0.5, h * 0.9, w * 0.32);
  dockGlow.addColorStop(0, c3 + "77");
  dockGlow.addColorStop(1, "transparent");
  ctx.fillStyle = dockGlow;
  ctx.fillRect(0, h * 0.55, w, h * 0.45);
}

function paintCinemaCanvases() {
  const dCanvas = document.getElementById("desktop-video-canvas");
  const mCanvas = document.getElementById("mobile-video-canvas");
  drawCinemaSceneOn(dCanvas);
  drawCinemaSceneOn(mCanvas);
  if (state.playing && (dCanvas || mCanvas)) {
    animFrame = requestAnimationFrame(paintCinemaCanvases);
  }
}

function renderJumpBar() {
  const jumpsEl = document.getElementById("jump-bar");
  if (!jumpsEl) return;

  const dItems = [
    ["d:browse", "桌面 · 液态玻璃媒体库"],
    ["d:player", "桌面 · 液态玻璃播放舱"],
    ["d:settings:general", "桌面 · FlClash 主题与玻璃设置"],
    ["d:settings:subtitles", "桌面 · 字幕工作台 (透镜开关)"],
    ["d:login", "桌面 · 设备码登录"]
  ];
  const mItems = [
    ["m:browse", "移动 · 悬浮透镜底栏媒体库"],
    ["m:player", "移动 · 横屏液态玻璃播放器"],
    ["m:recent", "移动 · 最近播放"],
    ["m:settings", "移动 · 分组设置"],
    ["m:login", "移动 · 移动授权页"]
  ];

  const items =
    state.platform === "desktop"
      ? dItems
      : state.platform === "mobile"
        ? mItems
        : [...dItems.slice(0, 3), ...mItems.slice(0, 2)];

  jumpsEl.innerHTML = items
    .map(([code, label]) => {
      const active =
        (code.startsWith("d:") &&
          state.platform !== "mobile" &&
          ((code === "d:settings:subtitles" && state.dScreen === "settings" && state.dSettingsTab === "subtitles") ||
            (code === "d:settings:general" && state.dScreen === "settings" && state.dSettingsTab === "general") ||
            code === `d:${state.dScreen}`)) ||
        (code.startsWith("m:") && state.platform !== "desktop" && code === `m:${state.mScreen}`);
      return `<button class="jump-btn ${active ? "is-active" : ""}" data-jump="${code}">${label}</button>`;
    })
    .join("");
}

function renderAll() {
  cancelAnimationFrame(animFrame);
  const root = document.getElementById("design-root");
  const stage = document.getElementById("stage-wrap");
  if (!root || !stage) return;

  root.setAttribute("data-theme", state.theme);
  root.setAttribute("data-accent", state.accent);
  root.setAttribute("data-glass", state.glassQuality);

  document.querySelectorAll("[data-plat]").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-plat") === state.platform));
  document.querySelectorAll("[data-top-theme]").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-top-theme") === state.theme));
  document.querySelectorAll("[data-top-glass]").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-top-glass") === state.glassQuality));
  document.querySelectorAll("[data-top-accent]").forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-top-accent") === state.accent));

  renderJumpBar();

  stage.classList.toggle("mode-split", state.platform === "split");
  if (state.platform === "desktop") {
    stage.innerHTML = renderDesktopWindow();
  } else if (state.platform === "mobile") {
    stage.innerHTML = renderMobileFrame();
  } else {
    stage.innerHTML = renderDesktopWindow() + renderMobileFrame();
  }

  paintCinemaCanvases();
}

/* Pointer-tracking LiquidGlass.glow from prism_ui */
document.addEventListener("pointermove", (e) => {
  const pane = e.target.closest(".lg-pane,.lg-pill,.lg-menu");
  if (!pane) return;
  const r = pane.getBoundingClientRect();
  pane.style.setProperty("--gx", `${Math.round(e.clientX - r.left)}px`);
  pane.style.setProperty("--gy", `${Math.round(e.clientY - r.top)}px`);
});

document.addEventListener("click", (e) => {
  const target = e.target.closest("[data-plat],[data-top-theme],[data-top-glass],[data-top-accent],[data-jump],[data-act]");
  if (!target) return;

  if (target.hasAttribute("data-plat")) { state.platform = target.getAttribute("data-plat"); renderAll(); return; }
  if (target.hasAttribute("data-top-theme")) { state.theme = target.getAttribute("data-top-theme"); renderAll(); return; }
  if (target.hasAttribute("data-top-glass")) { state.glassQuality = target.getAttribute("data-top-glass"); renderAll(); return; }
  if (target.hasAttribute("data-top-accent")) { state.accent = target.getAttribute("data-top-accent"); renderAll(); return; }
  if (target.hasAttribute("data-jump")) {
    const [plat, scr, sub] = target.getAttribute("data-jump").split(":");
    if (plat === "d") { state.dScreen = scr; if (sub) state.dSettingsTab = sub; }
    else { state.mScreen = scr; }
    renderAll();
    return;
  }

  const act = target.getAttribute("data-act");
  const val = target.getAttribute("data-val");
  const id = target.getAttribute("data-id");

  switch (act) {
    case "theme": state.theme = val; break;
    case "accent": state.accent = val; break;
    case "glass-q": state.glassQuality = val; break;
    case "toggle-sw": {
      state[val] = !state[val];
      state.liftingSwitch = val;
      renderAll();
      setTimeout(() => { if (state.liftingSwitch === val) { state.liftingSwitch = ""; renderAll(); } }, 240);
      return;
    }
    case "d-screen": state.dScreen = val; break;
    case "d-open-account": state.dScreen = "settings"; state.dSettingsTab = "engine"; break;
    case "toggle-sidebar": state.dSidebarCollapsed = !state.dSidebarCollapsed; break;
    case "d-view": state.dViewMode = val; break;
    case "d-open-sub": state.dFolder = FOLDERS.find((f) => f.id === id) || null; break;
    case "d-folder-root": state.dFolder = null; break;
    case "d-play": state.activeVideoId = id; state.dScreen = "player"; state.dTrackPopover = false; break;
    case "d-set-tab": state.dSettingsTab = val; break;
    case "open-folder-modal": state.dModalFolder = true; break;
    case "close-folder-modal": state.dModalFolder = false; break;
    case "pick-root": state.dRootName = val; state.dModalFolder = false; state.dFolder = null; break;
    case "toggle-play": state.playing = !state.playing; break;
    case "toggle-d-tracks": state.dTrackPopover = !state.dTrackPopover; state.dPlaylistDrawer = false; break;
    case "toggle-d-drawer": state.dPlaylistDrawer = !state.dPlaylistDrawer; state.dTrackPopover = false; break;
    case "select-sub": state.selectedSub = val; break;
    case "jump-sub-studio": state.dTrackPopover = false; state.dScreen = "settings"; state.dSettingsTab = "subtitles"; break;
    case "cycle-rate": {
      const rates = ["1.0×", "1.25×", "1.5×", "2.0×", "0.75×"];
      state.rate = rates[(rates.indexOf(state.rate) + 1) % rates.length];
      break;
    }
    case "scrub": {
      const rect = target.getBoundingClientRect();
      state.scrubRatio = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
      break;
    }
    case "sub-color": state.subColor = val; break;
    case "sub-weight": state.subWeight = val; break;
    case "m-dock": {
      if (state.mScreen !== val) {
        state.mScreen = val;
        state.mDockStretch = true;
        renderAll();
        setTimeout(() => { state.mDockStretch = false; renderAll(); }, 220);
        return;
      }
      break;
    }
    case "m-screen": state.mScreen = val; state.mActionVideo = null; state.mPlayerDrawer = "none"; break;
    case "m-set-grid": state.mGrid = val === "1"; break;
    case "m-play": state.activeVideoId = id; state.mScreen = "player"; state.mActionVideo = null; state.mPlayerDrawer = "none"; break;
    case "m-more": state.mActionVideo = id; break;
    case "m-close-sheet": state.mActionVideo = null; break;
    case "m-drawer": state.mPlayerDrawer = state.mPlayerDrawer === val ? "none" : val; break;
    case "m-toggle-lock": state.mPlayerLocked = !state.mPlayerLocked; state.mPlayerDrawer = "none"; break;
    case "m-toggle-boost": state.mPlayerBoostHud = !state.mPlayerBoostHud; break;
    case "m-sub-step": state.subSize = Math.max(16, Math.min(36, state.subSize + Number(val))); break;
    default: return;
  }
  renderAll();
});

document.addEventListener("input", (e) => {
  const t = e.target;
  const kind = t.getAttribute("data-input");
  if (!kind) return;
  if (kind === "d-search") {
    state.dSearch = t.value; renderAll();
    const el = document.querySelector('[data-input="d-search"]');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  } else if (kind === "m-search") {
    state.mSearch = t.value; renderAll();
    const el = document.querySelector('[data-input="m-search"]');
    if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  } else if (kind === "sub-size") {
    state.subSize = Number(t.value); renderAll();
  } else if (kind === "sub-pos") {
    state.subPos = Number(t.value); renderAll();
  }
});

window.addEventListener("DOMContentLoaded", renderAll);
