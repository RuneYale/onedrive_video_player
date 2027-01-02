/*!
 * [INPUT]: depends on nsh_platform_windows::ComponentContext, serde_json, crate::angle_dcomp, crate::dll_loader, crate::mpv_events, crate::mpv_ffi, crate::stream_proxy, crate::subtitle_assets, and crate::subtitle_style
 * [OUTPUT]: exports SharedState, WorkerMsg, pack_size, and run_worker() driving libmpv events and ANGLE zero-copy rendering on a dedicated thread
 * [POS]: background media/render worker thread owned by MpvVideoComponent inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::ffi::c_void;
use std::path::Path;
use std::ptr;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, mpsc};
use std::time::{Duration, Instant};

use nsh_platform_windows::ComponentContext;
use serde_json::{Value as JsonValue, json};

use crate::angle_dcomp::{AngleDcompPipeline, RenderError, SendSwapChain};
use crate::dll_loader::{NativeDllPaths, probe_dlls};
use crate::mpv_events::{
    CMD_LOADFILE, CMD_SEEK, CMD_STOP, CMD_SUB_ADD, CMD_SUB_RELOAD, PlaybackSnapshot, emit_progress,
    handle_mpv_event, observe_mpv_properties,
};
use crate::mpv_ffi::{
    MPV_EVENT_NONE, MPV_EVENT_SHUTDOWN, MPV_RENDER_UPDATE_FRAME, MpvClient, MpvLib,
    MpvRenderContext, MpvWakeup,
};
use crate::stream_proxy::{StreamProxyHandle, proxy_stream_url};
use crate::subtitle_assets::{SubtitleFontAsset, stage_external_subtitle, stage_subtitle_fonts};
use crate::subtitle_style::subtitle_style_to_mpv_props;

const PROGRESS_THROTTLE: Duration = Duration::from_millis(250);
const DEFAULT_SIZE: (u32, u32) = (640, 360);

// ============================================================================
// Cross-Thread Shared State & Command Messages
// ============================================================================

#[derive(Clone)]
enum SwapInit {
    Pending,
    Ready {
        swap_chain: SendSwapChain,
        generation: u64,
    },
    Failed,
}

pub(crate) struct SharedState {
    swap_slot: Mutex<SwapInit>,
    swap_ready: Condvar,
    /// Packed physical pixel size: `(width << 32) | height`.
    pub desired_size: AtomicU64,
    pub needs_render: AtomicBool,
    pub stop: AtomicBool,
    pub wakeup: MpvWakeup,
}

impl SharedState {
    pub(crate) fn new() -> Self {
        Self {
            swap_slot: Mutex::new(SwapInit::Pending),
            swap_ready: Condvar::new(),
            desired_size: AtomicU64::new(pack_size(DEFAULT_SIZE.0, DEFAULT_SIZE.1)),
            needs_render: AtomicBool::new(false),
            stop: AtomicBool::new(false),
            wakeup: MpvWakeup::empty(),
        }
    }

    fn publish_swap(&self, swap_chain: SendSwapChain, generation: u64) {
        if let Ok(mut guard) = self.swap_slot.lock() {
            *guard = SwapInit::Ready {
                swap_chain,
                generation,
            };
        }
        self.swap_ready.notify_all();
    }

    pub(crate) fn publish_failure(&self) {
        if let Ok(mut guard) = self.swap_slot.lock() {
            *guard = SwapInit::Failed;
        }
        self.swap_ready.notify_all();
    }

    pub(crate) fn wait_initial_swap(&self) -> Option<(SendSwapChain, u64)> {
        let guard = self.swap_slot.lock().ok()?;
        let (guard, _) = self
            .swap_ready
            .wait_timeout_while(guard, Duration::from_millis(50), |s| {
                matches!(s, SwapInit::Pending)
            })
            .ok()?;
        match &*guard {
            SwapInit::Ready {
                swap_chain,
                generation,
            } => Some((swap_chain.clone(), *generation)),
            _ => None,
        }
    }

    pub(crate) fn current_swap(&self) -> Option<(SendSwapChain, u64)> {
        let guard = self.swap_slot.lock().ok()?;
        match &*guard {
            SwapInit::Ready {
                swap_chain,
                generation,
            } => Some((swap_chain.clone(), *generation)),
            _ => None,
        }
    }
}

#[inline]
pub(crate) fn pack_size(w: u32, h: u32) -> u64 {
    ((w.max(1) as u64) << 32) | (h.max(1) as u64)
}

#[inline]
fn unpack_size(packed: u64) -> (u32, u32) {
    (((packed >> 32) as u32).max(1), (packed as u32).max(1))
}

pub(crate) enum WorkerMsg {
    Open {
        url: String,
        start_seconds: Option<f64>,
        paused: Option<bool>,
    },
    Seek(f64),
    SetPaused(bool),
    SetVolume(f64),
    SetMuted(bool),
    SetRate(f64),
    SetAudioTrack(String),
    SetSubtitleTrack(String),
    LoadExternalSubtitle {
        url: String,
        title: Option<String>,
    },
    ApplyStagedSubtitle {
        seq: u64,
        target: String,
        title: Option<String>,
    },
    LoadSubtitleFonts {
        scope: String,
        fonts: Vec<SubtitleFontAsset>,
    },
    ApplySubtitleFontsDir {
        seq: u64,
        dir: String,
    },
    SetSubtitleStyle(JsonValue),
    Stop,
    Shutdown,
}

// ============================================================================
// Worker Entry & Main Event/Render Loop
// ============================================================================

unsafe extern "C" fn on_mpv_render_update(cb_ctx: *mut c_void) {
    if cb_ctx.is_null() {
        return;
    }
    let shared = unsafe { &*(cb_ctx as *const SharedState) };
    shared.needs_render.store(true, Ordering::Release);
    shared.wakeup.wakeup();
}

pub(crate) fn run_worker(
    shared: Arc<SharedState>,
    tx: mpsc::Sender<WorkerMsg>,
    rx: mpsc::Receiver<WorkerMsg>,
    ctx: ComponentContext,
) {
    let paths = probe_dlls();
    if let Err(err) = run_worker_inner(&shared, &tx, &rx, &ctx, paths) {
        log::error!("odvp-native: video worker error: {err}");
        shared.publish_failure();
        ctx.emit("error", json!({ "message": err }));
    }
}

fn run_worker_inner(
    shared: &Arc<SharedState>,
    tx: &mpsc::Sender<WorkerMsg>,
    rx: &mpsc::Receiver<WorkerMsg>,
    ctx: &ComponentContext,
    paths: NativeDllPaths,
) -> Result<(), String> {
    if let Some(err) = paths.missing_error() {
        return Err(err);
    }
    let mpv_path = paths.mpv_path.ok_or("Missing libmpv-2.dll")?;
    let egl_path = paths.egl_path.ok_or("Missing libEGL.dll")?;
    let gles_path = paths.gles_path.ok_or("Missing libGLESv2.dll")?;

    let (init_w, init_h) = unpack_size(shared.desired_size.load(Ordering::Acquire));
    let mut swap_gen: u64 = 1;
    let mut pipeline = AngleDcompPipeline::new(&egl_path, &gles_path, init_w, init_h)?;
    shared.publish_swap(pipeline.swap_chain(), swap_gen);
    // Wake the UI thread once so lazy visual binding runs immediately if visual() timed out.
    ctx.redraw();

    let mpv_lib = MpvLib::load_cached(&mpv_path)?;
    let mut mpv = MpvClient::create(mpv_lib)?;
    mpv.bind_wakeup(shared.wakeup.clone());
    mpv.request_log_messages("warn");
    configure_mpv(&mpv);
    mpv.initialize()?;
    observe_mpv_properties(&mpv)?;

    let mut render_ctx = pipeline.create_mpv_render_context(&mpv)?;
    let cb_ptr = Arc::into_raw(Arc::clone(shared)) as *mut c_void;
    unsafe {
        (mpv.lib().mpv_render_context_set_update_callback)(
            render_ctx,
            Some(on_mpv_render_update),
            cb_ptr,
        );
    }

    let mut state = PlaybackSnapshot {
        volume: 100.0,
        rate: 1.0,
        ..Default::default()
    };
    let mut last_progress_emit = Instant::now() - PROGRESS_THROTTLE;
    let mut progress_dirty = false;
    let mut force_redraw = false;
    let mut active_proxy: Option<StreamProxyHandle> = None;
    let mut sub_load_seq: u64 = 0;
    let mut font_load_seq: u64 = 0;

    'main: loop {
        if shared.stop.load(Ordering::Acquire) {
            break;
        }

        while let Ok(msg) = rx.try_recv() {
            match msg {
                WorkerMsg::Shutdown => {
                    active_proxy = None;
                    let _ = mpv.command_async(CMD_STOP, &["stop"]);
                    break 'main;
                }
                other => apply_worker_msg(
                    &mpv,
                    other,
                    &mut state,
                    &mut active_proxy,
                    &mut sub_load_seq,
                    &mut font_load_seq,
                    shared,
                    tx,
                    ctx,
                ),
            }
        }

        let (want_w, want_h) = unpack_size(shared.desired_size.load(Ordering::Acquire));
        if (want_w, want_h) != pipeline.size() {
            let need_recover = match pipeline.resize(want_w, want_h) {
                Ok(()) => {
                    force_redraw = true;
                    None
                }
                Err(RenderError::DeviceLost(reason)) => Some(reason),
                Err(RenderError::Other(err)) => {
                    log::warn!("odvp-native: resize error: {err}");
                    (!pipeline.has_surface()).then_some(err)
                }
            };
            if let Some(reason) = need_recover {
                log::warn!("odvp-native: {reason}; rebuilding D3D11/ANGLE pipeline");
                if let Err(err) = recover_device_lost(
                    shared, ctx, &mpv, &mut render_ctx, &mut pipeline, &egl_path, &gles_path,
                    want_w, want_h, cb_ptr, &mut swap_gen,
                ) {
                    ctx.emit("error", json!({ "message": err }));
                    break 'main;
                }
                force_redraw = true;
            }
        }

        if shared.needs_render.swap(false, Ordering::AcqRel) || force_redraw {
            let flags = unsafe { (mpv.lib().mpv_render_context_update)(render_ctx) };
            if (flags & MPV_RENDER_UPDATE_FRAME) != 0 || force_redraw {
                match pipeline.render_frame(&mpv, render_ctx) {
                    Ok(()) => force_redraw = false,
                    Err(RenderError::DeviceLost(reason)) => {
                        log::warn!("odvp-native: {reason}; rebuilding D3D11/ANGLE pipeline");
                        let (w, h) = unpack_size(shared.desired_size.load(Ordering::Acquire));
                        if let Err(err) = recover_device_lost(
                            shared, ctx, &mpv, &mut render_ctx, &mut pipeline, &egl_path,
                            &gles_path, w, h, cb_ptr, &mut swap_gen,
                        ) {
                            ctx.emit("error", json!({ "message": err }));
                            break 'main;
                        }
                        force_redraw = true;
                    }
                    Err(RenderError::Other(err)) => {
                        log::warn!("odvp-native: render frame error: {err}");
                    }
                }
            }
        }

        let mut timeout = if shared.needs_render.load(Ordering::Acquire) || force_redraw {
            0.0
        } else {
            0.25
        };
        while let Some(ev) = mpv.wait_event(timeout) {
            timeout = 0.0;
            if ev.event_id == MPV_EVENT_NONE {
                break;
            }
            if ev.event_id == MPV_EVENT_SHUTDOWN {
                break 'main;
            }
            handle_mpv_event(&mpv, ev, &mut state, &mut progress_dirty, ctx);
        }

        if progress_dirty && last_progress_emit.elapsed() >= PROGRESS_THROTTLE {
            progress_dirty = false;
            last_progress_emit = Instant::now();
            emit_progress(ctx, &state);
        }
    }

    // Strict teardown order:
    // cancel proxy -> detach wakeup -> clear callback & mpv_render_context_free -> reclaim cb_ptr -> mpv_terminate_destroy -> drop EGL/D3D11/SwapChain.
    drop(active_proxy);
    shared.wakeup.detach();
    if !render_ctx.is_null() {
        let _ = pipeline.make_current();
        unsafe {
            (mpv.lib().mpv_render_context_set_update_callback)(render_ctx, None, ptr::null_mut());
            (mpv.lib().mpv_render_context_free)(render_ctx);
        }
    }
    // Always reclaim the Arc created for `cb_ptr`, even if `render_ctx` became null during failed recovery.
    unsafe {
        let _ = Arc::from_raw(cb_ptr as *const SharedState);
    }
    drop(mpv);
    shared.publish_failure();
    drop(pipeline);
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn recover_device_lost(
    shared: &SharedState,
    ctx: &ComponentContext,
    mpv: &MpvClient,
    render_ctx: &mut *mut MpvRenderContext,
    pipeline: &mut AngleDcompPipeline,
    egl_path: &Path,
    gles_path: &Path,
    width: u32,
    height: u32,
    cb_ptr: *mut c_void,
    swap_gen: &mut u64,
) -> Result<(), String> {
    if !render_ctx.is_null() {
        let _ = pipeline.make_current();
        unsafe {
            (mpv.lib().mpv_render_context_set_update_callback)(*render_ctx, None, ptr::null_mut());
            (mpv.lib().mpv_render_context_free)(*render_ctx);
        }
        *render_ctx = ptr::null_mut();
    }
    let next = AngleDcompPipeline::new(egl_path, gles_path, width, height)?;
    *pipeline = next;
    let next_ctx = pipeline.create_mpv_render_context(mpv)?;
    unsafe {
        (mpv.lib().mpv_render_context_set_update_callback)(
            next_ctx,
            Some(on_mpv_render_update),
            cb_ptr,
        );
    }
    *render_ctx = next_ctx;
    *swap_gen += 1;
    shared.publish_swap(pipeline.swap_chain(), *swap_gen);
    ctx.redraw();
    shared.needs_render.store(true, Ordering::Release);
    Ok(())
}

// ============================================================================
// mpv Configuration, Command Dispatch, and Event Translation
// ============================================================================

fn configure_mpv(mpv: &MpvClient) {
    let options = [
        ("vo", "libmpv"),
        // `auto-copy` decodes on GPU and copies safely into ANGLE GLES textures,
        // avoiding D3D11/GLES interop stalls on 10-bit HEVC / MKV streams.
        ("hwdec", "auto-copy"),
        // Disable zero-copy EGL hwdec interop probing: we use `hwdec=auto-copy`,
        // and probing `dxva2-egl` against our D3D11-imported ANGLE EGLDisplay logs
        // `[mpv/libmpv_render/dxva2-egl]: Failed to create EGL surface`.
        ("gpu-hwdec-interop", "no"),
        ("keep-open", "yes"),
        ("idle", "yes"),
        // Preserve ASS/SSA script styling, embedded container fonts, and MKV subtitle preroll.
        ("sub-visibility", "yes"),
        ("sub-ass", "yes"),
        ("sub-ass-override", "no"),
        ("embeddedfonts", "yes"),
        ("sub-font-provider", "auto"),
        ("sub-ass-scale-with-window", "no"),
        ("sub-codepage", "auto"),
        ("demuxer-mkv-subtitle-preroll", "yes"),
        ("tone-mapping", "auto"),
        ("cache", "yes"),
        ("cache-pause", "yes"),
        ("cache-pause-initial", "yes"),
        // Start playback rapidly once 0.5s is demuxed; the 10-worker local Range proxy
        // already maintains a 96 MiB read-ahead window so mpv does not need a 3s stall.
        ("cache-pause-wait", "0.5"),
        ("demuxer-readahead-secs", "120"),
        ("demuxer-max-bytes", "256MiB"),
        ("demuxer-max-back-bytes", "64MiB"),
        // Faster MKV/MP4 header probing and low-latency accurate seeking.
        ("demuxer-lavf-probesize", "2097152"),
        ("demuxer-lavf-analyzeduration", "1.5"),
        ("hr-seek", "yes"),
        ("hr-seek-framedrop", "yes"),
        ("vd-lavc-fast", "yes"),
        ("stream-lavf-o", "reconnect=1,reconnect_streamed=1,reconnect_delay_max=5"),
        ("network-timeout", "20"),
        ("force-seekable", "yes"),
        ("user-agent", "OneDriveVideoPlayer/2.0"),
        ("osd-level", "0"),
        ("audio-client-name", "OneDrive Video Player"),
        ("config", "no"),
    ];
    for (k, v) in options {
        if let Err(err) = mpv.set_option_string(k, v) {
            log::warn!("odvp-native: mpv option `{k}={v}` warning: {err}");
        }
    }
    // Standalone Windows libmpv builds (e.g. media_kit's GnuTLS/OpenSSL DLL) do not
    // bundle a CA certificate file, so forcing `tls-verify=yes` without `tls-ca-file`
    // rejects every OneDrive HTTPS pre-signed stream. Enable strict verification when
    // an explicit CA bundle is provided (or ODVP_FORCE_TLS_VERIFY=1), otherwise follow
    // libmpv's default `tls-verify=no` for media CDN streams (OAuth/Graph API requests
    // still enforce strict Windows root-store TLS via NSH's rustls PlatformVerifier).
    let ca_file = std::env::var("ODVP_TLS_CA_FILE")
        .ok()
        .or_else(|| std::env::var("SSL_CERT_FILE").ok())
        .filter(|p| !p.trim().is_empty() && Path::new(p.trim()).is_file());
    if let Some(ca_path) = ca_file {
        let _ = mpv.set_option_string("tls-ca-file", ca_path.trim());
        if let Err(err) = mpv.set_option_string("tls-verify", "yes") {
            log::warn!("odvp-native: mpv option `tls-verify=yes` warning: {err}");
        }
    } else if std::env::var("ODVP_FORCE_TLS_VERIFY").as_deref() == Ok("1") {
        if let Err(err) = mpv.set_option_string("tls-verify", "yes") {
            log::warn!("odvp-native: mpv option `tls-verify=yes` warning: {err}");
        }
    } else if let Err(err) = mpv.set_option_string("tls-verify", "no") {
        log::warn!("odvp-native: mpv option `tls-verify=no` warning: {err}");
    }
    // Optional version-specific options: silently skipped when absent in older/minimal libmpv builds.
    for (k, v) in [
        ("ytdl", "no"),
        ("osc", "no"),
        ("sub-ass-use-video-data", "all"),
    ] {
        let _ = mpv.set_option_string(k, v);
    }
}

#[allow(clippy::too_many_arguments)]
fn apply_worker_msg(
    mpv: &MpvClient,
    msg: WorkerMsg,
    state: &mut PlaybackSnapshot,
    active_proxy: &mut Option<StreamProxyHandle>,
    sub_load_seq: &mut u64,
    font_load_seq: &mut u64,
    shared: &Arc<SharedState>,
    tx: &mpsc::Sender<WorkerMsg>,
    ctx: &ComponentContext,
) {
    let res = match msg {
        WorkerMsg::Open {
            url,
            start_seconds,
            paused,
        } => {
            *sub_load_seq += 1;
            state.reset_media();
            *active_proxy = None;
            let effective_url = match proxy_stream_url(&url) {
                Ok(handle) => {
                    let local = handle.local_url().to_owned();
                    *active_proxy = Some(handle);
                    local
                }
                Err(reason) => {
                    log::debug!("odvp-native: using direct URL ({reason})");
                    url
                }
            };
            if let Some(want_paused) = paused {
                state.paused = want_paused;
                let _ = mpv.set_property_flag("pause", want_paused);
            }
            match start_seconds.filter(|s| s.is_finite() && *s > 0.0) {
                Some(sec) => {
                    let _ = mpv.set_property_string("start", &format!("+{sec:.3}"));
                }
                None => {
                    let _ = mpv.set_property_string("start", "none");
                }
            }
            mpv.command_async(CMD_LOADFILE, &["loadfile", &effective_url, "replace"])
        }
        WorkerMsg::Seek(seconds) => {
            if !state.loaded_emitted {
                return;
            }
            let target = format!("{seconds:.3}");
            mpv.command_async(CMD_SEEK, &["seek", &target, "absolute"])
        }
        WorkerMsg::SetPaused(paused) => mpv.set_property_flag("pause", paused),
        WorkerMsg::SetVolume(vol) => mpv.set_property_f64("volume", vol.clamp(0.0, 150.0)),
        WorkerMsg::SetMuted(muted) => mpv.set_property_flag("mute", muted),
        WorkerMsg::SetRate(rate) => mpv.set_property_f64("speed", rate.clamp(0.1, 16.0)),
        WorkerMsg::SetAudioTrack(id) => mpv.set_property_string("aid", &id),
        WorkerMsg::SetSubtitleTrack(id) => {
            *sub_load_seq += 1;
            let prev_sid = mpv.get_property_string("sid").unwrap_or_default();
            if id != "no" {
                let _ = mpv.set_property_string("sub-visibility", "yes");
            }
            let res = mpv.set_property_string("sid", &id);
            // Switching to an embedded subtitle mid-playback when the demuxer has already
            // buffered up to 120s ahead leaves that track's packets missing from the cache.
            // A zero-offset exact seek hits the local RAM proxy and re-demuxes the track
            // immediately (and forces a paused-frame redraw).
            if res.is_ok()
                && state.loaded_emitted
                && id != "no"
                && prev_sid != id
                && !(id == "auto" && !prev_sid.is_empty() && prev_sid != "no")
            {
                let _ = mpv.command_async(CMD_SEEK, &["seek", "0", "relative+exact"]);
            }
            res
        }
        WorkerMsg::LoadExternalSubtitle { url, title } => {
            *sub_load_seq += 1;
            let seq = *sub_load_seq;
            let tx_bg = tx.clone();
            let shared_bg = Arc::clone(shared);
            let _ = std::thread::Builder::new()
                .name("odvp-sub-stage".to_owned())
                .spawn(move || {
                    let target = match stage_external_subtitle(&url, title.as_deref()) {
                        Ok(path) => path.to_string_lossy().into_owned(),
                        Err(err) => {
                            log::warn!(
                                "odvp-native: subtitle staging failed ({err}); falling back to remote URL"
                            );
                            url
                        }
                    };
                    let _ = tx_bg.send(WorkerMsg::ApplyStagedSubtitle { seq, target, title });
                    shared_bg.wakeup.wakeup();
                });
            Ok(())
        }
        WorkerMsg::ApplyStagedSubtitle { seq, target, title } => {
            if seq != *sub_load_seq {
                Ok(())
            } else {
                match title {
                    Some(ref t) if !t.is_empty() => {
                        mpv.command_async(CMD_SUB_ADD, &["sub-add", &target, "select", t])
                    }
                    _ => mpv.command_async(CMD_SUB_ADD, &["sub-add", &target, "select"]),
                }
            }
        }
        WorkerMsg::LoadSubtitleFonts { scope, fonts } => {
            *font_load_seq += 1;
            let seq = *font_load_seq;
            let tx_bg = tx.clone();
            let shared_bg = Arc::clone(shared);
            let _ = std::thread::Builder::new()
                .name("odvp-font-stage".to_owned())
                .spawn(move || {
                    match stage_subtitle_fonts(&scope, &fonts) {
                        Ok(dir) => {
                            let _ = tx_bg.send(WorkerMsg::ApplySubtitleFontsDir {
                                seq,
                                dir: dir.to_string_lossy().into_owned(),
                            });
                            shared_bg.wakeup.wakeup();
                        }
                        Err(err) => {
                            log::debug!("odvp-native: companion font staging skipped: {err}");
                        }
                    }
                });
            Ok(())
        }
        WorkerMsg::ApplySubtitleFontsDir { seq, dir } => {
            if seq != *font_load_seq {
                Ok(())
            } else {
                let res = mpv.set_optional_property_string("sub-fonts-dir", &dir).map(|_| ());
                if res.is_ok()
                    && let Some(sid) = mpv.get_property_string("sid")
                    && !sid.is_empty()
                    && sid != "no"
                {
                    let _ = mpv.command_async(CMD_SUB_RELOAD, &["sub-reload"]);
                }
                res
            }
        }
        WorkerMsg::SetSubtitleStyle(style) => {
            for (prop, val) in subtitle_style_to_mpv_props(&style) {
                let result = if prop == "sub-border-style" {
                    mpv.set_optional_property_string(prop, &val).map(|_| ())
                } else {
                    mpv.set_property_string(prop, &val)
                };
                if let Err(err) = result {
                    log::warn!("odvp-native: subtitle style `{prop}={val}` failed: {err}");
                }
            }
            Ok(())
        }
        WorkerMsg::Stop => {
            *sub_load_seq += 1;
            *active_proxy = None;
            state.reset_media();
            mpv.command_async(CMD_STOP, &["stop"])
        }
        WorkerMsg::Shutdown => Ok(()),
    };
    if let Err(err) = res {
        log::warn!("odvp-native: command failed: {err}");
        ctx.emit("error", json!({ "message": err }));
    }
}
