/**
 * [INPUT]: depends on ICONS, FOLDERS, VIDEOS, SUB_TRACKS, state, makeArtSvg, renderSwitch, activeVideo, filteredVideos, and subtitleInlineStyle from mock-data.js
 * [OUTPUT]: exposes renderDesktopWindow and desktop screen renderers using FlClash (prism_ui) Liquid Glass floating AppBars, ConnectedButtonGroups, tonal cards, and Liquid Lens switches
 * [POS]: desktop view renderer in design/, invoked by ui-redesign.js
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

function renderDesktopBrowse() {
  const vids = filteredVideos(state.dSearch);
  const continuable = VIDEOS.filter((v) => v.progress > 0);

  return `
    <!-- FlClash Floating Liquid Glass AppBar: Content scrolls directly underneath! -->
    <div class="floating-topbar">
      <div class="crumb-pill lg-pill">
        <button class="lg-icon-pill" style="padding:0;width:30px;height:30px" ${state.dFolder ? "" : "disabled"} data-act="d-folder-root" title="返回上级">${ICONS.back}</button>
        <button class="crumb-item ${state.dFolder ? "" : "is-current"}" data-act="d-folder-root">OneDrive · ${state.dRootName}</button>
        ${state.dFolder ? `<span class="crumb-sep">/</span><span class="crumb-item is-current">${state.dFolder.name}</span>` : ""}
      </div>

      <div class="topbar-right">
        <label class="lg-search-pill lg-pill">
          ${ICONS.search}
          <input type="text" placeholder="筛选当前目录 (Ctrl+F)" value="${state.dSearch}" data-input="d-search" />
        </label>

        <!-- FlClash TonalButtonGroup on Liquid Glass -->
        <div class="lg-btn-group lg-pill">
          <button class="lg-icon-pill ${state.dViewMode === "grid" ? "is-active" : ""}" data-act="d-view" data-val="grid">${ICONS.grid} 网格</button>
          <button class="lg-icon-pill ${state.dViewMode === "list" ? "is-active" : ""}" data-act="d-view" data-val="list">${ICONS.list} 列表</button>
        </div>
      </div>
    </div>

    <div class="stage-scroll">
      ${!state.dFolder && !state.dSearch ? `
        <section class="section-block">
          <div class="section-head">
            <h2>继续观看</h2>
            <span class="section-count">滚动页面即可观察顶部液态玻璃栏的实时色彩折射</span>
          </div>
          <div class="continue-grid">
            ${continuable.map((v) => `
              <div class="media-card se elastic" data-act="d-play" data-id="${v.id}">
                <div class="poster-frame se">
                  <img class="poster-art" src="${makeArtSvg(v.scene)}" alt="" />
                  <div class="poster-play-hover"><div class="play-lens lg-lens">${ICONS.play}</div></div>
                  <span class="poster-chip-tr">${v.subs}</span>
                  <span class="poster-time-br tabular">${v.pos} / ${v.duration}</span>
                  <div class="poster-progress"><span style="width:${Math.round(v.progress * 100)}%"></span></div>
                </div>
                <div class="media-caption">
                  <div class="media-title balance">${v.cleanTitle}</div>
                  <div class="media-sub tabular"><span class="media-accent-note">继续播放</span> · ${v.size}</div>
                </div>
              </div>
            `).join("")}
          </div>
        </section>

        <section class="section-block">
          <div class="section-head">
            <h2>文件夹</h2>
            <span class="section-count tabular">${FOLDERS.length} 个子目录</span>
          </div>
          <div class="folder-grid">
            ${FOLDERS.map((f) => `
              <button class="folder-tile se elastic" data-act="d-open-sub" data-id="${f.id}">
                <div class="folder-tile-left">
                  <span class="fc-badge is-tint se">${ICONS.folder}</span>
                  <div style="min-width:0">
                    <div class="folder-tile-name">${f.name}</div>
                    <div class="folder-tile-sub tabular">${f.count}</div>
                  </div>
                </div>
                <span style="color:var(--muted)">${ICONS.chevRight}</span>
              </button>
            `).join("")}
          </div>
        </section>
      ` : ""}

      <section class="section-block">
        <div class="section-head">
          <h2>${state.dFolder ? state.dFolder.name : "全部视频"}</h2>
          <span class="section-count tabular">共 ${vids.length} 部影片</span>
        </div>

        ${state.dViewMode === "grid" ? `
          <div class="video-grid">
            ${vids.map((v) => `
              <div class="media-card se elastic" data-act="d-play" data-id="${v.id}">
                <div class="poster-frame se">
                  <img class="poster-art" src="${makeArtSvg(v.scene)}" alt="" />
                  <div class="poster-play-hover"><div class="play-lens lg-lens">${ICONS.play}</div></div>
                  <span class="poster-chip-tr">${v.subs}</span>
                  <span class="poster-time-br tabular">${v.duration}</span>
                  ${v.progress > 0 ? `<div class="poster-progress"><span style="width:${Math.round(v.progress * 100)}%"></span></div>` : ""}
                </div>
                <div class="media-caption">
                  <div class="media-title">${v.cleanTitle}</div>
                  <div class="media-sub tabular">${v.size} · ${v.modified}</div>
                </div>
              </div>
            `).join("")}
          </div>
        ` : `
          <div class="fc-table-card se">
            <div class="fc-tr fc-th se">
              <span>影片名称</span>
              <span>字幕匹配</span>
              <span>观看进度</span>
              <span>修改时间</span>
              <span class="num">大小</span>
            </div>
            ${vids.map((v) => `
              <div class="fc-tr se" data-act="d-play" data-id="${v.id}">
                <div class="row-name-cell">
                  <div class="mini-thumb"><img class="poster-art" src="${makeArtSvg(v.scene)}" alt="" /></div>
                  <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${v.cleanTitle}</span>
                </div>
                <span style="font-size:12px;color:var(--primary);font-weight:600">${v.subs}</span>
                <span class="tabular">${v.progress > 0 ? `${v.pos} (${Math.round(v.progress * 100)}%)` : "未观看"}</span>
                <span class="tabular">${v.modified}</span>
                <span class="num tabular">${v.size}</span>
              </div>
            `).join("")}
          </div>
        `}
      </section>
    </div>
  `;
}

function renderDesktopRecent() {
  const recent = VIDEOS.filter((v) => v.progress > 0);
  return `
    <div class="floating-topbar">
      <div class="crumb-pill lg-pill">
        <span class="crumb-item is-current">最近播放</span>
        <span class="section-count tabular" style="padding-right:6px">${recent.length} 条记录</span>
      </div>
      <div class="topbar-right">
        <button class="btn btn-danger" style="height:36px">清空播放记录</button>
      </div>
    </div>

    <div class="stage-scroll">
      <section class="section-block">
        <div class="section-head"><h2>本周观看</h2></div>
        <div class="continue-grid">
          ${recent.map((v) => `
            <div class="media-card se elastic" data-act="d-play" data-id="${v.id}">
              <div class="poster-frame se">
                <img class="poster-art" src="${makeArtSvg(v.scene)}" alt="" />
                <div class="poster-play-hover"><div class="play-lens lg-lens">${ICONS.play}</div></div>
                <span class="poster-time-br tabular">${v.pos} / ${v.duration}</span>
                <div class="poster-progress"><span style="width:${Math.round(v.progress * 100)}%"></span></div>
              </div>
              <div class="media-caption">
                <div class="media-title">${v.cleanTitle}</div>
                <div class="media-sub tabular">上次观看：${v.modified} · ${v.res.split(" · ")[0]}</div>
              </div>
            </div>
          `).join("")}
        </div>
      </section>
    </div>
  `;
}

function renderDesktopSettings() {
  const tab = state.dSettingsTab;
  return `
    <div class="floating-topbar">
      <!-- FlClash ConnectedButtonGroup Floating on Liquid Glass Pill -->
      <div class="fc-segs" role="tablist">
        <button class="fc-seg ${tab === "general" ? "is-active" : ""}" data-act="d-set-tab" data-val="general">常规与液态玻璃</button>
        <button class="fc-seg ${tab === "subtitles" ? "is-active" : ""}" data-act="d-set-tab" data-val="subtitles">字幕样式工作台</button>
        <button class="fc-seg ${tab === "shortcuts" ? "is-active" : ""}" data-act="d-set-tab" data-val="shortcuts">快捷键</button>
        <button class="fc-seg ${tab === "engine" ? "is-active" : ""}" data-act="d-set-tab" data-val="engine">账号与引擎</button>
      </div>
    </div>

    <div class="stage-scroll">
      ${tab === "subtitles" ? `
        <div class="sub-studio-grid">
          <div class="fc-group-card se">
            <div class="fc-group-head">${ICONS.subtitles} <span>实时画面预览</span></div>
            <div class="sub-preview-box se">
              <img class="poster-art" src="${makeArtSvg(VIDEOS[0].scene)}" alt="" />
              <div class="sub-live-overlay" style="top:${state.subPos}%;transform:translateY(-100%)">
                <div class="sub-live-text" style="${subtitleInlineStyle(0.82)}">
                  不要温和地走进那个良夜<br/><span style="font-size:0.82em;opacity:0.9">Do not go gentle into that good night</span>
                </div>
              </div>
            </div>
            <p class="setting-desc pretty">拖动右侧参数或点击液态透镜开关，实时向 libmpv 同步字幕渲染，同时保留原生 ASS 特效排版。</p>
          </div>

          <div class="fc-group-card se">
            <div class="fc-group-head">${ICONS.sparkle} <span>字幕排版与衬底 (点击开关体验液态透镜抬升)</span></div>
            <div class="fc-block-list">
              <div class="fc-block-row se">
                <div class="setting-info"><span class="setting-title">字幕字号</span><span class="setting-desc tabular">当前 ${state.subSize}\u00A0px</span></div>
                <input type="range" min="16" max="42" value="${state.subSize}" data-input="sub-size" style="width:150px;flex-shrink:0;accent-color:var(--primary)" />
              </div>
              <div class="fc-block-row se">
                <div class="setting-info"><span class="setting-title">垂直位置</span><span class="setting-desc tabular">画面高度 ${state.subPos}%</span></div>
                <input type="range" min="55" max="96" value="${state.subPos}" data-input="sub-pos" style="width:150px;flex-shrink:0;accent-color:var(--primary)" />
              </div>
              <div class="fc-block-row se">
                <div class="setting-info"><span class="setting-title">字重选择</span></div>
                <div class="fc-segs">
                  ${[["400", "常规"], ["600", "中粗"], ["700", "粗体"]].map(([w, lbl]) => `
                    <button class="fc-seg ${state.subWeight === w ? "is-active" : ""}" style="height:32px;padding:0 12px;font-size:12px" data-act="sub-weight" data-val="${w}">${lbl}</button>
                  `).join("")}
                </div>
              </div>
              <div class="fc-block-row se">
                <div class="setting-info"><span class="setting-title">字幕颜色</span></div>
                <div class="swatch-row">
                  ${["#FFFFFF", "#FFE066", "#7AE7FF", "#B8F2E6"].map((hex) => `
                    <button class="color-swatch ${state.subColor === hex ? "is-active" : ""}" style="background:${hex}" data-act="sub-color" data-val="${hex}"></button>
                  `).join("")}
                </div>
              </div>
              <div class="fc-block-row se">
                <div class="setting-info"><span class="setting-title">毛玻璃半透明底衬框</span><span class="setting-desc">开启后为纯文本字幕叠加柔雾圆角衬底</span></div>
                ${renderSwitch("subBg", state.subBg)}
              </div>
              <div class="fc-block-row se">
                <div class="setting-info"><span class="setting-title">光学文字描边与投影</span><span class="setting-desc">在高亮HDR场景下保持边缘锐利清晰</span></div>
                ${renderSwitch("subOutline", state.subOutline)}
              </div>
            </div>
          </div>
        </div>
      ` : tab === "shortcuts" ? `
        <div class="settings-sheet">
          <div class="fc-group-card se">
            <div class="fc-group-head"><span>键盘与鼠标控制</span></div>
            <div class="fc-block-list">
              ${[
                ["播放 / 暂停", "Space / K"],
                ["快退 / 快进 5 秒", "← / →"],
                ["快退 / 快进 10 秒", "J / L"],
                ["滚轮与方向键调节音量", "↑ / ↓ / M"],
                ["循环切换内外挂字幕", "C"],
                ["播放倍速微调", "[ / ]"],
                ["全屏切换", "F / 双击画面"]
              ].map(([label, keys]) => `
                <div class="fc-block-row se" style="min-height:48px">
                  <span class="setting-title" style="font-weight:500">${label}</span>
                  <span class="nav-kbd" style="padding:5px 10px;border-radius:10px;background:var(--inset);color:var(--on-surface)">${keys}</span>
                </div>
              `).join("")}
            </div>
          </div>
        </div>
      ` : tab === "engine" ? `
        <div class="settings-sheet">
          <div class="fc-group-card se">
            <div class="fc-group-head"><span>Microsoft OneDrive 账号</span></div>
            <div class="fc-block-row se">
              <div style="display:flex;align-items:center;gap:12px">
                <div class="avatar-circle" style="width:42px;height:42px;font-size:16px">Y</div>
                <div class="setting-info">
                  <span class="setting-title">Yoytsugi</span>
                  <span class="setting-desc">yoytsugi@outlook.com · Windows DPAPI 本机加密存储</span>
                </div>
              </div>
              <div style="display:flex;gap:8px">
                <button class="btn btn-block" data-act="d-screen" data-val="login">预览登录页</button>
                <button class="btn btn-danger">退出账号</button>
              </div>
            </div>
          </div>

          <div class="fc-group-card se">
            <div class="fc-group-head"><span>零拷贝解码与流媒体缓存引擎</span></div>
            <div class="fc-block-list">
              <div class="fc-block-row se">
                <div style="display:flex;align-items:center;gap:12px">
                  <span class="fc-badge ${state.hwdec ? "is-primary" : ""}">${ICONS.film}</span>
                  <div class="setting-info">
                    <span class="setting-title">DirectComposition + ANGLE D3D11 硬件解码</span>
                    <span class="setting-desc">hwdec=auto-copy · 支持最多 3 个独立并发播放窗口</span>
                  </div>
                </div>
                ${renderSwitch("hwdec", state.hwdec)}
              </div>
              <div class="fc-block-row se">
                <div class="setting-info">
                  <span class="setting-title">10-Worker HTTP Range 并发代理</span>
                  <span class="setting-desc tabular">192\u00A0MiB 内存 LRU 缓存 · 401 链接过期无感续期</span>
                </div>
                <span class="np-chip" style="background:var(--success-container);color:var(--success)">● 运行就绪</span>
              </div>
            </div>
          </div>
        </div>
      ` : `
        <div class="settings-sheet">
          <div class="fc-group-card se">
            <div class="fc-group-head">${ICONS.sparkle} <span>FlClash (prism_ui) 液态玻璃与四级色调系统</span></div>
            <div class="fc-block-list">
              <div class="fc-block-row se">
                <div class="setting-info">
                  <span class="setting-title">液态玻璃精度 (LiquidGlassQuality)</span>
                  <span class="setting-desc">Ultra 开启边缘色散折射与透镜高光；Standard 采用轻量柔雾</span>
                </div>
                <div class="fc-segs">
                  <button class="fc-seg ${state.glassQuality === "ultra" ? "is-active" : ""}" data-act="glass-q" data-val="ultra">Ultra 折射</button>
                  <button class="fc-seg ${state.glassQuality === "standard" ? "is-active" : ""}" data-act="glass-q" data-val="standard">Standard 柔雾</button>
                </div>
              </div>
              <div class="fc-block-row se">
                <div class="setting-info">
                  <span class="setting-title">外观模式</span>
                  <span class="setting-desc">依靠 Page / Card / Block / Inset 四级色调深度分层，零硬框线噪音</span>
                </div>
                <div class="fc-segs">
                  <button class="fc-seg ${state.theme === "dark" ? "is-active" : ""}" data-act="theme" data-val="dark">深色影院</button>
                  <button class="fc-seg ${state.theme === "light" ? "is-active" : ""}" data-act="theme" data-val="light">浅色明亮</button>
                </div>
              </div>
              <div class="fc-block-row se">
                <div class="setting-info">
                  <span class="setting-title">HCT 动态主题色</span>
                  <span class="setting-desc">选定单色后全局背景、卡片与液态透镜色调同步联动</span>
                </div>
                <div class="swatch-row">
                  ${[
                    ["blue", "#6898ff"],
                    ["purple", "#d68ce0"],
                    ["vermilion", "#ff8278"],
                    ["green", "#6ec974"]
                  ].map(([id, col]) => `
                    <button class="color-swatch ${state.accent === id ? "is-active" : ""}" style="background:${col}" data-act="accent" data-val="${id}"></button>
                  `).join("")}
                </div>
              </div>
            </div>
          </div>

          <div class="fc-group-card se">
            <div class="fc-group-head">${ICONS.cloud} <span>OneDrive 媒体库与续播策略</span></div>
            <div class="fc-block-list">
              <div class="fc-block-row se">
                <div style="display:flex;align-items:center;gap:12px">
                  <span class="fc-badge is-primary">${ICONS.folder}</span>
                  <div class="setting-info">
                    <span class="setting-title">OneDrive / ${state.dRootName}</span>
                    <span class="setting-desc">仅请求 Files.Read 只读权限，自动扫描同目录 ASS/SRT 字幕</span>
                  </div>
                </div>
                <button class="btn btn-tonal" data-act="open-folder-modal">更改根目录</button>
              </div>
              <div class="fc-block-row se">
                <div class="setting-info">
                  <span class="setting-title">播放满 95% 自动归档进度</span>
                  <span class="setting-desc">看完后自动从「继续观看」架移除，保持首页清爽</span>
                </div>
                ${renderSwitch("autoArchive95", state.autoArchive95)}
              </div>
            </div>
          </div>
        </div>
      `}
    </div>
  `;
}

function renderDesktopPlayer() {
  const v = activeVideo();
  return `
    <div class="cinema-stage">
      <canvas id="desktop-video-canvas" class="cinema-canvas" width="1180" height="748"></canvas>

      <div class="sub-live-overlay" style="top:${Math.min(80, state.subPos - 7)}%;right:${state.dPlaylistDrawer ? "324px" : state.dTrackPopover ? "376px" : "16px"};transform:translateY(-100%);z-index:18">
        ${state.selectedSub !== "off" ? `
          <div class="sub-live-text" style="${subtitleInlineStyle(1)}">
            我们曾仰望星空，思考我们在宇宙中的位置<br/>
            <span style="font-size:0.78em;opacity:0.88">We used to look up at the sky and wonder at our place in the stars.</span>
          </div>
        ` : ""}
      </div>

      ${state.dTrackPopover ? `
        <div class="player-popover lg-menu se">
          <div class="track-group-label">字幕轨道 · OneDrive 同目录自动匹配</div>
          <div>
            ${SUB_TRACKS.map((tr) => `
              <button class="track-opt ${state.selectedSub === tr.id ? "is-selected" : ""}" data-act="select-sub" data-val="${tr.id}">
                <span>${tr.label}</span>
                <span style="font-size:11px;opacity:0.72">${state.selectedSub === tr.id ? "✓" : tr.badge}</span>
              </button>
            `).join("")}
          </div>
          <div style="border-top:1px solid rgba(255,255,255,0.12);padding-top:8px;display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:12px;color:rgba(255,255,255,0.75)">音轨：FLAC 5.1 无损原声</span>
            <button class="osd-btn" style="height:28px;color:#adc6ff" data-act="jump-sub-studio">字幕外观 →</button>
          </div>
        </div>
      ` : ""}

      ${state.dPlaylistDrawer ? `
        <div class="player-drawer lg-menu se">
          <div style="padding:14px 16px;border-bottom:1px solid rgba(255,255,255,0.1);display:flex;justify-content:space-between;align-items:center">
            <span style="font-size:13.5px;font-weight:700">当前目录播单 (${VIDEOS.length})</span>
            <button class="osd-btn" style="height:28px;min-width:28px;padding:0" data-act="toggle-d-drawer">✕</button>
          </div>
          <div style="flex:1;overflow-y:auto;padding:8px;display:flex;flex-direction:column;gap:4px">
            ${VIDEOS.map((item, idx) => `
              <button class="track-opt ${item.id === v.id ? "is-selected" : ""}" style="padding:10px 12px" data-act="d-play" data-id="${item.id}">
                <div style="min-width:0">
                  <div style="font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${idx + 1}. ${item.cleanTitle}</div>
                  <div class="tabular" style="font-size:11px;opacity:0.65;margin-top:2px">${item.duration} · ${item.subs}</div>
                </div>
              </button>
            `).join("")}
          </div>
        </div>
      ` : ""}

      <!-- Liquid Glass Floating Control Capsule -->
      <div class="lg-player-dock lg-pill se">
        <div class="seek-row">
          <span class="seek-time tabular">${v.pos || "00:24:18"}</span>
          <div class="seek-track" data-act="scrub">
            <div class="seek-buffered" style="width:${Math.min(100, Math.round(state.scrubRatio * 100) + 22)}%"></div>
            <div class="seek-fill" style="width:${Math.round(state.scrubRatio * 100)}%"></div>
            <div class="seek-thumb" style="left:${Math.round(state.scrubRatio * 100)}%"></div>
          </div>
          <span class="seek-time tabular" style="text-align:right">${v.duration}</span>
        </div>

        <div class="dock-controls">
          <div class="dock-side">
            <button class="osd-btn" title="静音">${ICONS.volume}</button>
            <div style="width:72px;height:5px;border-radius:99px;background:rgba(255,255,255,0.22);overflow:hidden">
              <div style="width:78%;height:100%;background:#ffffff;border-radius:99px"></div>
            </div>
            <span class="tabular" style="font-size:11.5px;color:rgba(255,255,255,0.72);margin-left:6px">${v.res.split(" · ")[0]}</span>
          </div>

          <div class="dock-center">
            <button class="osd-btn" title="上一集">${ICONS.prev}</button>
            <button class="osd-play-main lg-lens" data-act="toggle-play" title="播放/暂停">${state.playing ? ICONS.pause : ICONS.play}</button>
            <button class="osd-btn" title="下一集">${ICONS.next}</button>
          </div>

          <div class="dock-side is-right">
            <button class="osd-btn tabular" data-act="cycle-rate">${state.rate}</button>
            <button class="osd-btn ${state.dTrackPopover ? "is-active" : ""}" data-act="toggle-d-tracks">${ICONS.subtitles} 字幕/音轨</button>
            <button class="osd-btn ${state.dPlaylistDrawer ? "is-active" : ""}" data-act="toggle-d-drawer">${ICONS.playlist} 选集</button>
            <button class="osd-btn" title="全屏">${ICONS.fullscreen}</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderDesktopLogin() {
  return `
    <div style="flex:1;display:flex;align-items:center;justify-content:center;padding:32px;background:radial-gradient(circle at 30% 20%, color-mix(in srgb, var(--primary) 18%, transparent), transparent 55%), var(--page)">
      <div class="se" style="width:760px;max-width:100%;border-radius:32px;background:var(--card);display:grid;grid-template-columns:300px 1fr;overflow:hidden;box-shadow:var(--lg-shadow)">
        <div style="padding:32px;background:var(--primary-container);color:var(--on-primary-container);display:flex;flex-direction:column;justify-content:space-between;gap:24px">
          <div style="display:flex;flex-direction:column;gap:16px">
            <div class="fc-badge is-primary" style="width:48px;height:48px;border-radius:16px">${ICONS.film}</div>
            <div>
              <h2 style="font-size:20px;font-weight:700;letter-spacing:-0.02em">OneDrive 影音播放器</h2>
              <p style="font-size:12.5px;line-height:1.6;opacity:0.86;margin-top:8px">零转码云盘直连 · 原生 libmpv 蓝光级硬解与外挂 ASS 字幕自动匹配。</p>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:9px;font-size:12px;opacity:0.9">
            <div>✓ Files.Read 纯只读安全授权</div>
            <div>✓ Windows DPAPI 本机加密凭证</div>
            <div>✓ FlClash Liquid Glass 液态玻璃交互</div>
          </div>
        </div>

        <div style="padding:36px;display:flex;flex-direction:column;justify-content:center;gap:20px">
          <div>
            <h3 style="font-size:19px;font-weight:700">浏览器设备码安全登录</h3>
            <p class="setting-desc" style="margin-top:6px">无需在应用内输入密码，复制一次性验证码前往 Microsoft 官方页面确认即可。</p>
          </div>

          <div class="se" style="padding:22px;border-radius:22px;background:var(--block);text-align:center">
            <span style="font-size:11px;font-weight:600;color:var(--muted);letter-spacing:0.08em">MICROSOFT 设备验证码</span>
            <div class="tabular" style="font-size:30px;font-weight:700;letter-spacing:0.16em;margin-top:6px;font-family:var(--mono);color:var(--primary)">F8K9 - M2X4</div>
            <span style="font-size:12px;color:var(--on-surface-variant);margin-top:4px;display:block">microsoft.com/devicelogin</span>
          </div>

          <div style="display:flex;gap:10px">
            <button class="btn btn-primary" style="flex:1;height:42px;border-radius:21px" data-act="d-screen" data-val="browse">复制并模拟授权成功</button>
            <button class="btn btn-block" style="height:42px;border-radius:21px" data-act="d-screen" data-val="browse">返回</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderDesktopWindow() {
  if (state.dScreen === "player") {
    const v = activeVideo();
    return `
      <div class="desktop-window se">
        <!-- Floating Liquid Glass Cinema Top Capsule -->
        <div class="win-titlebar is-cinema lg-pill">
          <div style="display:flex;align-items:center;gap:10px;min-width:0">
            <button class="osd-btn" style="height:30px;padding:0 12px" data-act="d-screen" data-val="browse">${ICONS.back} 媒体库</button>
            <span style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${v.cleanTitle}</span>
            <span class="tabular" style="font-size:11.5px;opacity:0.72">${v.res}</span>
          </div>
          <div class="win-controls" style="gap:2px">
            <span class="win-ctrl-btn">─</span>
            <span class="win-ctrl-btn">□</span>
            <button class="win-ctrl-btn is-close" data-act="d-screen" data-val="browse">✕</button>
          </div>
        </div>
        ${renderDesktopPlayer()}
      </div>
    `;
  }

  const col = state.dSidebarCollapsed;
  const np = activeVideo();

  return `
    <div class="desktop-window se">
      <div class="win-titlebar">
        <div class="win-brand">
          <span class="win-brand-badge">${ICONS.film}</span>
          <span>OneDrive Video Player</span>
        </div>
        <div class="win-controls">
          <span class="win-ctrl-btn">─</span>
          <span class="win-ctrl-btn">□</span>
          <span class="win-ctrl-btn is-close">✕</span>
        </div>
      </div>

      ${state.dScreen === "login" ? renderDesktopLogin() : `
        <div class="desktop-body">
          <aside class="app-sidebar ${col ? "is-collapsed" : ""}">
            <div class="sidebar-group">
              <button class="source-card se elastic" data-act="open-folder-modal" title="切换 OneDrive 媒体库根目录">
                <div class="source-card-main">
                  <span class="fc-badge is-primary se" style="width:34px;height:34px;border-radius:12px">${ICONS.cloud}</span>
                  ${col ? "" : `<div style="min-width:0"><span class="source-label">OneDrive 媒体源</span><span class="source-name">${state.dRootName}</span></div>`}
                </div>
                ${col ? "" : `<span style="color:var(--muted)">${ICONS.chevDown}</span>`}
              </button>

              <nav class="nav-list">
                <button class="nav-item se ${state.dScreen === "browse" ? "is-active" : ""}" data-act="d-screen" data-val="browse">
                  <span class="nav-item-left"><span class="nav-ico">${ICONS.folder}</span> ${col ? "" : "<span>媒体库</span>"}</span>
                  ${col ? "" : '<span class="nav-kbd">^1</span>'}
                </button>
                <button class="nav-item se ${state.dScreen === "recent" ? "is-active" : ""}" data-act="d-screen" data-val="recent">
                  <span class="nav-item-left"><span class="nav-ico">${ICONS.clock}</span> ${col ? "" : "<span>最近播放</span>"}</span>
                  ${col ? "" : '<span class="nav-kbd">^2</span>'}
                </button>
                <button class="nav-item se ${state.dScreen === "settings" ? "is-active" : ""}" data-act="d-screen" data-val="settings">
                  <span class="nav-item-left"><span class="nav-ico">${ICONS.settings}</span> ${col ? "" : "<span>偏好设置</span>"}</span>
                  ${col ? "" : '<span class="nav-kbd">^3</span>'}
                </button>
              </nav>
            </div>

            <div style="display:flex;flex-direction:column;gap:10px">
              ${col ? "" : `
                <div class="now-playing-mini se elastic" data-act="d-screen" data-val="player" title="点击切至独立液态玻璃播放窗口">
                  <div class="np-halo"></div>
                  <div class="np-top"><span class="np-chip">● 播放窗 1/3</span><span>展开 →</span></div>
                  <div class="np-title">${np.cleanTitle}</div>
                  <div class="np-bar"><span style="width:${Math.round(state.scrubRatio * 100)}%"></span></div>
                </div>
              `}
              <div class="sidebar-footer">
                <button class="account-pill se" data-act="d-open-account">
                  <div class="avatar-circle">Y</div>
                  ${col ? "" : `<div style="min-width:0"><div style="font-size:13px;font-weight:600;color:var(--on-surface)">Yoytsugi</div><div style="font-size:11px;color:var(--muted)">OneDrive 已就绪</div></div>`}
                </button>
                <button class="lg-icon-pill" style="padding:0;width:34px;height:34px;color:var(--on-surface-variant)" data-act="toggle-sidebar" title="折叠/展开侧栏">${ICONS.sidebar}</button>
              </div>
            </div>
          </aside>

          <main class="desktop-stage se">
            ${state.dScreen === "recent"
              ? renderDesktopRecent()
              : state.dScreen === "settings"
                ? renderDesktopSettings()
                : renderDesktopBrowse()}
          </main>
        </div>
      `}

      <!-- FlClash Liquid Glass AlertDialog / Selection Sheet -->
      ${state.dModalFolder ? `
        <div class="modal-scrim" data-act="close-folder-modal">
          <div class="modal-card lg-menu se" onclick="event.stopPropagation()">
            <div style="display:flex;justify-content:space-between;align-items:center">
              <div>
                <div style="font-size:16px;font-weight:700">选择 OneDrive 媒体库根目录</div>
                <div style="font-size:12px;color:var(--on-surface-variant);margin-top:3px">液态玻璃浮层 · 自动扫描并匹配同目录外挂字幕</div>
              </div>
              <button class="lg-icon-pill" style="padding:0;width:32px;height:32px" data-act="close-folder-modal">✕</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px">
              ${["影视收藏", "整个 OneDrive 根目录", "4K 蓝光原盘归档", "动漫与番剧追番"].map((name) => `
                <button class="fc-block-row se elastic" style="min-height:48px;background:${state.dRootName === name ? "var(--primary-container)" : "rgba(255,255,255,0.08)"};color:${state.dRootName === name ? "var(--on-primary-container)" : "var(--on-surface)"}" data-act="pick-root" data-val="${name}">
                  <span style="display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:600">${ICONS.folder} <span>${name}</span></span>
                  ${state.dRootName === name ? ICONS.check : ""}
                </button>
              `).join("")}
            </div>
          </div>
        </div>
      ` : ""}
    </div>
  `;
}
