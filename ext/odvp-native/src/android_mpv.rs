/*!
 * [INPUT]: depends on nsh_platform_android (NativeComponent, ComponentContext, Components), jni, serde_json, crate::dll_loader, crate::mpv_events, crate::mpv_ffi, crate::stream_proxy, crate::subtitle_assets, and crate::subtitle_style
 * [OUTPUT]: exports register_android_components() bridging "com.odvp.mpv_video" to Android SurfaceView + libmpv.so (MediaCodec hwdec + GPU rendering)
 * [POS]: Android native video component and background render/event worker inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

#![cfg(target_os = "android")]

use std::ffi::c_void;
use std::path::Path;
use std::rc::Rc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, mpsc};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use jni::JNIEnv;
use jni::objects::{GlobalRef, JValue};
use libloading::Library;
use nsh_android::{ComponentContext, Components, NativeComponent};
use serde_json::{Value as JsonValue, json};

use crate::dll_loader::ANDROID_MPV_SO;
use crate::mpv_component::MPV_VIDEO_COMPONENT_NAME;
use crate::mpv_events::{
    CMD_LOADFILE, CMD_SEEK, CMD_STOP, CMD_SUB_ADD, CMD_SUB_RELOAD, PlaybackSnapshot, emit_progress,
    handle_mpv_event, observe_mpv_properties,
};
use crate::mpv_ffi::{
    MPV_EVENT_NONE, MPV_EVENT_SHUTDOWN, MpvClient, MpvLib, MpvWakeup,
};
use crate::stream_proxy::{StreamProxyHandle, proxy_stream_url};
use crate::subtitle_assets::{SubtitleFontAsset, stage_external_subtitle, stage_subtitle_fonts};
use crate::subtitle_style::subtitle_style_to_mpv_props;

const PROGRESS_THROTTLE: Duration = Duration::from_millis(250);
const SURFACE_POLL_INTERVAL: Duration = Duration::from_millis(50);

pub(crate) fn register_android_components(components: &Components) {
    components.register(
        MPV_VIDEO_COMPONENT_NAME,
        Rc::new(|ctx| Box::new(AndroidMpvComponent::new(ctx))),
    );
}

// ============================================================================
// Worker Messages & Shared Control
// ============================================================================

enum AndroidWorkerMsg {
    Open {
        url: String,
        start_seconds: Option<f64>,
        paused: bool,
    },
    Seek {
        seconds: f64,
    },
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
    SetSubtitleFonts {
        scope: String,
        fonts: Vec<SubtitleFontAsset>,
    },
    ApplySubtitleFontsDir {
        seq: u64,
        dir: String,
    },
    SetSubtitleStyleJson(String),
    Stop,
    Shutdown,
}

struct AndroidShared {
    stop: AtomicBool,
    wakeup: MpvWakeup,
    surface_view: Mutex<Option<GlobalRef>>,
}

impl AndroidShared {
    fn new(surface_view: Option<GlobalRef>) -> Self {
        Self {
            stop: AtomicBool::new(false),
            wakeup: MpvWakeup::empty(),
            surface_view: Mutex::new(surface_view),
        }
    }
}

// ============================================================================
// NativeComponent Implementation (UI Thread)
// ============================================================================

struct AndroidMpvComponent {
    ctx: ComponentContext,
    view: GlobalRef,
    shared: Arc<AndroidShared>,
    tx: mpsc::Sender<AndroidWorkerMsg>,
    worker: Option<JoinHandle<()>>,
    last_src: Option<String>,
}

impl AndroidMpvComponent {
    fn new(ctx: ComponentContext) -> Self {
        let view = create_surface_view(&ctx).expect("odvp-native: failed to create Android SurfaceView");
        let shared = Arc::new(AndroidShared::new(Some(view.clone())));
        let (tx, rx) = mpsc::channel();

        let worker_shared = Arc::clone(&shared);
        let worker_tx = tx.clone();
        let worker_ctx = ctx.clone();
        let worker = match thread::Builder::new()
            .name("odvp-mpv-android".to_owned())
            .spawn(move || run_android_worker(worker_shared, worker_tx, rx, worker_ctx))
        {
            Ok(handle) => Some(handle),
            Err(err) => {
                log::error!("odvp-native: failed to spawn Android mpv worker: {err}");
                ctx.emit("error", json!({ "message": format!("Failed to start video thread: {err}") }));
                None
            }
        };

        Self {
            ctx,
            view,
            shared,
            tx,
            worker,
            last_src: None,
        }
    }

    fn send(&self, msg: AndroidWorkerMsg) {
        let _ = self.tx.send(msg);
        self.shared.wakeup.wakeup();
    }
}

impl NativeComponent for AndroidMpvComponent {
    fn view(&self) -> &GlobalRef {
        &self.view
    }

    fn set_prop(&mut self, _env: &mut JNIEnv<'_>, name: &str, value: Option<&JsonValue>) {
        match name {
            "src" => {
                let next = value
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .map(ToOwned::to_owned);
                if next == self.last_src {
                    return;
                }
                self.last_src = next.clone();
                if let Some(url) = next {
                    self.send(AndroidWorkerMsg::Open {
                        url,
                        start_seconds: None,
                        paused: false,
                    });
                } else {
                    self.send(AndroidWorkerMsg::Stop);
                }
            }
            "paused" => {
                if let Some(paused) = value.and_then(|v| v.as_bool()) {
                    self.send(AndroidWorkerMsg::SetPaused(paused));
                }
            }
            "volume" => {
                if let Some(vol) = value.and_then(|v| v.as_f64()) {
                    self.send(AndroidWorkerMsg::SetVolume(vol));
                }
            }
            "muted" => {
                if let Some(muted) = value.and_then(|v| v.as_bool()) {
                    self.send(AndroidWorkerMsg::SetMuted(muted));
                }
            }
            "rate" => {
                if let Some(rate) = value.and_then(|v| v.as_f64()) {
                    self.send(AndroidWorkerMsg::SetRate(rate));
                }
            }
            "subtitleStyleJson" => {
                if let Some(json_str) = value.and_then(|v| v.as_str()) {
                    self.send(AndroidWorkerMsg::SetSubtitleStyleJson(json_str.to_owned()));
                }
            }
            _ => {}
        }
    }

    fn command(&mut self, env: &mut JNIEnv<'_>, name: &str, args: &JsonValue) {
        match name {
            "setOrientation" => {
                if let Some(mode) = args.get("mode").and_then(|v| v.as_str()) {
                    apply_orientation(env, self.ctx.android_context().as_obj(), mode);
                }
            }
            "setBrightness" => {
                if let Some(level) = args.get("level").and_then(|v| v.as_f64()) {
                    apply_brightness(env, self.ctx.android_context().as_obj(), level as f32);
                }
            }
            "setKeepScreenOn" => {
                if let Some(enabled) = args.get("enabled").and_then(|v| v.as_bool()) {
                    apply_keep_screen_on(env, self.ctx.android_context().as_obj(), enabled);
                }
            }
            "setImmersive" => {
                if let Some(enabled) = args.get("enabled").and_then(|v| v.as_bool()) {
                    apply_immersive(env, self.ctx.android_context().as_obj(), enabled);
                }
            }
            "open" => {
                let Some(url) = args
                    .get("url")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                else {
                    return;
                };
                let start_seconds = args
                    .get("startSeconds")
                    .and_then(|v| v.as_f64())
                    .filter(|s| s.is_finite() && *s > 0.0);
                let paused = args
                    .get("paused")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                self.last_src = Some(url.to_owned());
                self.send(AndroidWorkerMsg::Open {
                    url: url.to_owned(),
                    start_seconds,
                    paused,
                });
            }
            "seek" => {
                if let Some(seconds) = args.get("seconds").and_then(|v| v.as_f64()) {
                    self.send(AndroidWorkerMsg::Seek {
                        seconds: seconds.max(0.0),
                    });
                }
            }
            "setPaused" => {
                if let Some(paused) = args.get("paused").and_then(|v| v.as_bool()) {
                    self.send(AndroidWorkerMsg::SetPaused(paused));
                }
            }
            "setVolume" => {
                if let Some(volume) = args.get("volume").and_then(|v| v.as_f64()) {
                    self.send(AndroidWorkerMsg::SetVolume(volume.clamp(0.0, 100.0)));
                }
            }
            "setMuted" => {
                if let Some(muted) = args.get("muted").and_then(|v| v.as_bool()) {
                    self.send(AndroidWorkerMsg::SetMuted(muted));
                }
            }
            "setRate" => {
                if let Some(rate) = args.get("rate").and_then(|v| v.as_f64()) {
                    self.send(AndroidWorkerMsg::SetRate(rate.clamp(0.25, 4.0)));
                }
            }
            "setAudioTrack" => {
                if let Some(id) = args.get("id").and_then(|v| v.as_str()) {
                    self.send(AndroidWorkerMsg::SetAudioTrack(id.to_owned()));
                }
            }
            "setSubtitleTrack" => {
                if let Some(id) = args.get("id").and_then(|v| v.as_str()) {
                    self.send(AndroidWorkerMsg::SetSubtitleTrack(id.to_owned()));
                }
            }
            "loadExternalSubtitle" => {
                if let Some(url) = args
                    .get("url")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                {
                    let title = args
                        .get("title")
                        .and_then(|v| v.as_str())
                        .map(ToOwned::to_owned);
                    self.send(AndroidWorkerMsg::LoadExternalSubtitle {
                        url: url.to_owned(),
                        title,
                    });
                }
            }
            "setSubtitleFonts" => {
                let scope = args
                    .get("scope")
                    .and_then(|v| v.as_str())
                    .unwrap_or("default")
                    .to_owned();
                let fonts = args
                    .get("fonts")
                    .and_then(|v| v.as_array())
                    .map(|arr| {
                        arr.iter()
                            .filter_map(|entry| {
                                let name = entry.get("name")?.as_str()?.trim().to_owned();
                                let url = entry.get("url")?.as_str()?.trim().to_owned();
                                (!name.is_empty() && !url.is_empty())
                                    .then_some(SubtitleFontAsset { name, url })
                            })
                            .collect::<Vec<_>>()
                    })
                    .unwrap_or_default();
                if !fonts.is_empty() {
                    self.send(AndroidWorkerMsg::SetSubtitleFonts { scope, fonts });
                }
            }
            "setSubtitleStyle" => {
                if let Ok(serialized) = serde_json::to_string(args) {
                    self.send(AndroidWorkerMsg::SetSubtitleStyleJson(serialized));
                }
            }
            "stop" => {
                self.last_src = None;
                self.send(AndroidWorkerMsg::Stop);
            }
            _ => {}
        }
    }

    fn destroy(&mut self, env: &mut JNIEnv<'_>) {
        // Restore Activity window state before tearing down the player surface.
        let ctx_obj = self.ctx.android_context().as_obj();
        apply_keep_screen_on(env, ctx_obj, false);
        apply_immersive(env, ctx_obj, false);
        apply_brightness(env, ctx_obj, -1.0);
        apply_orientation(env, ctx_obj, "auto");

        self.shared.stop.store(true, Ordering::SeqCst);
        if let Ok(mut guard) = self.shared.surface_view.lock() {
            *guard = None;
        }
        let _ = self.tx.send(AndroidWorkerMsg::Shutdown);
        self.shared.wakeup.wakeup();
        // Detach without blocking the Android UI thread on FFmpeg network teardown.
        let _ = self.worker.take();
    }
}

// ============================================================================
// JNI SurfaceView & FFmpeg MediaCodec JavaVM Binding
// ============================================================================

fn create_surface_view(ctx: &ComponentContext) -> jni::errors::Result<GlobalRef> {
    ctx.with_env(|env| {
        let view = env.new_object(
            "android/view/SurfaceView",
            "(Landroid/content/Context;)V",
            &[JValue::Object(ctx.android_context().as_obj())],
        )?;
        // Keep SurfaceView beneath NSH's overlay controls so touch HUD never clips behind video.
        let _ = env.call_method(&view, "setZOrderOnTop", "(Z)V", &[JValue::Bool(0)]);
        env.new_global_ref(view)
    })
}

/// Registers the process JavaVM with FFmpeg (`av_jni_set_java_vm`) when exposed
/// by `libmpv.so` or `libavcodec.so`, enabling hardware MediaCodec decoding.
fn register_ffmpeg_java_vm() {
    type AvJniSetJavaVm = unsafe extern "C" fn(*mut c_void, *mut c_void) -> i32;
    let vm_ptr = ndk_context::android_context().vm();
    if vm_ptr.is_null() {
        return;
    }
    for lib_name in [ANDROID_MPV_SO, "libavcodec.so"] {
        if let Ok(lib) = unsafe { Library::new(lib_name) } {
            if let Ok(func) = unsafe { lib.get::<AvJniSetJavaVm>(b"av_jni_set_java_vm\0") } {
                let rc = unsafe { func(vm_ptr, std::ptr::null_mut()) };
                log::info!("odvp-native: av_jni_set_java_vm via {lib_name} returned {rc}");
                return;
            }
        }
    }
}

/// Inspects the `SurfaceView`'s holder and returns a valid `GlobalRef` to its
/// `android.view.Surface` if currently attached and valid.
fn acquire_valid_surface(ctx: &ComponentContext, view: &GlobalRef) -> Option<GlobalRef> {
    ctx.with_env(|env| {
        let holder = env
            .call_method(view.as_obj(), "getHolder", "()Landroid/view/SurfaceHolder;", &[])?
            .l()?;
        if holder.is_null() {
            return Ok(None);
        }
        let surface = env
            .call_method(&holder, "getSurface", "()Landroid/view/Surface;", &[])?
            .l()?;
        if surface.is_null() {
            return Ok(None);
        }
        let valid = env
            .call_method(&surface, "isValid", "()Z", &[])?
            .z()?;
        if !valid {
            return Ok(None);
        }
        let global = env.new_global_ref(surface)?;
        Ok(Some(global))
    })
    .ok()
    .flatten()
}

fn is_surface_same(ctx: &ComponentContext, a: &GlobalRef, b: &GlobalRef) -> bool {
    ctx.with_env(|env| env.is_same_object(a.as_obj(), b.as_obj()))
        .unwrap_or(false)
}

// ============================================================================
// Android Activity Window Controls (Orientation, Brightness, KeepScreenOn, Immersive)
// ============================================================================

/// Unwraps `android.app.Activity` from an `android.content.Context` (walking up
/// `ContextWrapper.getBaseContext()` if needed).
fn resolve_activity<'local>(
    env: &mut JNIEnv<'local>,
    context: &jni::objects::JObject<'_>,
) -> Option<jni::objects::JObject<'local>> {
    let activity_cls = env.find_class("android/app/Activity").ok()?;
    let wrapper_cls = env.find_class("android/content/ContextWrapper").ok()?;
    let mut current = env.new_local_ref(context).ok()?;
    for _ in 0..8 {
        if current.is_null() {
            return None;
        }
        if env.is_instance_of(&current, &activity_cls).unwrap_or(false) {
            return Some(current);
        }
        if !env.is_instance_of(&current, &wrapper_cls).unwrap_or(false) {
            return None;
        }
        let next = env
            .call_method(&current, "getBaseContext", "()Landroid/content/Context;", &[])
            .ok()
            .and_then(|v| v.l().ok())?;
        current = next;
    }
    None
}

fn apply_orientation(env: &mut JNIEnv<'_>, context: &jni::objects::JObject<'_>, mode: &str) {
    // ActivityInfo constants:
    // SCREEN_ORIENTATION_UNSPECIFIED = -1, PORTRAIT = 1, SENSOR_LANDSCAPE = 6
    let code: i32 = match mode {
        "landscape" => 6,
        "portrait" => 1,
        _ => -1,
    };
    let Some(activity) = resolve_activity(env, context) else {
        return;
    };
    if let Err(err) = env.call_method(&activity, "setRequestedOrientation", "(I)V", &[JValue::Int(code)]) {
        let _ = env.exception_clear();
        log::warn!("odvp-native(android): setRequestedOrientation({mode}) failed: {err}");
    }
}

fn apply_brightness(env: &mut JNIEnv<'_>, context: &jni::objects::JObject<'_>, level: f32) {
    let clamped = if level < 0.0 {
        -1.0_f32 // WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
    } else {
        level.clamp(0.05, 1.0)
    };
    let Some(activity) = resolve_activity(env, context) else {
        return;
    };
    let res: jni::errors::Result<()> = (|| {
        let window = env
            .call_method(&activity, "getWindow", "()Landroid/view/Window;", &[])?
            .l()?;
        if window.is_null() {
            return Ok(());
        }
        let attrs = env
            .call_method(
                &window,
                "getAttributes",
                "()Landroid/view/WindowManager$LayoutParams;",
                &[],
            )?
            .l()?;
        if attrs.is_null() {
            return Ok(());
        }
        env.set_field(&attrs, "screenBrightness", "F", JValue::Float(clamped))?;
        env.call_method(
            &window,
            "setAttributes",
            "(Landroid/view/WindowManager$LayoutParams;)V",
            &[JValue::Object(&attrs)],
        )?;
        Ok(())
    })();
    if let Err(err) = res {
        let _ = env.exception_clear();
        log::warn!("odvp-native(android): setBrightness({clamped}) failed: {err}");
    }
}

fn apply_keep_screen_on(env: &mut JNIEnv<'_>, context: &jni::objects::JObject<'_>, enabled: bool) {
    const FLAG_KEEP_SCREEN_ON: i32 = 128;
    let Some(activity) = resolve_activity(env, context) else {
        return;
    };
    let res: jni::errors::Result<()> = (|| {
        let window = env
            .call_method(&activity, "getWindow", "()Landroid/view/Window;", &[])?
            .l()?;
        if window.is_null() {
            return Ok(());
        }
        let method = if enabled { "addFlags" } else { "clearFlags" };
        env.call_method(&window, method, "(I)V", &[JValue::Int(FLAG_KEEP_SCREEN_ON)])?;
        Ok(())
    })();
    if let Err(err) = res {
        let _ = env.exception_clear();
        log::warn!("odvp-native(android): setKeepScreenOn({enabled}) failed: {err}");
    }
}

fn apply_immersive(env: &mut JNIEnv<'_>, context: &jni::objects::JObject<'_>, enabled: bool) {
    // SYSTEM_UI_FLAG_IMMERSIVE_STICKY | FULLSCREEN | HIDE_NAVIGATION |
    // LAYOUT_STABLE | LAYOUT_FULLSCREEN | LAYOUT_HIDE_NAVIGATION
    const IMMERSIVE_FLAGS: i32 = 0x1000 | 0x0004 | 0x0002 | 0x0100 | 0x0400 | 0x0200;
    let Some(activity) = resolve_activity(env, context) else {
        return;
    };
    let res: jni::errors::Result<()> = (|| {
        let window = env
            .call_method(&activity, "getWindow", "()Landroid/view/Window;", &[])?
            .l()?;
        if window.is_null() {
            return Ok(());
        }
        let decor = env
            .call_method(&window, "getDecorView", "()Landroid/view/View;", &[])?
            .l()?;
        if decor.is_null() {
            return Ok(());
        }
        let flags = if enabled { IMMERSIVE_FLAGS } else { 0 };
        env.call_method(&decor, "setSystemUiVisibility", "(I)V", &[JValue::Int(flags)])?;
        Ok(())
    })();
    if let Err(err) = res {
        let _ = env.exception_clear();
        log::warn!("odvp-native(android): setImmersive({enabled}) failed: {err}");
    }
}

// ============================================================================
// Android libmpv Background Worker
// ============================================================================

fn run_android_worker(
    shared: Arc<AndroidShared>,
    tx: mpsc::Sender<AndroidWorkerMsg>,
    rx: mpsc::Receiver<AndroidWorkerMsg>,
    ctx: ComponentContext,
) {
    register_ffmpeg_java_vm();

    let lib = match MpvLib::load_cached(Path::new(ANDROID_MPV_SO)) {
        Ok(lib) => lib,
        Err(err) => {
            log::error!("odvp-native: Android libmpv.so load failed: {err}");
            ctx.emit(
                "error",
                json!({
                    "message": format!("Android libmpv.so unavailable: {err}")
                }),
            );
            return;
        }
    };

    let mut mpv = match MpvClient::create(lib) {
        Ok(client) => client,
        Err(err) => {
            log::error!("odvp-native: mpv_create failed on Android: {err}");
            ctx.emit("error", json!({ "message": err }));
            return;
        }
    };
    mpv.bind_wakeup(shared.wakeup.clone());

    // Mirror desktop mpv_worker.rs fast-start, Range proxy, subtitle preroll, and MediaCodec tuning.
    let opts: &[(&str, &str)] = &[
        ("vo", "null"),
        ("gpu-context", "android"),
        ("hwdec", "mediacodec-copy"),
        ("ao", "audiotrack,opensles"),
        ("keep-open", "yes"),
        ("idle", "yes"),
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
        // Start playback once 0.5s is demuxed; the 10-worker local Range proxy feeds RAM ahead.
        ("cache-pause-wait", "0.5"),
        ("demuxer-readahead-secs", "120"),
        ("demuxer-max-bytes", "192MiB"),
        ("demuxer-max-back-bytes", "48MiB"),
        // Fast MKV/MP4 header probing and responsive accurate seeking (parity with desktop).
        ("demuxer-lavf-probesize", "2097152"),
        ("demuxer-lavf-analyzeduration", "1.5"),
        ("hr-seek", "yes"),
        ("hr-seek-framedrop", "yes"),
        ("vd-lavc-fast", "yes"),
        ("stream-lavf-o", "reconnect=1,reconnect_streamed=1,reconnect_delay_max=5"),
        ("network-timeout", "20"),
        ("force-seekable", "yes"),
        ("user-agent", "OneDriveVideoPlayer/2.0"),
        ("tls-verify", "no"),
        ("osd-level", "0"),
        ("config", "no"),
        ("sub-auto", "no"),
    ];
    for &(k, v) in opts {
        if let Err(err) = mpv.set_option_string(k, v) {
            log::warn!("odvp-native(android): option {k}={v} ignored: {err}");
        }
    }
    for (k, v) in [
        ("ytdl", "no"),
        ("osc", "no"),
        ("input-default-bindings", "no"),
        ("input-vo-keyboard", "no"),
        ("sub-ass-use-video-data", "all"),
    ] {
        let _ = mpv.set_option_string(k, v);
    }

    if let Err(err) = mpv.initialize() {
        log::error!("odvp-native: mpv_initialize failed on Android: {err}");
        ctx.emit("error", json!({ "message": err }));
        return;
    }

    mpv.request_log_messages("warn");
    let _ = observe_mpv_properties(&mpv);

    let mut state = PlaybackSnapshot {
        volume: 100.0,
        rate: 1.0,
        ..Default::default()
    };
    let mut progress_dirty = false;
    let mut last_progress_emit = Instant::now();
    let mut last_surface_poll = Instant::now() - SURFACE_POLL_INTERVAL;
    let mut attached_surface: Option<GlobalRef> = None;
    let mut active_proxy: Option<StreamProxyHandle> = None;
    let mut sub_load_seq: u64 = 0;
    let mut font_load_seq: u64 = 0;

    while !shared.stop.load(Ordering::Relaxed) {
        // 1. Keep libmpv `wid` synchronized with Android SurfaceView lifecycle.
        if last_surface_poll.elapsed() >= SURFACE_POLL_INTERVAL {
            last_surface_poll = Instant::now();
            let view_opt = shared
                .surface_view
                .lock()
                .ok()
                .and_then(|g| g.clone());
            let current_surface = view_opt.and_then(|v| acquire_valid_surface(&ctx, &v));
            match (&attached_surface, &current_surface) {
                (None, Some(new_surf)) => {
                    let wid = new_surf.as_obj().as_raw() as i64;
                    let _ = mpv.set_property_i64("wid", wid);
                    let _ = mpv.set_property_string("vo", "gpu");
                    attached_surface = current_surface;
                }
                (Some(old_surf), Some(new_surf)) if !is_surface_same(&ctx, old_surf, new_surf) => {
                    let _ = mpv.set_property_string("vo", "null");
                    let wid = new_surf.as_obj().as_raw() as i64;
                    let _ = mpv.set_property_i64("wid", wid);
                    let _ = mpv.set_property_string("vo", "gpu");
                    attached_surface = current_surface;
                }
                (Some(_), None) => {
                    let _ = mpv.set_property_string("vo", "null");
                    let _ = mpv.set_property_i64("wid", 0);
                    attached_surface = None;
                }
                _ => {}
            }
        }

        // 2. Drain queued commands from the Android UI thread.
        while let Ok(msg) = rx.try_recv() {
            match msg {
                AndroidWorkerMsg::Open {
                    url,
                    start_seconds,
                    paused,
                } => {
                    state.reset_media();
                    active_proxy = None;
                    let effective_url = match proxy_stream_url(&url) {
                        Ok(handle) => {
                            let local = handle.local_url().to_owned();
                            active_proxy = Some(handle);
                            local
                        }
                        Err(err) => {
                            log::warn!("odvp-native(android): stream proxy bypassed: {err}");
                            url
                        }
                    };
                    if let Some(start) = start_seconds {
                        let _ = mpv.set_property_string("start", &format!("+{start:.3}"));
                    } else {
                        let _ = mpv.set_property_string("start", "none");
                    }
                    let _ = mpv.set_property_flag("pause", paused);
                    if let Err(err) = mpv.command_async(CMD_LOADFILE, &["loadfile", &effective_url, "replace"]) {
                        ctx.emit("error", json!({ "message": err }));
                    }
                }
                AndroidWorkerMsg::Seek { seconds } => {
                    let _ = mpv.command_async(CMD_SEEK, &["seek", &format!("{seconds:.3}"), "absolute"]);
                }
                AndroidWorkerMsg::SetPaused(paused) => {
                    let _ = mpv.set_property_flag("pause", paused);
                }
                AndroidWorkerMsg::SetVolume(vol) => {
                    let _ = mpv.set_property_f64("volume", vol);
                }
                AndroidWorkerMsg::SetMuted(muted) => {
                    let _ = mpv.set_property_flag("mute", muted);
                }
                AndroidWorkerMsg::SetRate(rate) => {
                    let _ = mpv.set_property_f64("speed", rate);
                }
                AndroidWorkerMsg::SetAudioTrack(id) => {
                    let _ = mpv.set_property_string("aid", &id);
                }
                AndroidWorkerMsg::SetSubtitleTrack(id) => {
                    sub_load_seq += 1;
                    let prev_sid = mpv.get_property_string("sid").unwrap_or_default();
                    if id != "no" {
                        let _ = mpv.set_property_string("sub-visibility", "yes");
                    }
                    let res = mpv.set_property_string("sid", &id);
                    if res.is_ok()
                        && state.loaded_emitted
                        && id != "no"
                        && prev_sid != id
                        && !(id == "auto" && !prev_sid.is_empty() && prev_sid != "no")
                    {
                        let _ = mpv.command_async(CMD_SEEK, &["seek", "0", "relative+exact"]);
                    }
                }
                AndroidWorkerMsg::LoadExternalSubtitle { url, title } => {
                    sub_load_seq += 1;
                    let seq = sub_load_seq;
                    let tx_bg = tx.clone();
                    let shared_bg = Arc::clone(&shared);
                    let _ = thread::Builder::new()
                        .name("odvp-sub-stage".to_owned())
                        .spawn(move || {
                            let target = stage_external_subtitle(&url, title.as_deref())
                                .map(|p| p.to_string_lossy().into_owned())
                                .unwrap_or(url);
                            let _ = tx_bg.send(AndroidWorkerMsg::ApplyStagedSubtitle {
                                seq,
                                target,
                                title,
                            });
                            shared_bg.wakeup.wakeup();
                        });
                }
                AndroidWorkerMsg::ApplyStagedSubtitle { seq, target, title } => {
                    if seq == sub_load_seq {
                        match title {
                            Some(ref t) if !t.is_empty() => {
                                let _ = mpv.command_async(
                                    CMD_SUB_ADD,
                                    &["sub-add", &target, "select", t],
                                );
                            }
                            _ => {
                                let _ = mpv.command_async(
                                    CMD_SUB_ADD,
                                    &["sub-add", &target, "select"],
                                );
                            }
                        }
                    }
                }
                AndroidWorkerMsg::SetSubtitleFonts { scope, fonts } => {
                    font_load_seq += 1;
                    let seq = font_load_seq;
                    let tx_bg = tx.clone();
                    let shared_bg = Arc::clone(&shared);
                    let _ = thread::Builder::new()
                        .name("odvp-font-stage".to_owned())
                        .spawn(move || {
                            if let Ok(dir) = stage_subtitle_fonts(&scope, &fonts) {
                                let _ = tx_bg.send(AndroidWorkerMsg::ApplySubtitleFontsDir {
                                    seq,
                                    dir: dir.to_string_lossy().into_owned(),
                                });
                                shared_bg.wakeup.wakeup();
                            }
                        });
                }
                AndroidWorkerMsg::ApplySubtitleFontsDir { seq, dir } => {
                    if seq == font_load_seq {
                        let res = mpv.set_optional_property_string("sub-fonts-dir", &dir);
                        if res.is_ok()
                            && let Some(sid) = mpv.get_property_string("sid")
                            && !sid.is_empty()
                            && sid != "no"
                        {
                            let _ = mpv.command_async(CMD_SUB_RELOAD, &["sub-reload"]);
                        }
                    }
                }
                AndroidWorkerMsg::SetSubtitleStyleJson(raw) => {
                    if let Ok(val) = serde_json::from_str::<JsonValue>(&raw) {
                        for (k, v) in subtitle_style_to_mpv_props(&val) {
                            let _ = mpv.set_optional_property_string(&k, &v);
                        }
                    }
                }
                AndroidWorkerMsg::Stop => {
                    let _ = mpv.command_async(CMD_STOP, &["stop"]);
                    active_proxy = None;
                    state.reset_media();
                }
                AndroidWorkerMsg::Shutdown => {
                    shared.stop.store(true, Ordering::SeqCst);
                    break;
                }
            }
        }

        if shared.stop.load(Ordering::Relaxed) {
            break;
        }

        // 3. Pump libmpv events with a short timeout so surface polling stays responsive.
        if let Some(ev) = mpv.wait_event(0.04) {
            if ev.event_id == MPV_EVENT_SHUTDOWN {
                break;
            }
            if ev.event_id != MPV_EVENT_NONE {
                handle_mpv_event(&mpv, ev, &mut state, &mut progress_dirty, &ctx);
            }
        }

        if progress_dirty && last_progress_emit.elapsed() >= PROGRESS_THROTTLE {
            emit_progress(&ctx, &state);
            progress_dirty = false;
            last_progress_emit = Instant::now();
        }
    }

    // Detach Android Surface before dropping MpvClient so GL/Surface teardown never races.
    if attached_surface.is_some() {
        let _ = mpv.set_property_string("vo", "null");
        let _ = mpv.set_property_i64("wid", 0);
    }
    drop(active_proxy);
    drop(mpv);
    drop(attached_surface);
}
