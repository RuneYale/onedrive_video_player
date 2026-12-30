/*!
 * [INPUT]: depends on nsh_platform_windows (NativeComponent, ComponentContext, Components, Placement, DirectComposition), serde_json, crate::mpv_worker, and crate::subtitle_assets
 * [OUTPUT]: exports MPV_VIDEO_COMPONENT_NAME ("com.odvp.mpv_video") and register_windows_components()
 * [POS]: DirectComposition NativeComponent UI-thread adapter bridging TSX props/commands and visual placement to mpv_worker inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

/// Registered native component identifier for TSX (`nativeComponent("com.odvp.mpv_video")`).
pub const MPV_VIDEO_COMPONENT_NAME: &str = "com.odvp.mpv_video";

#[cfg(target_os = "windows")]
mod win {
    use std::rc::Rc;
    use std::sync::atomic::Ordering;
    use std::sync::{Arc, mpsc};
    use std::thread::{self, JoinHandle};

    use nsh_platform_windows::windows::{
        Win32::Graphics::DirectComposition::{
            IDCompositionDesktopDevice, IDCompositionRectangleClip, IDCompositionVisual2,
            IDCompositionVisual3,
        },
        core::Interface,
    };
    use nsh_platform_windows::{ComponentContext, Components, NativeComponent, Placement};
    use serde_json::Value as JsonValue;

    use super::MPV_VIDEO_COMPONENT_NAME;
    use crate::mpv_worker::{SharedState, WorkerMsg, pack_size, run_worker};
    use crate::subtitle_assets::SubtitleFontAsset;

    pub(crate) fn register(components: &Components) {
        components.register(
            MPV_VIDEO_COMPONENT_NAME,
            Rc::new(|ctx| Box::new(MpvVideoComponent::new(ctx))),
        );
    }

    struct VisualHost {
        device: IDCompositionDesktopDevice,
        outer: IDCompositionVisual2,
        inner: IDCompositionVisual2,
        corners: IDCompositionRectangleClip,
        last_placement: Option<Placement>,
        bound_swap_gen: u64,
    }

    /// DirectComposition native component backed by libmpv + ANGLE zero-copy rendering.
    pub(crate) struct MpvVideoComponent {
        shared: Arc<SharedState>,
        tx: mpsc::Sender<WorkerMsg>,
        worker: Option<JoinHandle<()>>,
        visual: Option<VisualHost>,
        last_src: Option<String>,
    }

    impl MpvVideoComponent {
        fn new(ctx: ComponentContext) -> Self {
            let shared = Arc::new(SharedState::new());
            let (tx, rx) = mpsc::channel();
            let worker_shared = Arc::clone(&shared);
            let worker_tx = tx.clone();
            let worker = match thread::Builder::new()
                .name("odvp-mpv-render".to_owned())
                .spawn(move || run_worker(worker_shared, worker_tx, rx, ctx))
            {
                Ok(handle) => Some(handle),
                Err(err) => {
                    log::error!("odvp-native: failed to spawn render worker thread: {err}");
                    shared.publish_failure();
                    None
                }
            };
            Self {
                shared,
                tx,
                worker,
                visual: None,
                last_src: None,
            }
        }

        fn send(&self, msg: WorkerMsg) {
            let _ = self.tx.send(msg);
            self.shared.wakeup.wakeup();
        }
    }

    impl NativeComponent for MpvVideoComponent {
        fn composed(&self) -> bool {
            true
        }

        fn visual(&mut self, device: &IDCompositionDesktopDevice) -> Option<IDCompositionVisual2> {
            // Wait briefly for initial swap chain; if still initializing, bind lazily in placed().
            let initial = self.shared.wait_initial_swap();
            // Always allocate fresh visuals on `device` so cross-window migration binds cleanly.
            let built: nsh_platform_windows::windows::core::Result<VisualHost> = (|| unsafe {
                let outer = device.CreateVisual()?;
                let inner = device.CreateVisual()?;
                let corners = device.CreateRectangleClip()?;
                inner.SetClip(&corners)?;
                let bound_swap_gen = if let Some((swap_chain, generation)) = initial {
                    inner.SetContent(&swap_chain.0)?;
                    generation
                } else {
                    0
                };
                outer.AddVisual(&inner, true, None)?;
                Ok(VisualHost {
                    device: device.clone(),
                    outer,
                    inner,
                    corners,
                    last_placement: None,
                    bound_swap_gen,
                })
            })();
            match built {
                Ok(host) => {
                    let outer = host.outer.clone();
                    self.visual = Some(host);
                    Some(outer)
                }
                Err(err) => {
                    log::error!("odvp-native: failed to create DirectComposition visuals: {err}");
                    None
                }
            }
        }

        fn placed(&mut self, at: Option<Placement>) {
            let Some(host) = self.visual.as_mut() else {
                return;
            };
            let Some(p) = at else {
                host.last_placement = None;
                return;
            };

            // Bind initial swap chain lazily or rebind after DXGI_ERROR_DEVICE_REMOVED.
            if let Some((swap_chain, generation)) = self.shared.current_swap()
                && generation != host.bound_swap_gen
            {
                unsafe {
                    if host.inner.SetContent(&swap_chain.0).is_ok() {
                        let _ = host.device.Commit();
                        host.bound_swap_gen = generation;
                    }
                }
            }

            if host.last_placement != Some(p) {
                host.last_placement = Some(p);
                let (w, h) = (p.size.0.max(1) as f32, p.size.1.max(1) as f32);
                unsafe {
                    let _ = host.inner.SetTransform2(&p.matrix);
                    let c = &host.corners;
                    let _ = c.SetLeft2(0.0);
                    let _ = c.SetTop2(0.0);
                    let _ = c.SetRight2(w);
                    let _ = c.SetBottom2(h);
                    let [tl, tr, br, bl] = p.radii;
                    let _ = c.SetTopLeftRadiusX2(tl);
                    let _ = c.SetTopLeftRadiusY2(tl);
                    let _ = c.SetTopRightRadiusX2(tr);
                    let _ = c.SetTopRightRadiusY2(tr);
                    let _ = c.SetBottomRightRadiusX2(br);
                    let _ = c.SetBottomRightRadiusY2(br);
                    let _ = c.SetBottomLeftRadiusX2(bl);
                    let _ = c.SetBottomLeftRadiusY2(bl);
                    let _ = host.outer.SetClip2(&p.clip);
                    if let Ok(v3) = host.outer.cast::<IDCompositionVisual3>() {
                        let _ = v3.SetOpacity2(p.alpha.clamp(0.0, 1.0));
                    }
                }
            }

            // Never block UI thread in placed(): store atomic size and wake render thread.
            let packed = pack_size(p.size.0.max(1) as u32, p.size.1.max(1) as u32);
            if self.shared.desired_size.swap(packed, Ordering::AcqRel) != packed {
                self.shared.wakeup.wakeup();
            }
        }

        fn set_prop(&mut self, name: &str, value: Option<&JsonValue>) {
            match name {
                "src" => {
                    let next = value
                        .and_then(JsonValue::as_str)
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .map(str::to_owned);
                    if next != self.last_src {
                        self.last_src = next.clone();
                        match next {
                            Some(url) => self.send(WorkerMsg::Open {
                                url,
                                start_seconds: None,
                                paused: None,
                            }),
                            None => self.send(WorkerMsg::Stop),
                        }
                    }
                }
                "paused" => {
                    if let Some(paused) = value.and_then(JsonValue::as_bool) {
                        self.send(WorkerMsg::SetPaused(paused));
                    }
                }
                "volume" => {
                    if let Some(vol) = value.and_then(JsonValue::as_f64) {
                        self.send(WorkerMsg::SetVolume(vol));
                    }
                }
                "muted" => {
                    if let Some(muted) = value.and_then(JsonValue::as_bool) {
                        self.send(WorkerMsg::SetMuted(muted));
                    }
                }
                "rate" => {
                    if let Some(rate) = value.and_then(JsonValue::as_f64) {
                        self.send(WorkerMsg::SetRate(rate));
                    }
                }
                "subtitleStyleJson" => {
                    if let Some(v) = value {
                        if let Some(s) = v.as_str() {
                            if let Ok(parsed) = serde_json::from_str::<JsonValue>(s) {
                                self.send(WorkerMsg::SetSubtitleStyle(parsed));
                            }
                        } else if v.is_object() {
                            self.send(WorkerMsg::SetSubtitleStyle(v.clone()));
                        }
                    }
                }
                _ => {}
            }
        }

        fn command(&mut self, name: &str, args: &JsonValue) {
            match name {
                "open" => {
                    let url = args
                        .get("url")
                        .and_then(JsonValue::as_str)
                        .or_else(|| args.as_str())
                        .map(str::trim)
                        .filter(|s| !s.is_empty());
                    if let Some(url) = url {
                        let start_seconds = args.get("startSeconds").and_then(JsonValue::as_f64);
                        let paused = args.get("paused").and_then(JsonValue::as_bool);
                        self.last_src = Some(url.to_owned());
                        self.send(WorkerMsg::Open {
                            url: url.to_owned(),
                            start_seconds,
                            paused,
                        });
                    }
                }
                "seek" => {
                    let secs = args
                        .get("seconds")
                        .and_then(JsonValue::as_f64)
                        .or_else(|| args.as_f64());
                    if let Some(secs) = secs.filter(|s| s.is_finite()) {
                        self.send(WorkerMsg::Seek(secs.max(0.0)));
                    }
                }
                "setPaused" => {
                    let paused = args
                        .get("paused")
                        .and_then(JsonValue::as_bool)
                        .or_else(|| args.as_bool());
                    if let Some(paused) = paused {
                        self.send(WorkerMsg::SetPaused(paused));
                    }
                }
                "setVolume" => {
                    let vol = args
                        .get("volume")
                        .and_then(JsonValue::as_f64)
                        .or_else(|| args.as_f64());
                    if let Some(vol) = vol.filter(|v| v.is_finite()) {
                        self.send(WorkerMsg::SetVolume(vol));
                    }
                }
                "setMuted" => {
                    let muted = args
                        .get("muted")
                        .and_then(JsonValue::as_bool)
                        .or_else(|| args.as_bool());
                    if let Some(muted) = muted {
                        self.send(WorkerMsg::SetMuted(muted));
                    }
                }
                "setRate" => {
                    let rate = args
                        .get("rate")
                        .and_then(JsonValue::as_f64)
                        .or_else(|| args.as_f64());
                    if let Some(rate) = rate.filter(|v| v.is_finite()) {
                        self.send(WorkerMsg::SetRate(rate));
                    }
                }
                "setAudioTrack" => {
                    if let Some(id) = extract_track_id(args) {
                        self.send(WorkerMsg::SetAudioTrack(id));
                    }
                }
                "setSubtitleTrack" => {
                    if let Some(id) = extract_track_id(args) {
                        self.send(WorkerMsg::SetSubtitleTrack(id));
                    }
                }
                "loadExternalSubtitle" => {
                    if let Some(url) = args
                        .get("url")
                        .and_then(JsonValue::as_str)
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                    {
                        let title = args
                            .get("title")
                            .and_then(JsonValue::as_str)
                            .map(str::to_owned);
                        self.send(WorkerMsg::LoadExternalSubtitle {
                            url: url.to_owned(),
                            title,
                        });
                    }
                }
                "setSubtitleFonts" => {
                    let scope = args
                        .get("scope")
                        .and_then(JsonValue::as_str)
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                        .unwrap_or("default")
                        .to_owned();
                    let fonts: Vec<SubtitleFontAsset> = args
                        .get("fonts")
                        .and_then(JsonValue::as_array)
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|item| {
                                    let name = item
                                        .get("name")
                                        .and_then(JsonValue::as_str)
                                        .map(str::trim)
                                        .filter(|s| !s.is_empty())?;
                                    let url = item
                                        .get("url")
                                        .and_then(JsonValue::as_str)
                                        .map(str::trim)
                                        .filter(|s| !s.is_empty())?;
                                    Some(SubtitleFontAsset {
                                        name: name.to_owned(),
                                        url: url.to_owned(),
                                    })
                                })
                                .collect()
                        })
                        .unwrap_or_default();
                    if !fonts.is_empty() {
                        self.send(WorkerMsg::LoadSubtitleFonts { scope, fonts });
                    }
                }
                "setSubtitleStyle" => {
                    let parsed = if let Some(s) = args.as_str() {
                        serde_json::from_str::<JsonValue>(s).ok()
                    } else if args.is_object() {
                        Some(args.clone())
                    } else {
                        None
                    };
                    if let Some(style) = parsed {
                        self.send(WorkerMsg::SetSubtitleStyle(style));
                    }
                }
                "stop" => {
                    self.last_src = None;
                    self.send(WorkerMsg::Stop);
                }
                _ => {}
            }
        }
    }

    impl Drop for MpvVideoComponent {
        fn drop(&mut self) {
            // Detach DComp swap chain reference immediately on the UI thread.
            if let Some(host) = self.visual.take() {
                unsafe {
                    let _ = host.inner.SetContent(None);
                    let _ = host.device.Commit();
                }
            }
            // Signal background worker to abort network streams & free mpv/ANGLE asynchronously.
            // Never call `handle.join()` on the Windows UI thread: a slow FFmpeg network teardown
            // in `mpv_terminate_destroy` would freeze the entire application window.
            self.shared.stop.store(true, Ordering::Release);
            let _ = self.tx.send(WorkerMsg::Shutdown);
            self.shared.wakeup.wakeup();
            let _ = self.worker.take();
        }
    }

    fn extract_track_id(args: &JsonValue) -> Option<String> {
        let target = args.get("id").unwrap_or(args);
        if let Some(s) = target.as_str() {
            let trimmed = s.trim();
            (!trimmed.is_empty()).then(|| trimmed.to_owned())
        } else if let Some(n) = target.as_i64() {
            Some(n.to_string())
        } else if target.is_null() || target.as_bool() == Some(false) {
            Some("no".to_owned())
        } else {
            None
        }
    }
}

#[cfg(target_os = "windows")]
pub(crate) fn register_windows_components(components: &nsh_platform_windows::Components) {
    win::register(components);
}
