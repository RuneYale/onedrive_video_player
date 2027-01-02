/*!
 * [INPUT]: depends on libloading and crate::dll_loader::load_library_path
 * [OUTPUT]: exports libmpv 2.x ABI constants, #[repr(C)] structs, MpvLib dynamic symbol table, MpvClient, and MpvWakeup
 * [POS]: low-level dynamic FFI binding layer for libmpv-2.dll used by angle_dcomp and mpv_worker inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

#![allow(dead_code)]

use std::ffi::{CStr, CString, c_char, c_double, c_int, c_void};
use std::path::Path;
use std::ptr;
use std::sync::{Arc, Mutex, OnceLock};

use libloading::Library;

use crate::dll_loader::load_library_path;

// ============================================================================
// libmpv 2.x ABI Constants
// ============================================================================

pub(crate) const MPV_ERROR_PROPERTY_NOT_FOUND: c_int = -8;

pub(crate) const MPV_FORMAT_NONE: c_int = 0;
pub(crate) const MPV_FORMAT_STRING: c_int = 1;
pub(crate) const MPV_FORMAT_OSD_STRING: c_int = 2;
pub(crate) const MPV_FORMAT_FLAG: c_int = 3;
pub(crate) const MPV_FORMAT_INT64: c_int = 4;
pub(crate) const MPV_FORMAT_DOUBLE: c_int = 5;
pub(crate) const MPV_FORMAT_NODE: c_int = 6;

pub(crate) const MPV_EVENT_NONE: c_int = 0;
pub(crate) const MPV_EVENT_SHUTDOWN: c_int = 1;
pub(crate) const MPV_EVENT_LOG_MESSAGE: c_int = 2;
pub(crate) const MPV_EVENT_GET_PROPERTY_REPLY: c_int = 3;
pub(crate) const MPV_EVENT_SET_PROPERTY_REPLY: c_int = 4;
pub(crate) const MPV_EVENT_COMMAND_REPLY: c_int = 5;
pub(crate) const MPV_EVENT_START_FILE: c_int = 6;
pub(crate) const MPV_EVENT_END_FILE: c_int = 7;
pub(crate) const MPV_EVENT_FILE_LOADED: c_int = 8;
pub(crate) const MPV_EVENT_VIDEO_RECONFIG: c_int = 17;
pub(crate) const MPV_EVENT_AUDIO_RECONFIG: c_int = 18;
pub(crate) const MPV_EVENT_SEEK: c_int = 20;
pub(crate) const MPV_EVENT_PLAYBACK_RESTART: c_int = 21;
pub(crate) const MPV_EVENT_PROPERTY_CHANGE: c_int = 22;
pub(crate) const MPV_EVENT_QUEUE_OVERFLOW: c_int = 24;

pub(crate) const MPV_END_FILE_REASON_EOF: c_int = 0;
pub(crate) const MPV_END_FILE_REASON_STOP: c_int = 2;
pub(crate) const MPV_END_FILE_REASON_QUIT: c_int = 3;
pub(crate) const MPV_END_FILE_REASON_ERROR: c_int = 4;
pub(crate) const MPV_END_FILE_REASON_REDIRECT: c_int = 5;

pub(crate) const MPV_RENDER_PARAM_INVALID: c_int = 0;
pub(crate) const MPV_RENDER_PARAM_API_TYPE: c_int = 1;
pub(crate) const MPV_RENDER_PARAM_OPENGL_INIT_PARAMS: c_int = 2;
pub(crate) const MPV_RENDER_PARAM_OPENGL_FBO: c_int = 3;
pub(crate) const MPV_RENDER_PARAM_FLIP_Y: c_int = 4;
pub(crate) const MPV_RENDER_PARAM_BLOCK_FOR_TARGET_TIME: c_int = 12;

pub(crate) const MPV_RENDER_UPDATE_FRAME: u64 = 1 << 0;

pub(crate) const MPV_RENDER_API_TYPE_OPENGL: &CStr = c"opengl";

// ============================================================================
// libmpv 2.x Opaque Handles & #[repr(C)] Structs
// ============================================================================

#[repr(C)]
pub(crate) struct MpvHandle {
    _private: [u8; 0],
}

#[repr(C)]
pub(crate) struct MpvRenderContext {
    _private: [u8; 0],
}

#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub(crate) struct MpvEvent {
    pub event_id: c_int,
    pub error: c_int,
    pub reply_userdata: u64,
    pub data: *mut c_void,
}

#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub(crate) struct MpvEventProperty {
    pub name: *const c_char,
    pub format: c_int,
    pub data: *mut c_void,
}

#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub(crate) struct MpvEventEndFile {
    pub reason: c_int,
    pub error: c_int,
    pub playlist_entry_id: i64,
    pub playlist_insert_id: i64,
    pub playlist_insert_num_entries: c_int,
}

#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub(crate) struct MpvEventLogMessage {
    pub prefix: *const c_char,
    pub level: *const c_char,
    pub text: *const c_char,
    pub log_level: c_int,
}

#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub(crate) struct MpvRenderParam {
    pub param_type: c_int,
    pub data: *mut c_void,
}

pub(crate) type MpvOpenGlGetProcAddressFn =
    unsafe extern "C" fn(ctx: *mut c_void, name: *const c_char) -> *mut c_void;

pub(crate) type MpvRenderUpdateFn = unsafe extern "C" fn(cb_ctx: *mut c_void);

#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub(crate) struct MpvOpenGlInitParams {
    pub get_proc_address: Option<MpvOpenGlGetProcAddressFn>,
    pub get_proc_address_ctx: *mut c_void,
}

#[repr(C)]
#[derive(Debug, Clone, Copy)]
pub(crate) struct MpvOpenGlFbo {
    pub fbo: c_int,
    pub w: c_int,
    pub h: c_int,
    pub internal_format: c_int,
}

// ============================================================================
// Dynamic Function Table
// ============================================================================

type MpvCreateFn = unsafe extern "C" fn() -> *mut MpvHandle;
type MpvInitializeFn = unsafe extern "C" fn(*mut MpvHandle) -> c_int;
type MpvTerminateDestroyFn = unsafe extern "C" fn(*mut MpvHandle);
type MpvSetOptionStringFn =
    unsafe extern "C" fn(*mut MpvHandle, *const c_char, *const c_char) -> c_int;
type MpvSetPropertyStringFn =
    unsafe extern "C" fn(*mut MpvHandle, *const c_char, *const c_char) -> c_int;
type MpvSetPropertyFn =
    unsafe extern "C" fn(*mut MpvHandle, *const c_char, c_int, *mut c_void) -> c_int;
type MpvGetPropertyStringFn = unsafe extern "C" fn(*mut MpvHandle, *const c_char) -> *mut c_char;
type MpvGetPropertyFn =
    unsafe extern "C" fn(*mut MpvHandle, *const c_char, c_int, *mut c_void) -> c_int;
type MpvObservePropertyFn =
    unsafe extern "C" fn(*mut MpvHandle, u64, *const c_char, c_int) -> c_int;
type MpvCommandFn = unsafe extern "C" fn(*mut MpvHandle, *const *const c_char) -> c_int;
type MpvCommandAsyncFn = unsafe extern "C" fn(*mut MpvHandle, u64, *const *const c_char) -> c_int;
type MpvWaitEventFn = unsafe extern "C" fn(*mut MpvHandle, c_double) -> *const MpvEvent;
type MpvWakeupFn = unsafe extern "C" fn(*mut MpvHandle);
type MpvRequestLogMessagesFn = unsafe extern "C" fn(*mut MpvHandle, *const c_char) -> c_int;
type MpvRenderContextCreateFn =
    unsafe extern "C" fn(*mut *mut MpvRenderContext, *mut MpvHandle, *mut MpvRenderParam) -> c_int;
type MpvRenderContextSetUpdateCallbackFn =
    unsafe extern "C" fn(*mut MpvRenderContext, Option<MpvRenderUpdateFn>, *mut c_void);
type MpvRenderContextUpdateFn = unsafe extern "C" fn(*mut MpvRenderContext) -> u64;
type MpvRenderContextRenderFn =
    unsafe extern "C" fn(*mut MpvRenderContext, *mut MpvRenderParam) -> c_int;
type MpvRenderContextReportSwapFn = unsafe extern "C" fn(*mut MpvRenderContext);
type MpvRenderContextFreeFn = unsafe extern "C" fn(*mut MpvRenderContext);
type MpvFreeFn = unsafe extern "C" fn(*mut c_void);
type MpvErrorStringFn = unsafe extern "C" fn(c_int) -> *const c_char;

/// Dynamically loaded `libmpv-2.dll` symbol table.
pub(crate) struct MpvLib {
    _lib: Library,
    pub mpv_create: MpvCreateFn,
    pub mpv_initialize: MpvInitializeFn,
    pub mpv_terminate_destroy: MpvTerminateDestroyFn,
    pub mpv_set_option_string: MpvSetOptionStringFn,
    pub mpv_set_property_string: MpvSetPropertyStringFn,
    pub mpv_set_property: MpvSetPropertyFn,
    pub mpv_get_property_string: MpvGetPropertyStringFn,
    pub mpv_get_property: MpvGetPropertyFn,
    pub mpv_observe_property: MpvObservePropertyFn,
    pub mpv_command: MpvCommandFn,
    pub mpv_command_async: MpvCommandAsyncFn,
    pub mpv_wait_event: MpvWaitEventFn,
    pub mpv_wakeup: MpvWakeupFn,
    pub mpv_request_log_messages: Option<MpvRequestLogMessagesFn>,
    pub mpv_render_context_create: MpvRenderContextCreateFn,
    pub mpv_render_context_set_update_callback: MpvRenderContextSetUpdateCallbackFn,
    pub mpv_render_context_update: MpvRenderContextUpdateFn,
    pub mpv_render_context_render: MpvRenderContextRenderFn,
    pub mpv_render_context_report_swap: MpvRenderContextReportSwapFn,
    pub mpv_render_context_free: MpvRenderContextFreeFn,
    pub mpv_free: MpvFreeFn,
    pub mpv_error_string: MpvErrorStringFn,
}

// SAFETY: Resolved C function pointers inside a loaded DLL are thread-safe to invoke.
unsafe impl Send for MpvLib {}
unsafe impl Sync for MpvLib {}

impl MpvLib {
    /// Returns a process-global cached `MpvLib` instance, loading `libmpv-2.dll`
    /// and resolving its 21 symbols at most once per process.
    pub(crate) fn load_cached(path: &Path) -> Result<Arc<Self>, String> {
        static CACHE: OnceLock<Mutex<Option<Arc<MpvLib>>>> = OnceLock::new();
        let slot = CACHE.get_or_init(|| Mutex::new(None));
        if let Ok(guard) = slot.lock()
            && let Some(ref lib) = *guard
        {
            return Ok(Arc::clone(lib));
        }
        let loaded = Self::load(path)?;
        if let Ok(mut guard) = slot.lock() {
            *guard = Some(Arc::clone(&loaded));
        }
        Ok(loaded)
    }

    /// Loads `libmpv-2.dll` from `path` and resolves all required C symbols.
    pub(crate) fn load(path: &Path) -> Result<Arc<Self>, String> {
        let lib = load_library_path(path)?;
        unsafe {
            macro_rules! load_fn {
                ($sym:literal, $ty:ty) => {{
                    let sym = lib.get::<$ty>($sym).map_err(|e| {
                        let name = String::from_utf8_lossy($sym);
                        format!(
                            "Missing symbol `{}` in '{}': {e}",
                            name.trim_end_matches('\0'),
                            path.display()
                        )
                    })?;
                    *sym
                }};
            }

            let table = Self {
                mpv_create: load_fn!(b"mpv_create\0", MpvCreateFn),
                mpv_initialize: load_fn!(b"mpv_initialize\0", MpvInitializeFn),
                mpv_terminate_destroy: load_fn!(b"mpv_terminate_destroy\0", MpvTerminateDestroyFn),
                mpv_set_option_string: load_fn!(b"mpv_set_option_string\0", MpvSetOptionStringFn),
                mpv_set_property_string: load_fn!(b"mpv_set_property_string\0", MpvSetPropertyStringFn),
                mpv_set_property: load_fn!(b"mpv_set_property\0", MpvSetPropertyFn),
                mpv_get_property_string: load_fn!(b"mpv_get_property_string\0", MpvGetPropertyStringFn),
                mpv_get_property: load_fn!(b"mpv_get_property\0", MpvGetPropertyFn),
                mpv_observe_property: load_fn!(b"mpv_observe_property\0", MpvObservePropertyFn),
                mpv_command: load_fn!(b"mpv_command\0", MpvCommandFn),
                mpv_command_async: load_fn!(b"mpv_command_async\0", MpvCommandAsyncFn),
                mpv_wait_event: load_fn!(b"mpv_wait_event\0", MpvWaitEventFn),
                mpv_wakeup: load_fn!(b"mpv_wakeup\0", MpvWakeupFn),
                mpv_request_log_messages: lib
                    .get::<MpvRequestLogMessagesFn>(b"mpv_request_log_messages\0")
                    .ok()
                    .map(|s| *s),
                mpv_render_context_create: load_fn!(
                    b"mpv_render_context_create\0",
                    MpvRenderContextCreateFn
                ),
                mpv_render_context_set_update_callback: load_fn!(
                    b"mpv_render_context_set_update_callback\0",
                    MpvRenderContextSetUpdateCallbackFn
                ),
                mpv_render_context_update: load_fn!(
                    b"mpv_render_context_update\0",
                    MpvRenderContextUpdateFn
                ),
                mpv_render_context_render: load_fn!(
                    b"mpv_render_context_render\0",
                    MpvRenderContextRenderFn
                ),
                mpv_render_context_report_swap: load_fn!(
                    b"mpv_render_context_report_swap\0",
                    MpvRenderContextReportSwapFn
                ),
                mpv_render_context_free: load_fn!(
                    b"mpv_render_context_free\0",
                    MpvRenderContextFreeFn
                ),
                mpv_free: load_fn!(b"mpv_free\0", MpvFreeFn),
                mpv_error_string: load_fn!(b"mpv_error_string\0", MpvErrorStringFn),
                _lib: lib,
            };
            Ok(Arc::new(table))
        }
    }

    pub(crate) fn error_string(&self, code: c_int) -> String {
        // SAFETY: `mpv_error_string` returns a static null-terminated UTF-8 string.
        let ptr = unsafe { (self.mpv_error_string)(code) };
        if ptr.is_null() {
            format!("mpv error {code}")
        } else {
            unsafe { CStr::from_ptr(ptr) }
                .to_string_lossy()
                .into_owned()
        }
    }
}

// ============================================================================
// Thread-Safe Wakeup Handle & Ergonomic Client Wrapper
// ============================================================================

struct RawHandle(*mut MpvHandle);

// SAFETY: Only used with `mpv_wakeup`, which libmpv documents as thread-safe; cleared before destroy.
unsafe impl Send for RawHandle {}

type WakeupSlot = Option<(Arc<MpvLib>, RawHandle)>;

/// Safe cross-thread wakeup handle for an active [`MpvClient`].
#[derive(Clone)]
pub(crate) struct MpvWakeup {
    inner: Arc<Mutex<WakeupSlot>>,
}

impl MpvWakeup {
    pub(crate) fn empty() -> Self {
        Self {
            inner: Arc::new(Mutex::new(None)),
        }
    }

    pub(crate) fn attach(&self, lib: Arc<MpvLib>, handle: *mut MpvHandle) {
        if let Ok(mut guard) = self.inner.lock() {
            *guard = Some((lib, RawHandle(handle)));
        }
    }

    pub(crate) fn detach(&self) {
        if let Ok(mut guard) = self.inner.lock() {
            *guard = None;
        }
    }

    /// Wakes `mpv_wait_event` without ever deadlocking (safe to call from render callbacks).
    pub(crate) fn wakeup(&self) {
        if let Ok(guard) = self.inner.try_lock()
            && let Some((ref lib, RawHandle(ptr))) = *guard
            && !ptr.is_null()
        {
            // SAFETY: Handle is guaranteed alive while stored under `self.inner`.
            unsafe {
                (lib.mpv_wakeup)(ptr);
            }
        }
    }
}

/// Owned `mpv_handle` with type-safe helpers and guaranteed `mpv_terminate_destroy` on drop.
pub(crate) struct MpvClient {
    lib: Arc<MpvLib>,
    handle: *mut MpvHandle,
    wakeup: Option<MpvWakeup>,
}

impl MpvClient {
    pub(crate) fn create(lib: Arc<MpvLib>) -> Result<Self, String> {
        // SAFETY: `mpv_create` takes no arguments and returns null on OOM.
        let handle = unsafe { (lib.mpv_create)() };
        if handle.is_null() {
            return Err("mpv_create returned null".to_owned());
        }
        Ok(Self {
            lib,
            handle,
            wakeup: None,
        })
    }

    pub(crate) fn bind_wakeup(&mut self, wakeup: MpvWakeup) {
        wakeup.attach(Arc::clone(&self.lib), self.handle);
        self.wakeup = Some(wakeup);
    }

    pub(crate) fn lib(&self) -> &Arc<MpvLib> {
        &self.lib
    }

    pub(crate) fn raw(&self) -> *mut MpvHandle {
        self.handle
    }

    fn check(&self, op: &str, code: c_int) -> Result<(), String> {
        if code >= 0 {
            Ok(())
        } else {
            Err(format!("{op} failed ({code}): {}", self.lib.error_string(code)))
        }
    }

    pub(crate) fn initialize(&self) -> Result<(), String> {
        let code = unsafe { (self.lib.mpv_initialize)(self.handle) };
        self.check("mpv_initialize", code)
    }

    pub(crate) fn request_log_messages(&self, min_level: &str) {
        let Some(func) = self.lib.mpv_request_log_messages else {
            return;
        };
        if let Ok(c_level) = CString::new(min_level) {
            let _ = unsafe { func(self.handle, c_level.as_ptr()) };
        }
    }

    pub(crate) fn set_option_string(&self, name: &str, value: &str) -> Result<(), String> {
        let c_name = CString::new(name).map_err(|e| format!("Invalid option name `{name}`: {e}"))?;
        let c_val =
            CString::new(value).map_err(|e| format!("Invalid option value for `{name}`: {e}"))?;
        let code =
            unsafe { (self.lib.mpv_set_option_string)(self.handle, c_name.as_ptr(), c_val.as_ptr()) };
        self.check(&format!("mpv_set_option_string({name})"), code)
    }

    pub(crate) fn set_property_string(&self, name: &str, value: &str) -> Result<(), String> {
        let c_name =
            CString::new(name).map_err(|e| format!("Invalid property name `{name}`: {e}"))?;
        let c_val = CString::new(value)
            .map_err(|e| format!("Invalid property value for `{name}`: {e}"))?;
        let code = unsafe {
            (self.lib.mpv_set_property_string)(self.handle, c_name.as_ptr(), c_val.as_ptr())
        };
        self.check(&format!("mpv_set_property_string({name})"), code)
    }

    /// Sets a string property that may not exist on older libmpv builds (e.g. `sub-border-style`
    /// added in mpv 0.39). Returns `Ok(false)` when libmpv reports `MPV_ERROR_PROPERTY_NOT_FOUND`.
    pub(crate) fn set_optional_property_string(
        &self,
        name: &str,
        value: &str,
    ) -> Result<bool, String> {
        let c_name =
            CString::new(name).map_err(|e| format!("Invalid property name `{name}`: {e}"))?;
        let c_val = CString::new(value)
            .map_err(|e| format!("Invalid property value for `{name}`: {e}"))?;
        let code = unsafe {
            (self.lib.mpv_set_property_string)(self.handle, c_name.as_ptr(), c_val.as_ptr())
        };
        if code == MPV_ERROR_PROPERTY_NOT_FOUND {
            return Ok(false);
        }
        self.check(&format!("mpv_set_property_string({name})"), code)?;
        Ok(true)
    }

    pub(crate) fn set_property_flag(&self, name: &str, value: bool) -> Result<(), String> {
        let c_name =
            CString::new(name).map_err(|e| format!("Invalid property name `{name}`: {e}"))?;
        let mut flag: c_int = if value { 1 } else { 0 };
        let code = unsafe {
            (self.lib.mpv_set_property)(
                self.handle,
                c_name.as_ptr(),
                MPV_FORMAT_FLAG,
                (&mut flag as *mut c_int).cast(),
            )
        };
        self.check(&format!("mpv_set_property({name})"), code)
    }

    pub(crate) fn set_property_f64(&self, name: &str, mut value: f64) -> Result<(), String> {
        let c_name =
            CString::new(name).map_err(|e| format!("Invalid property name `{name}`: {e}"))?;
        let code = unsafe {
            (self.lib.mpv_set_property)(
                self.handle,
                c_name.as_ptr(),
                MPV_FORMAT_DOUBLE,
                (&mut value as *mut f64).cast(),
            )
        };
        self.check(&format!("mpv_set_property({name})"), code)
    }

    pub(crate) fn set_property_i64(&self, name: &str, mut value: i64) -> Result<(), String> {
        let c_name =
            CString::new(name).map_err(|e| format!("Invalid property name `{name}`: {e}"))?;
        let code = unsafe {
            (self.lib.mpv_set_property)(
                self.handle,
                c_name.as_ptr(),
                MPV_FORMAT_INT64,
                (&mut value as *mut i64).cast(),
            )
        };
        self.check(&format!("mpv_set_property({name})"), code)
    }

    pub(crate) fn get_property_string(&self, name: &str) -> Option<String> {
        let c_name = CString::new(name).ok()?;
        let ptr = unsafe { (self.lib.mpv_get_property_string)(self.handle, c_name.as_ptr()) };
        if ptr.is_null() {
            return None;
        }
        let text = unsafe { CStr::from_ptr(ptr) }
            .to_string_lossy()
            .into_owned();
        unsafe {
            (self.lib.mpv_free)(ptr.cast());
        }
        Some(text)
    }

    pub(crate) fn get_property_f64(&self, name: &str) -> Option<f64> {
        let c_name = CString::new(name).ok()?;
        let mut val: f64 = 0.0;
        let code = unsafe {
            (self.lib.mpv_get_property)(
                self.handle,
                c_name.as_ptr(),
                MPV_FORMAT_DOUBLE,
                (&mut val as *mut f64).cast(),
            )
        };
        (code >= 0 && val.is_finite()).then_some(val)
    }

    pub(crate) fn get_property_i64(&self, name: &str) -> Option<i64> {
        let c_name = CString::new(name).ok()?;
        let mut val: i64 = 0;
        let code = unsafe {
            (self.lib.mpv_get_property)(
                self.handle,
                c_name.as_ptr(),
                MPV_FORMAT_INT64,
                (&mut val as *mut i64).cast(),
            )
        };
        (code >= 0).then_some(val)
    }

    pub(crate) fn observe_property(
        &self,
        userdata: u64,
        name: &str,
        format: c_int,
    ) -> Result<(), String> {
        let c_name =
            CString::new(name).map_err(|e| format!("Invalid property name `{name}`: {e}"))?;
        let code = unsafe {
            (self.lib.mpv_observe_property)(self.handle, userdata, c_name.as_ptr(), format)
        };
        self.check(&format!("mpv_observe_property({name})"), code)
    }

    pub(crate) fn command(&self, args: &[&str]) -> Result<(), String> {
        let c_strings: Vec<CString> = args
            .iter()
            .map(|s| CString::new(*s).map_err(|e| format!("Invalid command arg `{s}`: {e}")))
            .collect::<Result<_, _>>()?;
        let mut ptrs: Vec<*const c_char> = c_strings.iter().map(|s| s.as_ptr()).collect();
        ptrs.push(ptr::null());
        let code = unsafe { (self.lib.mpv_command)(self.handle, ptrs.as_ptr()) };
        self.check(&format!("mpv_command({args:?})"), code)
    }

    pub(crate) fn command_async(&self, userdata: u64, args: &[&str]) -> Result<(), String> {
        let c_strings: Vec<CString> = args
            .iter()
            .map(|s| CString::new(*s).map_err(|e| format!("Invalid command arg `{s}`: {e}")))
            .collect::<Result<_, _>>()?;
        let mut ptrs: Vec<*const c_char> = c_strings.iter().map(|s| s.as_ptr()).collect();
        ptrs.push(ptr::null());
        let code = unsafe { (self.lib.mpv_command_async)(self.handle, userdata, ptrs.as_ptr()) };
        self.check(&format!("mpv_command_async({args:?})"), code)
    }

    pub(crate) fn wait_event(&self, timeout_secs: f64) -> Option<MpvEvent> {
        let ptr = unsafe { (self.lib.mpv_wait_event)(self.handle, timeout_secs) };
        if ptr.is_null() {
            None
        } else {
            // SAFETY: libmpv guarantees the returned `mpv_event` pointer stays valid until the next `mpv_wait_event`.
            Some(unsafe { *ptr })
        }
    }
}

impl Drop for MpvClient {
    fn drop(&mut self) {
        if let Some(ref wakeup) = self.wakeup {
            wakeup.detach();
        }
        if !self.handle.is_null() {
            // SAFETY: Wakeup handle is detached and render context is already freed by caller before dropping MpvClient.
            unsafe {
                (self.lib.mpv_terminate_destroy)(self.handle);
            }
            self.handle = ptr::null_mut();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::mem::{align_of, offset_of, size_of};

    #[test]
    fn abi_struct_layouts_match_libmpv_v2() {
        #[cfg(target_pointer_width = "64")]
        {
            assert_eq!(size_of::<MpvRenderParam>(), 16);
            assert_eq!(align_of::<MpvRenderParam>(), 8);
            assert_eq!(offset_of!(MpvRenderParam, param_type), 0);
            assert_eq!(offset_of!(MpvRenderParam, data), 8);

            assert_eq!(size_of::<MpvOpenGlInitParams>(), 16);
            assert_eq!(offset_of!(MpvOpenGlInitParams, get_proc_address), 0);
            assert_eq!(offset_of!(MpvOpenGlInitParams, get_proc_address_ctx), 8);

            assert_eq!(size_of::<MpvOpenGlFbo>(), 16);
            assert_eq!(offset_of!(MpvOpenGlFbo, fbo), 0);
            assert_eq!(offset_of!(MpvOpenGlFbo, w), 4);
            assert_eq!(offset_of!(MpvOpenGlFbo, h), 8);
            assert_eq!(offset_of!(MpvOpenGlFbo, internal_format), 12);

            assert_eq!(size_of::<MpvEvent>(), 24);
            assert_eq!(offset_of!(MpvEvent, event_id), 0);
            assert_eq!(offset_of!(MpvEvent, error), 4);
            assert_eq!(offset_of!(MpvEvent, reply_userdata), 8);
            assert_eq!(offset_of!(MpvEvent, data), 16);

            assert_eq!(size_of::<MpvEventProperty>(), 24);
            assert_eq!(offset_of!(MpvEventProperty, name), 0);
            assert_eq!(offset_of!(MpvEventProperty, format), 8);
            assert_eq!(offset_of!(MpvEventProperty, data), 16);

            assert_eq!(size_of::<MpvEventEndFile>(), 32);
            assert_eq!(offset_of!(MpvEventEndFile, reason), 0);
            assert_eq!(offset_of!(MpvEventEndFile, error), 4);
            assert_eq!(offset_of!(MpvEventEndFile, playlist_entry_id), 8);
            assert_eq!(offset_of!(MpvEventEndFile, playlist_insert_id), 16);
            assert_eq!(offset_of!(MpvEventEndFile, playlist_insert_num_entries), 24);
        }
    }

    #[test]
    fn real_libmpv_create_and_initialize_smoke_test() {
        let paths = crate::dll_loader::probe_dlls();
        let Some(mpv_path) = paths.mpv_path else {
            // Skip gracefully on environments without local libmpv-2.dll.
            return;
        };
        let lib = MpvLib::load(&mpv_path).expect("libmpv-2.dll should load and resolve all symbols");
        let client = MpvClient::create(lib).expect("mpv_create should succeed");
        client.set_option_string("vo", "libmpv").unwrap();
        client.set_option_string("idle", "yes").unwrap();
        // `osc` is a Lua script option and may be absent in no-Lua libmpv builds.
        let _ = client.set_option_string("osc", "no");
        client.set_option_string("osd-level", "0").unwrap();
        client.set_option_string("config", "no").unwrap();
        for (k, v) in [
            ("sub-visibility", "yes"),
            ("sub-ass", "yes"),
            ("sub-ass-override", "no"),
            ("embeddedfonts", "yes"),
            ("sub-font-provider", "auto"),
            ("sub-ass-scale-with-window", "no"),
            ("sub-codepage", "auto"),
            ("demuxer-mkv-subtitle-preroll", "yes"),
        ] {
            client
                .set_option_string(k, v)
                .unwrap_or_else(|e| panic!("ASS option `{k}={v}` should be accepted: {e}"));
        }
        client.initialize().expect("mpv_initialize should succeed");

        assert_eq!(
            client.get_property_string("sub-ass-override").as_deref(),
            Some("no")
        );
        assert_eq!(
            client.get_property_string("embeddedfonts").as_deref(),
            Some("yes")
        );
        client
            .set_optional_property_string(
                "sub-fonts-dir",
                &std::env::temp_dir().to_string_lossy(),
            )
            .expect("sub-fonts-dir should be settable at runtime");
        client
            .set_property_string("sub-pos", "88")
            .expect("sub-pos should be settable at runtime");
        let sub_pos = client.get_property_f64("sub-pos").unwrap();
        assert!((sub_pos - 88.0).abs() < 0.01);

        client.set_property_f64("volume", 75.0).unwrap();
        let vol = client.get_property_f64("volume").unwrap();
        assert!((vol - 75.0).abs() < 0.01);

        client.set_property_flag("mute", true).unwrap();
        assert_eq!(client.get_property_string("mute").as_deref(), Some("yes"));
    }
}
