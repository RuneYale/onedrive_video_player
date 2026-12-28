/*!
 * [INPUT]: depends on libloading and crate::dll_loader::load_library_path
 * [OUTPUT]: exports EGL/ANGLE constants, EglGlesProcs dynamic symbol table, and mpv_get_proc_address trampoline
 * [POS]: dynamic EGL/ANGLE/GLESv2 FFI binding layer used by angle_dcomp inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::ffi::{CStr, c_char, c_uint, c_void};
use std::path::Path;
use std::ptr;

use libloading::Library;

use crate::dll_loader::load_library_path;

// ============================================================================
// EGL & ANGLE Types and Constants
// ============================================================================

pub(crate) type EglBoolean = c_uint;
pub(crate) type EglInt = i32;
pub(crate) type EglEnum = c_uint;
pub(crate) type EglDisplay = *mut c_void;
pub(crate) type EglConfig = *mut c_void;
pub(crate) type EglContext = *mut c_void;
pub(crate) type EglSurface = *mut c_void;
pub(crate) type EglClientBuffer = *mut c_void;
pub(crate) type EglDeviceExt = *mut c_void;
pub(crate) type EglAttrib = isize;

pub(crate) const EGL_FALSE: EglBoolean = 0;
pub(crate) const EGL_NONE: EglInt = 0x3038;
pub(crate) const EGL_RED_SIZE: EglInt = 0x3024;
pub(crate) const EGL_GREEN_SIZE: EglInt = 0x3023;
pub(crate) const EGL_BLUE_SIZE: EglInt = 0x3022;
pub(crate) const EGL_ALPHA_SIZE: EglInt = 0x3021;
pub(crate) const EGL_SURFACE_TYPE: EglInt = 0x3033;
pub(crate) const EGL_PBUFFER_BIT: EglInt = 0x0001;
pub(crate) const EGL_RENDERABLE_TYPE: EglInt = 0x3040;
pub(crate) const EGL_OPENGL_ES2_BIT: EglInt = 0x0004;
pub(crate) const EGL_OPENGL_ES3_BIT: EglInt = 0x0040;
pub(crate) const EGL_OPENGL_ES_API: EglEnum = 0x30A0;
pub(crate) const EGL_CONTEXT_CLIENT_VERSION: EglInt = 0x3098;
pub(crate) const EGL_EXTENSIONS: EglInt = 0x3055;
pub(crate) const EGL_HEIGHT: EglInt = 0x3056;
pub(crate) const EGL_WIDTH: EglInt = 0x3057;
pub(crate) const EGL_TEXTURE_RGBA: EglInt = 0x305E;
pub(crate) const EGL_TEXTURE_2D: EglInt = 0x305F;
pub(crate) const EGL_TEXTURE_FORMAT: EglInt = 0x3080;
pub(crate) const EGL_TEXTURE_TARGET: EglInt = 0x3081;

pub(crate) const EGL_PLATFORM_DEVICE_EXT: EglEnum = 0x313F;
pub(crate) const EGL_D3D11_DEVICE_ANGLE: EglInt = 0x33A1;
pub(crate) const EGL_D3D_TEXTURE_ANGLE: EglEnum = 0x33A3;

pub(crate) const EGL_NO_DISPLAY: EglDisplay = ptr::null_mut();
pub(crate) const EGL_NO_CONTEXT: EglContext = ptr::null_mut();
pub(crate) const EGL_NO_SURFACE: EglSurface = ptr::null_mut();
pub(crate) const EGL_NO_DEVICE_EXT: EglDeviceExt = ptr::null_mut();

// ============================================================================
// Dynamic EGL / ANGLE / GLES Symbol Table
// ============================================================================

pub(crate) type EglGetProcAddressFn = unsafe extern "system" fn(*const c_char) -> *const c_void;
pub(crate) type EglInitializeFn =
    unsafe extern "system" fn(EglDisplay, *mut EglInt, *mut EglInt) -> EglBoolean;
pub(crate) type EglTerminateFn = unsafe extern "system" fn(EglDisplay) -> EglBoolean;
pub(crate) type EglBindApiFn = unsafe extern "system" fn(EglEnum) -> EglBoolean;
pub(crate) type EglGetErrorFn = unsafe extern "system" fn() -> EglInt;
pub(crate) type EglQueryStringFn = unsafe extern "system" fn(EglDisplay, EglInt) -> *const c_char;
pub(crate) type EglChooseConfigFn = unsafe extern "system" fn(
    EglDisplay,
    *const EglInt,
    *mut EglConfig,
    EglInt,
    *mut EglInt,
) -> EglBoolean;
pub(crate) type EglCreateContextFn =
    unsafe extern "system" fn(EglDisplay, EglConfig, EglContext, *const EglInt) -> EglContext;
pub(crate) type EglDestroyContextFn =
    unsafe extern "system" fn(EglDisplay, EglContext) -> EglBoolean;
pub(crate) type EglCreatePbufferFromClientBufferFn = unsafe extern "system" fn(
    EglDisplay,
    EglEnum,
    EglClientBuffer,
    EglConfig,
    *const EglInt,
) -> EglSurface;
pub(crate) type EglDestroySurfaceFn =
    unsafe extern "system" fn(EglDisplay, EglSurface) -> EglBoolean;
pub(crate) type EglMakeCurrentFn =
    unsafe extern "system" fn(EglDisplay, EglSurface, EglSurface, EglContext) -> EglBoolean;
pub(crate) type EglCreateDeviceAngleFn =
    unsafe extern "system" fn(EglInt, *mut c_void, *const EglAttrib) -> EglDeviceExt;
pub(crate) type EglReleaseDeviceAngleFn = unsafe extern "system" fn(EglDeviceExt) -> EglBoolean;
pub(crate) type EglGetPlatformDisplayExtFn =
    unsafe extern "system" fn(EglEnum, *mut c_void, *const EglInt) -> EglDisplay;
pub(crate) type GlFlushFn = unsafe extern "system" fn();

pub(crate) struct EglGlesProcs {
    _egl_lib: Library,
    gles_lib: Library,
    pub egl_get_proc_address: EglGetProcAddressFn,
    pub egl_initialize: EglInitializeFn,
    pub egl_terminate: EglTerminateFn,
    pub egl_bind_api: EglBindApiFn,
    pub egl_get_error: EglGetErrorFn,
    pub egl_choose_config: EglChooseConfigFn,
    pub egl_create_context: EglCreateContextFn,
    pub egl_destroy_context: EglDestroyContextFn,
    pub egl_create_pbuffer_from_client_buffer: EglCreatePbufferFromClientBufferFn,
    pub egl_destroy_surface: EglDestroySurfaceFn,
    pub egl_make_current: EglMakeCurrentFn,
    pub egl_create_device_angle: EglCreateDeviceAngleFn,
    pub egl_release_device_angle: Option<EglReleaseDeviceAngleFn>,
    pub egl_get_platform_display_ext: EglGetPlatformDisplayExtFn,
    pub gl_flush: GlFlushFn,
}

impl EglGlesProcs {
    pub(crate) fn load(egl_path: &Path, gles_path: &Path) -> Result<Box<Self>, String> {
        let egl_lib = load_library_path(egl_path)?;
        let gles_lib = load_library_path(gles_path)?;

        unsafe {
            macro_rules! egl_sym {
                ($sym:literal, $ty:ty) => {{
                    let f = egl_lib.get::<$ty>($sym).map_err(|e| {
                        format!(
                            "Missing EGL symbol `{}` in '{}': {e}",
                            String::from_utf8_lossy($sym).trim_end_matches('\0'),
                            egl_path.display()
                        )
                    })?;
                    *f
                }};
            }

            let egl_get_proc_address = egl_sym!(b"eglGetProcAddress\0", EglGetProcAddressFn);
            let egl_query_string = egl_sym!(b"eglQueryString\0", EglQueryStringFn);

            let client_exts = {
                let p = (egl_query_string)(EGL_NO_DISPLAY, EGL_EXTENSIONS);
                if p.is_null() {
                    String::from("<unavailable>")
                } else {
                    CStr::from_ptr(p).to_string_lossy().into_owned()
                }
            };

            let create_dev_raw = (egl_get_proc_address)(c"eglCreateDeviceANGLE".as_ptr());
            if create_dev_raw.is_null() {
                let msg = format!(
                    "ANGLE extension `eglCreateDeviceANGLE` is unavailable in '{}'. Client extensions: {client_exts}",
                    egl_path.display()
                );
                log::error!("{msg}");
                return Err(msg);
            }
            let egl_create_device_angle =
                std::mem::transmute::<*const c_void, EglCreateDeviceAngleFn>(create_dev_raw);

            let release_dev_raw = (egl_get_proc_address)(c"eglReleaseDeviceANGLE".as_ptr());
            let egl_release_device_angle: Option<EglReleaseDeviceAngleFn> =
                if release_dev_raw.is_null() {
                    None
                } else {
                    Some(std::mem::transmute::<*const c_void, EglReleaseDeviceAngleFn>(
                        release_dev_raw,
                    ))
                };

            let get_plat_raw = (egl_get_proc_address)(c"eglGetPlatformDisplayEXT".as_ptr());
            if get_plat_raw.is_null() {
                let msg = format!(
                    "EGL extension `eglGetPlatformDisplayEXT` is unavailable in '{}'. Client extensions: {client_exts}",
                    egl_path.display()
                );
                log::error!("{msg}");
                return Err(msg);
            }
            let egl_get_platform_display_ext =
                std::mem::transmute::<*const c_void, EglGetPlatformDisplayExtFn>(get_plat_raw);

            let gl_flush = *gles_lib.get::<GlFlushFn>(b"glFlush\0").map_err(|e| {
                format!(
                    "Missing GLES symbol `glFlush` in '{}': {e}",
                    gles_path.display()
                )
            })?;

            Ok(Box::new(Self {
                egl_get_proc_address,
                egl_initialize: egl_sym!(b"eglInitialize\0", EglInitializeFn),
                egl_terminate: egl_sym!(b"eglTerminate\0", EglTerminateFn),
                egl_bind_api: egl_sym!(b"eglBindAPI\0", EglBindApiFn),
                egl_get_error: egl_sym!(b"eglGetError\0", EglGetErrorFn),
                egl_choose_config: egl_sym!(b"eglChooseConfig\0", EglChooseConfigFn),
                egl_create_context: egl_sym!(b"eglCreateContext\0", EglCreateContextFn),
                egl_destroy_context: egl_sym!(b"eglDestroyContext\0", EglDestroyContextFn),
                egl_create_pbuffer_from_client_buffer: egl_sym!(
                    b"eglCreatePbufferFromClientBuffer\0",
                    EglCreatePbufferFromClientBufferFn
                ),
                egl_destroy_surface: egl_sym!(b"eglDestroySurface\0", EglDestroySurfaceFn),
                egl_make_current: egl_sym!(b"eglMakeCurrent\0", EglMakeCurrentFn),
                egl_create_device_angle,
                egl_release_device_angle,
                egl_get_platform_display_ext,
                gl_flush,
                _egl_lib: egl_lib,
                gles_lib,
            }))
        }
    }

    pub(crate) fn last_error_hex(&self) -> String {
        let code = unsafe { (self.egl_get_error)() };
        format!("0x{code:04X}")
    }

    pub(crate) fn release_device(&self, device: EglDeviceExt) {
        if let Some(release_fn) = self.egl_release_device_angle {
            unsafe {
                let _ = release_fn(device);
            }
        }
    }

    unsafe fn lookup_gl_proc(&self, name: *const c_char) -> *mut c_void {
        if name.is_null() {
            return ptr::null_mut();
        }
        let via_egl = unsafe { (self.egl_get_proc_address)(name) };
        if !via_egl.is_null() {
            return via_egl as *mut c_void;
        }
        let bytes = unsafe { CStr::from_ptr(name) }.to_bytes_with_nul();
        unsafe {
            self.gles_lib
                .get::<*const c_void>(bytes)
                .map(|s| *s as *mut c_void)
                .unwrap_or(ptr::null_mut())
        }
    }
}

/// Trampoline passed to `mpv_opengl_init_params::get_proc_address`.
pub(crate) unsafe extern "C" fn mpv_get_proc_address(
    ctx: *mut c_void,
    name: *const c_char,
) -> *mut c_void {
    if ctx.is_null() {
        return ptr::null_mut();
    }
    let procs = unsafe { &*(ctx as *const EglGlesProcs) };
    unsafe { procs.lookup_gl_proc(name) }
}
