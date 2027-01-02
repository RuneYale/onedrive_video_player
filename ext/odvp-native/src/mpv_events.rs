/*!
 * [INPUT]: depends on serde_json and crate::mpv_ffi (plus platform ComponentContext adapters on Windows/Android)
 * [OUTPUT]: exports MpvEventSink trait, CMD_LOADFILE/CMD_SEEK/CMD_SUB_ADD/CMD_STOP/CMD_SUB_RELOAD async tags, PlaybackSnapshot, observe_mpv_properties(), handle_mpv_event(), and emit_progress()
 * [POS]: cross-platform libmpv event translation and JSON event emission layer used by Windows and Android workers inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::ffi::{CStr, c_int};

use serde_json::{Value as JsonValue, json};

/// Platform-agnostic event sink bridging native worker threads back to TSX `on<Event>` handlers.
pub(crate) trait MpvEventSink: Send + Sync {
    fn emit_event(&self, name: &str, data: JsonValue);
}

#[cfg(target_os = "windows")]
impl MpvEventSink for nsh_platform_windows::ComponentContext {
    fn emit_event(&self, name: &str, data: JsonValue) {
        self.emit(name, data);
    }
}

#[cfg(target_os = "android")]
impl MpvEventSink for nsh_android::ComponentContext {
    fn emit_event(&self, name: &str, data: JsonValue) {
        self.emit(name, data);
    }
}

use crate::mpv_ffi::{
    MPV_END_FILE_REASON_EOF, MPV_END_FILE_REASON_ERROR, MPV_END_FILE_REASON_QUIT,
    MPV_END_FILE_REASON_REDIRECT, MPV_END_FILE_REASON_STOP, MPV_EVENT_COMMAND_REPLY,
    MPV_EVENT_END_FILE, MPV_EVENT_FILE_LOADED, MPV_EVENT_LOG_MESSAGE, MPV_EVENT_PROPERTY_CHANGE,
    MPV_EVENT_VIDEO_RECONFIG, MPV_FORMAT_DOUBLE, MPV_FORMAT_FLAG, MPV_FORMAT_INT64,
    MPV_FORMAT_NONE, MpvClient, MpvEvent, MpvEventEndFile, MpvEventLogMessage, MpvEventProperty,
};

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

pub(crate) const CMD_LOADFILE: u64 = 1;
pub(crate) const CMD_SEEK: u64 = 2;
pub(crate) const CMD_SUB_ADD: u64 = 3;
pub(crate) const CMD_STOP: u64 = 4;
pub(crate) const CMD_SUB_RELOAD: u64 = 5;

fn async_command_name(userdata: u64) -> &'static str {
    match userdata {
        CMD_LOADFILE => "loadfile",
        CMD_SEEK => "seek",
        CMD_SUB_ADD => "sub-add",
        CMD_STOP => "stop",
        CMD_SUB_RELOAD => "sub-reload",
        _ => "unknown",
    }
}

fn is_fatal_async_command(userdata: u64) -> bool {
    userdata == CMD_LOADFILE
}

#[derive(Default)]
pub(crate) struct PlaybackSnapshot {
    pub position: f64,
    pub duration: f64,
    pub cache_duration: f64,
    pub paused: bool,
    pub buffering: bool,
    pub volume: f64,
    pub muted: bool,
    pub rate: f64,
    pub width: i64,
    pub height: i64,
    pub loaded_emitted: bool,
    pub last_tracks_json: String,
}

impl PlaybackSnapshot {
    pub(crate) fn reset_media(&mut self) {
        self.position = 0.0;
        self.duration = 0.0;
        self.cache_duration = 0.0;
        self.buffering = false;
        self.width = 0;
        self.height = 0;
        self.loaded_emitted = false;
        self.last_tracks_json.clear();
    }
}

pub(crate) fn observe_mpv_properties(mpv: &MpvClient) -> Result<(), String> {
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

pub(crate) fn handle_mpv_event<S: MpvEventSink>(
    mpv: &MpvClient,
    ev: MpvEvent,
    state: &mut PlaybackSnapshot,
    progress_dirty: &mut bool,
    ctx: &S,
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
            ctx.emit_event(
                "buffer",
                json!({ "buffering": false, "cacheDuration": state.cache_duration }),
            );
            emit_load(ctx, state);
            emit_tracks(mpv, state, ctx);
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
                    ctx.emit_event("error", json!({ "message": msg, "code": end.error }));
                }
                if end.reason == MPV_END_FILE_REASON_EOF {
                    ctx.emit_event("end", json!({ "reason": reason }));
                }
            }
        }
        MPV_EVENT_COMMAND_REPLY => {
            if ev.error < 0 {
                let cmd = async_command_name(ev.reply_userdata);
                let msg = mpv.lib().error_string(ev.error);
                if is_fatal_async_command(ev.reply_userdata) {
                    log::warn!(
                        "odvp-native: async mpv command `{cmd}` failed ({}): {msg}",
                        ev.error
                    );
                    ctx.emit_event("error", json!({ "message": msg, "code": ev.error }));
                } else if ev.reply_userdata == CMD_SUB_ADD {
                    log::warn!(
                        "odvp-native: external subtitle command `{cmd}` failed ({}): {msg}",
                        ev.error
                    );
                } else {
                    log::debug!(
                        "odvp-native: non-fatal async mpv command `{cmd}` failed ({}): {msg}",
                        ev.error
                    );
                }
            }
        }
        MPV_EVENT_LOG_MESSAGE => {
            if !ev.data.is_null() {
                let msg = unsafe { *(ev.data as *const MpvEventLogMessage) };
                let prefix = if msg.prefix.is_null() {
                    "mpv"
                } else {
                    unsafe { CStr::from_ptr(msg.prefix) }
                        .to_str()
                        .unwrap_or("mpv")
                };
                let level = if msg.level.is_null() {
                    "warn"
                } else {
                    unsafe { CStr::from_ptr(msg.level) }
                        .to_str()
                        .unwrap_or("warn")
                };
                let text = if msg.text.is_null() {
                    ""
                } else {
                    unsafe { CStr::from_ptr(msg.text) }
                        .to_str()
                        .unwrap_or("")
                        .trim()
                };
                if !text.is_empty() {
                    match level {
                        "fatal" | "error" => log::error!("odvp-native [mpv/{prefix}]: {text}"),
                        _ => log::warn!("odvp-native [mpv/{prefix}]: {text}"),
                    }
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

fn handle_property_change<S: MpvEventSink>(
    mpv: &MpvClient,
    userdata: u64,
    prop: MpvEventProperty,
    state: &mut PlaybackSnapshot,
    progress_dirty: &mut bool,
    ctx: &S,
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
            if let Some(dur) = read_f64()
                && (state.duration == 0.0 || (dur - state.duration).abs() > 0.05)
            {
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
            if let Some(p) = read_flag()
                && state.paused != p
            {
                state.paused = p;
                emit_state(ctx, state);
            }
        }
        PROP_PAUSED_FOR_CACHE => {
            if let Some(buf) = read_flag()
                && state.buffering != buf
            {
                state.buffering = buf;
                ctx.emit_event(
                    "buffer",
                    json!({ "buffering": buf, "cacheDuration": state.cache_duration }),
                );
                emit_state(ctx, state);
            }
        }
        PROP_VOLUME => {
            if let Some(v) = read_f64()
                && (state.volume - v).abs() > 0.01
            {
                state.volume = v;
                emit_state(ctx, state);
            }
        }
        PROP_MUTE => {
            if let Some(m) = read_flag()
                && state.muted != m
            {
                state.muted = m;
                emit_state(ctx, state);
            }
        }
        PROP_SPEED => {
            if let Some(r) = read_f64()
                && (state.rate - r).abs() > 0.001
            {
                state.rate = r;
                emit_state(ctx, state);
            }
        }
        PROP_TRACK_LIST => emit_tracks(mpv, state, ctx),
        PROP_VIDEO_W => {
            if let Some(w) = read_i64()
                && state.width != w
            {
                state.width = w;
                if state.loaded_emitted && state.height > 0 {
                    emit_load(ctx, state);
                }
            }
        }
        PROP_VIDEO_H => {
            if let Some(h) = read_i64()
                && state.height != h
            {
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

fn emit_load<S: MpvEventSink>(ctx: &S, state: &PlaybackSnapshot) {
    ctx.emit_event(
        "load",
        json!({ "duration": state.duration, "width": state.width, "height": state.height }),
    );
}

pub(crate) fn emit_progress<S: MpvEventSink>(ctx: &S, state: &PlaybackSnapshot) {
    let buffered = (state.position + state.cache_duration).min(if state.duration > 0.0 {
        state.duration
    } else {
        f64::MAX
    });
    ctx.emit_event(
        "progress",
        json!({
            "position": state.position,
            "duration": state.duration,
            "cacheDuration": state.cache_duration,
            "buffered": buffered,
        }),
    );
}

fn emit_state<S: MpvEventSink>(ctx: &S, state: &PlaybackSnapshot) {
    ctx.emit_event(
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

fn emit_tracks<S: MpvEventSink>(mpv: &MpvClient, state: &mut PlaybackSnapshot, ctx: &S) {
    let Some(raw_json) = mpv.get_property_string("track-list") else {
        return;
    };
    if raw_json == state.last_tracks_json {
        return;
    }
    let Ok(JsonValue::Array(items)) = serde_json::from_str::<JsonValue>(&raw_json) else {
        return;
    };
    state.last_tracks_json = raw_json;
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
    ctx.emit_event(
        "tracks",
        json!({ "audio": audio, "subtitles": subtitles, "video": video }),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_async_command_tags_and_fatality() {
        assert_eq!(async_command_name(CMD_LOADFILE), "loadfile");
        assert_eq!(async_command_name(CMD_SEEK), "seek");
        assert_eq!(async_command_name(CMD_SUB_ADD), "sub-add");
        assert_eq!(async_command_name(CMD_STOP), "stop");
        assert_eq!(async_command_name(CMD_SUB_RELOAD), "sub-reload");
        assert_eq!(async_command_name(999), "unknown");

        assert!(is_fatal_async_command(CMD_LOADFILE));
        assert!(!is_fatal_async_command(CMD_SEEK));
        assert!(!is_fatal_async_command(CMD_SUB_ADD));
        assert!(!is_fatal_async_command(CMD_STOP));
        assert!(!is_fatal_async_command(CMD_SUB_RELOAD));
        assert!(!is_fatal_async_command(0));
    }
}
