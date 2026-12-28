/**
 * [INPUT]: depends on nsh_platform_windows::ComponentContext, serde_json, crate::angle_dcomp, crate::dll_loader, crate::mpv_ffi, and crate::subtitle_style
 * [OUTPUT]: exports SharedState, WorkerMsg, pack_size, and run_worker() driving libmpv events and ANGLE zero-copy rendering on a dedicated thread
 * [POS]: background media/render worker thread owned by MpvVideoComponent inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::ffi::{CStr, c_int, c_void};
use std::path::Path;
use std::ptr;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, mpsc};
use std::time::{Duration, Instant};

use nsh_platform_windows::ComponentContext;
use serde_json::{Value as JsonValue, json};

use crate::angle_dcomp::{AngleDcompPipeline, RenderError, SendSwapChain};
use crate::dll_loader::{NativeDllPaths, probe_dlls};
use crate::mpv_ffi::{
    MPV_END_FILE_REASON_EOF, MPV_END_FILE_REASON_ERROR, MPV_END_FILE_REASON_QUIT,
    MPV_END_FILE_REASON_REDIRECT, MPV_END_FILE_REASON_STOP, MPV_EVENT_END_FILE,
    MPV_EVENT_FILE_LOADED, MPV_EVENT_NONE, MPV_EVENT_PROPERTY_CHANGE, MPV_EVENT_SHUTDOWN,
    MPV_EVENT_VIDEO_RECONFIG, MPV_FORMAT_DOUBLE, MPV_FORMAT_FLAG, MPV_FORMAT_INT64,
    MPV_FORMAT_NONE, MPV_RENDER_UPDATE_FRAME, MpvClient, MpvEvent, MpvEventEndFile,
    MpvEventProperty, MpvLib, MpvRenderContext, MpvWakeup,
};
use crate::subtitle_style::subtitle_style_to_mpv_props;

const PROP_TIME_POS: u64 = 1;
const PROP_DURATION: u64 = 2;
const PROP_CACHE_DURATION: u64 = 3;
const PROP_PAUSE: u64 = 4;
const PROP_PAUSED_FOR_CACHE: u64 = 5;
const PROP_VOLUME: u64 = 6;
const PROP_MUTE: u64 = 7;
const PROP_SPEED: u64 = 8;
const PROP_TRACK_LIST: u64 = 9;
const PROP_VIDEO_W: u64 = 10;
const PROP_VIDEO_H: u64 = 11;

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

    fn publish_failure(&self) {
        if let Ok(mut guard) = self.swap_slot.lock() {
            *guard = SwapInit::Failed;
        }
        self.swap_ready.notify_all();
    }

    pub(crate) fn wait_initial_swap(&self) -> Option<(SendSwapChain, u64)> {
        let guard = self.swap_slot.lock().ok()?;
        let (guard, _) = self
            .swap_ready
            .wait_timeout_while(guard, Duration::from_millis(400), |s| {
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

    pub(crate) fn try_current_swap(&self) -> Option<(SendSwapChain, u64)> {
        let guard = self.swap_slot.try_lock().ok()?;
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
    SetSubtitleStyle(JsonValue),
    Stop,
    Shutdown,
}

#[derive(Default)]
struct PlaybackSnapshot {
    position: f64,
    duration: f64,
    cache_duration: f64,
    paused: bool,
    buffering: bool,
    volume: f64,
    muted: bool,
    rate: f64,
    width: i64,
    height: i64,
    loaded_emitted: bool,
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
    rx: mpsc::Receiver<WorkerMsg>,
    ctx: ComponentContext,
) {
    let paths = probe_dlls();
    if let Err(err) = run_worker_inner(&shared, &rx, &ctx, paths) {
        log::error!("odvp-native: video worker error: {err}");
        shared.publish_failure();
        ctx.emit("error", json!({ "message": err }));
    }
}

fn run_worker_inner(
    shared: &Arc<SharedState>,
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

    let mpv_lib = MpvLib::load(&mpv_path)?;
    let mut mpv = MpvClient::create(mpv_lib)?;
    mpv.bind_wakeup(shared.wakeup.clone());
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

    'main: loop {
        if shared.stop.load(Ordering::Acquire) {
            break;
        }

        while let Ok(msg) = rx.try_recv() {
            match msg {
                WorkerMsg::Shutdown => {
                    let _ = mpv.command_async(0, &["stop"]);
                    break 'main;
                }
                other => apply_worker_msg(&mpv, other, &mut state, ctx),
            }
        }

        let (want_w, want_h) = unpack_size(shared.desired_size.load(Ordering::Acquire));
        if (want_w, want_h) != pipeline.size() {
            match pipeline.resize(want_w, want_h) {
                Ok(()) => shared.needs_render.store(true, Ordering::Release),
                Err(RenderError::DeviceLost(reason)) => {
                    log::warn!("odvp-native: {reason}; rebuilding D3D11/ANGLE pipeline");
                    if let Err(err) = recover_device_lost(
                        shared,
                        ctx,
                        &mpv,
                        &mut render_ctx,
                        &mut pipeline,
                        &egl_path,
                        &gles_path,
                        want_w,
                        want_h,
                        cb_ptr,
                        &mut swap_gen,
                    ) {
                        ctx.emit("error", json!({ "message": err }));
                        break 'main;
                    }
                }
                Err(RenderError::Other(err)) => {
                    log::warn!("odvp-native: resize error: {err}");
                }
            }
        }

        if shared.needs_render.swap(false, Ordering::AcqRel) {
            let flags = unsafe { (mpv.lib().mpv_render_context_update)(render_ctx) };
            if (flags & MPV_RENDER_UPDATE_FRAME) != 0 {
                match pipeline.render_frame(&mpv, render_ctx) {
                    Ok(()) => {}
                    Err(RenderError::DeviceLost(reason)) => {
                        log::warn!("odvp-native: {reason}; rebuilding D3D11/ANGLE pipeline");
                        let (w, h) = unpack_size(shared.desired_size.load(Ordering::Acquire));
                        if let Err(err) = recover_device_lost(
                            shared,
                            ctx,
                            &mpv,
                            &mut render_ctx,
                            &mut pipeline,
                            &egl_path,
                            &gles_path,
                            w,
                            h,
                            cb_ptr,
                            &mut swap_gen,
                        ) {
                            ctx.emit("error", json!({ "message": err }));
                            break 'main;
                        }
                    }
                    Err(RenderError::Other(err)) => {
                        log::warn!("odvp-native: render frame error: {err}");
                    }
                }
            }
        }

        let mut timeout = if shared.needs_render.load(Ordering::Acquire) {
            0.0
        } else {
            0.05
        };
        loop {
            let Some(ev) = mpv.wait_event(timeout) else {
                break;
            };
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
    // detach wakeup -> clear callback & mpv_render_context_free -> mpv_terminate_destroy -> drop EGL/D3D11/SwapChain.
    shared.wakeup.detach();
    if !render_ctx.is_null() {
        let _ = pipeline.make_current();
        unsafe {
            (mpv.lib().mpv_render_context_set_update_callback)(render_ctx, None, ptr::null_mut());
            (mpv.lib().mpv_render_context_free)(render_ctx);
            let _ = Arc::from_raw(cb_ptr as *const SharedState);
        }
    }
    drop(mpv);
    if let Ok(mut slot) = shared.swap_slot.lock() {
        *slot = SwapInit::Pending;
    }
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
        ("keep-open", "yes"),
        ("idle", "yes"),
        ("sub-ass-override", "no"),
        ("tone-mapping", "auto"),
        ("cache", "yes"),
        ("cache-pause", "yes"),
        ("cache-pause-initial", "yes"),
        // Buffer at least 4s after an underrun instead of mpv's 1s default so
        // high-bitrate OneDrive streams stop oscillating play/buffer every second.
        ("cache-pause-wait", "4"),
        ("demuxer-readahead-secs", "60"),
        ("demuxer-max-bytes", "128MiB"),
        ("demuxer-max-back-bytes", "32MiB"),
        ("stream-lavf-o", "reconnect=1,reconnect_streamed=1,reconnect_delay_max=5,multiple_requests=1"),
        ("network-timeout", "20"),
        // Standalone Windows libmpv builds may not bundle a CA cert file; disable
        // strict TLS cert lookup so OneDrive HTTPS pre-signed URLs connect reliably.
        ("tls-verify", "no"),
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
    // Disable Lua script options silently when present; minimal no-Lua libmpv builds omit them.
    for (k, v) in [("ytdl", "no"), ("osc", "no")] {
        let _ = mpv.set_option_string(k, v);
    }
}

fn observe_mpv_properties(mpv: &MpvClient) -> Result<(), String> {
    let props = [
        (PROP_TIME_POS, "time-pos", MPV_FORMAT_DOUBLE),
        (PROP_DURATION, "duration", MPV_FORMAT_DOUBLE),
        (
            PROP_CACHE_DURATION,
            "demuxer-cache-duration",
            MPV_FORMAT_DOUBLE,
        ),
        (PROP_PAUSE, "pause", MPV_FORMAT_FLAG),
        (PROP_PAUSED_FOR_CACHE, "paused-for-cache", MPV_FORMAT_FLAG),
        (PROP_VOLUME, "volume", MPV_FORMAT_DOUBLE),
        (PROP_MUTE, "mute", MPV_FORMAT_FLAG),
        (PROP_SPEED, "speed", MPV_FORMAT_DOUBLE),
        (PROP_TRACK_LIST, "track-list", MPV_FORMAT_NONE),
        (PROP_VIDEO_W, "video-params/w", MPV_FORMAT_INT64),
        (PROP_VIDEO_H, "video-params/h", MPV_FORMAT_INT64),
    ];
    for (id, name, fmt) in props {
        mpv.observe_property(id, name, fmt)?;
    }
    Ok(())
}

fn apply_worker_msg(
    mpv: &MpvClient,
    msg: WorkerMsg,
    state: &mut PlaybackSnapshot,
    ctx: &ComponentContext,
) {
    let res = match msg {
        WorkerMsg::Open {
            url,
            start_seconds,
            paused,
        } => {
            state.loaded_emitted = false;
            let want_paused = paused.unwrap_or(false);
            state.paused = want_paused;
            let _ = mpv.set_property_flag("pause", want_paused);
            match start_seconds.filter(|s| s.is_finite() && *s > 0.0) {
                Some(sec) => {
                    let _ = mpv.set_property_string("start", &format!("+{sec:.3}"));
                }
                None => {
                    let _ = mpv.set_property_string("start", "none");
                }
            }
            mpv.command_async(0, &["loadfile", &url, "replace"])
        }
        WorkerMsg::Seek(seconds) => {
            let target = format!("{seconds:.3}");
            mpv.command_async(0, &["seek", &target, "absolute"])
        }
        WorkerMsg::SetPaused(paused) => mpv.set_property_flag("pause", paused),
        WorkerMsg::SetVolume(vol) => mpv.set_property_f64("volume", vol.clamp(0.0, 150.0)),
        WorkerMsg::SetMuted(muted) => mpv.set_property_flag("mute", muted),
        WorkerMsg::SetRate(rate) => mpv.set_property_f64("speed", rate.clamp(0.1, 16.0)),
        WorkerMsg::SetAudioTrack(id) => mpv.set_property_string("aid", &id),
        WorkerMsg::SetSubtitleTrack(id) => mpv.set_property_string("sid", &id),
        WorkerMsg::LoadExternalSubtitle { url, title } => match title {
            Some(ref t) if !t.is_empty() => mpv.command_async(0, &["sub-add", &url, "select", t]),
            _ => mpv.command_async(0, &["sub-add", &url, "select"]),
        },
        WorkerMsg::SetSubtitleStyle(style) => {
            for (prop, val) in subtitle_style_to_mpv_props(&style) {
                if let Err(err) = mpv.set_property_string(prop, &val) {
                    log::warn!("odvp-native: subtitle style `{prop}={val}` failed: {err}");
                }
            }
            Ok(())
        }
        WorkerMsg::Stop => {
            state.loaded_emitted = false;
            mpv.command_async(0, &["stop"])
        }
        WorkerMsg::Shutdown => Ok(()),
    };
    if let Err(err) = res {
        log::warn!("odvp-native: command failed: {err}");
        ctx.emit("error", json!({ "message": err }));
    }
}

fn handle_mpv_event(
    mpv: &MpvClient,
    ev: MpvEvent,
    state: &mut PlaybackSnapshot,
    progress_dirty: &mut bool,
    ctx: &ComponentContext,
) {
    match ev.event_id {
        MPV_EVENT_FILE_LOADED => {
            if let Some(d) = mpv.get_property_f64("duration") {
                state.duration = d;
            }
            if let Some(w) = mpv.get_property_i64("video-params/w") {
                state.width = w;
            }
            if let Some(h) = mpv.get_property_i64("video-params/h") {
                state.height = h;
            }
            if let Some(p) = mpv.get_property_string("pause") {
                state.paused = p == "yes";
            }
            state.buffering = false;
            state.loaded_emitted = true;
            ctx.emit(
                "buffer",
                json!({ "buffering": false, "cacheDuration": state.cache_duration }),
            );
            emit_load(ctx, state);
            emit_tracks(mpv, ctx);
            emit_state(ctx, state);
        }
        MPV_EVENT_VIDEO_RECONFIG => {
            if let Some(w) = mpv.get_property_i64("video-params/w") {
                state.width = w;
            }
            if let Some(h) = mpv.get_property_i64("video-params/h") {
                state.height = h;
            }
            if state.loaded_emitted && state.width > 0 && state.height > 0 {
                emit_load(ctx, state);
            }
        }
        MPV_EVENT_END_FILE => {
            if !ev.data.is_null() {
                let end = unsafe { *(ev.data as *const MpvEventEndFile) };
                let reason = match end.reason {
                    MPV_END_FILE_REASON_EOF => "eof",
                    MPV_END_FILE_REASON_STOP => "stop",
                    MPV_END_FILE_REASON_QUIT => "quit",
                    MPV_END_FILE_REASON_ERROR => "error",
                    MPV_END_FILE_REASON_REDIRECT => "redirect",
                    _ => "unknown",
                };
                if end.reason == MPV_END_FILE_REASON_ERROR {
                    let msg = mpv.lib().error_string(end.error);
                    ctx.emit("error", json!({ "message": msg, "code": end.error }));
                }
                if end.reason == MPV_END_FILE_REASON_EOF {
                    ctx.emit("end", json!({ "reason": reason }));
                }
            }
        }
        MPV_EVENT_PROPERTY_CHANGE => {
            if ev.data.is_null() {
                return;
            }
            let prop = unsafe { *(ev.data as *const MpvEventProperty) };
            handle_property_change(mpv, ev.reply_userdata, prop, state, progress_dirty, ctx);
        }
        _ => {}
    }
}

fn handle_property_change(
    mpv: &MpvClient,
    userdata: u64,
    prop: MpvEventProperty,
    state: &mut PlaybackSnapshot,
    progress_dirty: &mut bool,
    ctx: &ComponentContext,
) {
    let read_f64 = || -> Option<f64> {
        if prop.format == MPV_FORMAT_DOUBLE && !prop.data.is_null() {
            let v = unsafe { *(prop.data as *const f64) };
            v.is_finite().then_some(v)
        } else {
            None
        }
    };
    let read_flag = || -> Option<bool> {
        if prop.format == MPV_FORMAT_FLAG && !prop.data.is_null() {
            Some(unsafe { *(prop.data as *const c_int) } != 0)
        } else {
            None
        }
    };
    let read_i64 = || -> Option<i64> {
        if prop.format == MPV_FORMAT_INT64 && !prop.data.is_null() {
            Some(unsafe { *(prop.data as *const i64) })
        } else {
            None
        }
    };

    match userdata {
        PROP_TIME_POS => {
            if let Some(pos) = read_f64() {
                state.position = pos;
                *progress_dirty = true;
            }
        }
        PROP_DURATION => {
            if let Some(dur) = read_f64() {
                state.duration = dur;
                *progress_dirty = true;
                if state.loaded_emitted {
                    emit_load(ctx, state);
                }
            }
        }
        PROP_CACHE_DURATION => {
            if let Some(cd) = read_f64() {
                state.cache_duration = cd;
                *progress_dirty = true;
            }
        }
        PROP_PAUSE => {
            if let Some(p) = read_flag() {
                state.paused = p;
                emit_state(ctx, state);
            }
        }
        PROP_PAUSED_FOR_CACHE => {
            if let Some(buf) = read_flag() {
                state.buffering = buf;
                ctx.emit(
                    "buffer",
                    json!({ "buffering": buf, "cacheDuration": state.cache_duration }),
                );
                emit_state(ctx, state);
            }
        }
        PROP_VOLUME => {
            if let Some(v) = read_f64() {
                state.volume = v;
                emit_state(ctx, state);
            }
        }
        PROP_MUTE => {
            if let Some(m) = read_flag() {
                state.muted = m;
                emit_state(ctx, state);
            }
        }
        PROP_SPEED => {
            if let Some(r) = read_f64() {
                state.rate = r;
                emit_state(ctx, state);
            }
        }
        PROP_TRACK_LIST => emit_tracks(mpv, ctx),
        PROP_VIDEO_W => {
            if let Some(w) = read_i64() {
                state.width = w;
                if state.loaded_emitted && state.height > 0 {
                    emit_load(ctx, state);
                }
            }
        }
        PROP_VIDEO_H => {
            if let Some(h) = read_i64() {
                state.height = h;
                if state.loaded_emitted && state.width > 0 {
                    emit_load(ctx, state);
                }
            }
        }
        _ => {
            if !prop.name.is_null() {
                let _ = unsafe { CStr::from_ptr(prop.name) };
            }
        }
    }
}

fn emit_load(ctx: &ComponentContext, state: &PlaybackSnapshot) {
    ctx.emit(
        "load",
        json!({ "duration": state.duration, "width": state.width, "height": state.height }),
    );
}

fn emit_progress(ctx: &ComponentContext, state: &PlaybackSnapshot) {
    let buffered = (state.position + state.cache_duration).min(if state.duration > 0.0 {
        state.duration
    } else {
        f64::MAX
    });
    ctx.emit(
        "progress",
        json!({
            "position": state.position,
            "duration": state.duration,
            "cacheDuration": state.cache_duration,
            "buffered": buffered,
        }),
    );
}

fn emit_state(ctx: &ComponentContext, state: &PlaybackSnapshot) {
    ctx.emit(
        "state",
        json!({
            "playing": !state.paused,
            "paused": state.paused,
            "buffering": state.buffering,
            "volume": state.volume,
            "muted": state.muted,
            "rate": state.rate,
            "duration": state.duration,
            "position": state.position,
            "width": state.width,
            "height": state.height,
        }),
    );
}

fn emit_tracks(mpv: &MpvClient, ctx: &ComponentContext) {
    let Some(raw_json) = mpv.get_property_string("track-list") else {
        return;
    };
    let Ok(JsonValue::Array(items)) = serde_json::from_str::<JsonValue>(&raw_json) else {
        return;
    };
    let (mut audio, mut subtitles, mut video) = (Vec::new(), Vec::new(), Vec::new());

    for item in &items {
        let id = item
            .get("id")
            .and_then(|v| {
                v.as_i64()
                    .map(|n| n.to_string())
                    .or_else(|| v.as_str().map(str::to_owned))
            })
            .unwrap_or_default();
        if id.is_empty() {
            continue;
        }
        let external = item
            .get("external")
            .and_then(JsonValue::as_bool)
            .unwrap_or(false);
        let lang = item.get("lang").and_then(JsonValue::as_str);
        let track = json!({
            "id": id,
            "type": item.get("type").and_then(JsonValue::as_str).unwrap_or(""),
            "title": item.get("title").and_then(JsonValue::as_str),
            "language": lang,
            "lang": lang,
            "codec": item.get("codec").and_then(JsonValue::as_str),
            "selected": item.get("selected").and_then(JsonValue::as_bool).unwrap_or(false),
            "external": external,
        });
        match item.get("type").and_then(JsonValue::as_str) {
            Some("audio") => audio.push(track),
            // External subtitles are surfaced via OneDrive siblings; keep Embedded clean.
            Some("sub") if !external => subtitles.push(track),
            Some("video") => video.push(track),
            _ => {}
        }
    }
    ctx.emit(
        "tracks",
        json!({ "audio": audio, "subtitles": subtitles, "video": video }),
    );
}
