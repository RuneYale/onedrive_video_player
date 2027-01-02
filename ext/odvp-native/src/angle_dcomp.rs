/*!
 * [INPUT]: depends on nsh_platform_windows::windows (D3D11/DXGI), crate::egl_ffi, and crate::mpv_ffi
 * [OUTPUT]: exports AngleDcompPipeline, SendSwapChain, and RenderError for Plan B zero-copy DirectComposition + ANGLE EGL + libmpv rendering
 * [POS]: GPU zero-copy presentation pipeline inside ext/odvp-native connecting libmpv OpenGL ES output to a DXGI composition swap chain
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::ffi::{c_int, c_void};
use std::path::Path;
use std::ptr;

use nsh_platform_windows::windows::{
    Win32::{
        Foundation::HMODULE,
        Graphics::{
            Direct3D::{
                D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_WARP, D3D_FEATURE_LEVEL_10_0,
                D3D_FEATURE_LEVEL_10_1, D3D_FEATURE_LEVEL_11_0, D3D_FEATURE_LEVEL_11_1,
            },
            Direct3D11::{
                D3D11_BIND_RENDER_TARGET, D3D11_BIND_SHADER_RESOURCE,
                D3D11_CREATE_DEVICE_BGRA_SUPPORT, D3D11_SDK_VERSION, D3D11_TEXTURE2D_DESC,
                D3D11_USAGE_DEFAULT, D3D11CreateDevice, ID3D11Device, ID3D11DeviceContext,
                ID3D11Multithread, ID3D11Texture2D,
            },
            Dxgi::{
                Common::{
                    DXGI_ALPHA_MODE_IGNORE, DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_SAMPLE_DESC,
                },
                CreateDXGIFactory2, DXGI_CREATE_FACTORY_FLAGS, DXGI_ERROR_DEVICE_REMOVED,
                DXGI_ERROR_DEVICE_RESET, DXGI_PRESENT, DXGI_SCALING_STRETCH,
                DXGI_SWAP_CHAIN_DESC1, DXGI_SWAP_CHAIN_FLAG, DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL,
                DXGI_USAGE_RENDER_TARGET_OUTPUT, IDXGIDevice, IDXGIFactory2, IDXGISwapChain1,
            },
        },
    },
    core::Interface,
};

use crate::egl_ffi::{
    EGL_ALPHA_SIZE, EGL_BLUE_SIZE, EGL_CONTEXT_CLIENT_VERSION, EGL_D3D_TEXTURE_ANGLE,
    EGL_D3D11_DEVICE_ANGLE, EGL_FALSE, EGL_GREEN_SIZE, EGL_HEIGHT, EGL_NO_CONTEXT,
    EGL_NO_DEVICE_EXT, EGL_NO_DISPLAY, EGL_NO_SURFACE, EGL_NONE, EGL_OPENGL_ES_API,
    EGL_OPENGL_ES2_BIT, EGL_OPENGL_ES3_BIT, EGL_PBUFFER_BIT, EGL_PLATFORM_DEVICE_EXT,
    EGL_RED_SIZE, EGL_RENDERABLE_TYPE, EGL_SURFACE_TYPE, EGL_TEXTURE_2D, EGL_TEXTURE_FORMAT,
    EGL_TEXTURE_RGBA, EGL_TEXTURE_TARGET, EGL_WIDTH, EglConfig, EglContext, EglDeviceExt,
    EglDisplay, EglGlesProcs, EglInt, EglSurface, mpv_get_proc_address,
};
use crate::mpv_ffi::{
    MPV_RENDER_API_TYPE_OPENGL, MPV_RENDER_PARAM_API_TYPE,
    MPV_RENDER_PARAM_BLOCK_FOR_TARGET_TIME, MPV_RENDER_PARAM_FLIP_Y, MPV_RENDER_PARAM_INVALID,
    MPV_RENDER_PARAM_OPENGL_FBO, MPV_RENDER_PARAM_OPENGL_INIT_PARAMS, MpvClient, MpvOpenGlFbo,
    MpvOpenGlInitParams, MpvRenderContext, MpvRenderParam,
};

// ============================================================================
// Sendable SwapChain Handle & Error Type
// ============================================================================

/// Cross-thread handle to the DXGI composition swap chain (`IDCompositionVisual2::SetContent`).
#[derive(Clone)]
pub(crate) struct SendSwapChain(pub IDXGISwapChain1);

// SAFETY: `IDXGISwapChain1` is a free-threaded DXGI COM interface backed by a multithread-protected D3D11 device.
unsafe impl Send for SendSwapChain {}
unsafe impl Sync for SendSwapChain {}

#[derive(Debug)]
pub(crate) enum RenderError {
    /// DXGI reported `DXGI_ERROR_DEVICE_REMOVED` or `DXGI_ERROR_DEVICE_RESET`; caller should rebuild pipeline.
    DeviceLost(String),
    /// Non-device-lost graphics or mpv render error.
    Other(String),
}

impl std::fmt::Display for RenderError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::DeviceLost(msg) => write!(f, "DXGI device lost: {msg}"),
            Self::Other(msg) => write!(f, "{msg}"),
        }
    }
}

// ============================================================================
// AngleDcompPipeline (Plan B Zero-Copy Renderer)
// ============================================================================

/// Owns the D3D11 device, DXGI composition swap chain, ANGLE EGL context,
/// shared BGRA8 render target texture, and pbuffer `EGLSurface`.
pub(crate) struct AngleDcompPipeline {
    procs: Box<EglGlesProcs>,
    d3d_device: ID3D11Device,
    d3d_ctx: ID3D11DeviceContext,
    swap_chain: IDXGISwapChain1,
    egl_device: EglDeviceExt,
    egl_display: EglDisplay,
    egl_config: EglConfig,
    egl_context: EglContext,
    egl_surface: EglSurface,
    render_tex: Option<ID3D11Texture2D>,
    width: u32,
    height: u32,
    gles_major: i32,
}

impl AngleDcompPipeline {
    /// Creates a new Plan B pipeline at initial physical pixel size `(width, height)`.
    pub(crate) fn new(
        egl_path: &Path,
        gles_path: &Path,
        width: u32,
        height: u32,
    ) -> Result<Self, String> {
        let width = width.max(1);
        let height = height.max(1);
        let procs = EglGlesProcs::load(egl_path, gles_path)?;
        let (d3d_device, d3d_ctx) = create_d3d11_device()?;
        let swap_chain = create_composition_swap_chain(&d3d_device, width, height)?;

        let egl_device = unsafe {
            (procs.egl_create_device_angle)(
                EGL_D3D11_DEVICE_ANGLE,
                d3d_device.as_raw(),
                ptr::null(),
            )
        };
        if egl_device == EGL_NO_DEVICE_EXT {
            let err = format!(
                "eglCreateDeviceANGLE(EGL_D3D11_DEVICE_ANGLE) failed (EGL error {}). Driver or ANGLE build may not support D3D11 device import.",
                procs.last_error_hex()
            );
            log::error!("{err}");
            return Err(err);
        }

        let egl_display = unsafe {
            (procs.egl_get_platform_display_ext)(EGL_PLATFORM_DEVICE_EXT, egl_device, ptr::null())
        };
        if egl_display == EGL_NO_DISPLAY {
            let err = format!(
                "eglGetPlatformDisplayEXT(EGL_PLATFORM_DEVICE_EXT) failed (EGL error {})",
                procs.last_error_hex()
            );
            procs.release_device(egl_device);
            log::error!("{err}");
            return Err(err);
        }

        let (mut major, mut minor) = (0, 0);
        if unsafe { (procs.egl_initialize)(egl_display, &mut major, &mut minor) } == EGL_FALSE {
            let err = format!("eglInitialize failed (EGL error {})", procs.last_error_hex());
            procs.release_device(egl_device);
            return Err(err);
        }

        if unsafe { (procs.egl_bind_api)(EGL_OPENGL_ES_API) } == EGL_FALSE {
            let err = format!(
                "eglBindAPI(EGL_OPENGL_ES_API) failed (EGL error {})",
                procs.last_error_hex()
            );
            unsafe { (procs.egl_terminate)(egl_display) };
            procs.release_device(egl_device);
            return Err(err);
        }

        let (egl_config, egl_context, gles_major) =
            match choose_config_and_context(&procs, egl_display, 3)
                .or_else(|_| choose_config_and_context(&procs, egl_display, 2))
            {
                Ok(v) => v,
                Err(err) => {
                    unsafe { (procs.egl_terminate)(egl_display) };
                    procs.release_device(egl_device);
                    return Err(err);
                }
            };

        let (render_tex, egl_surface) =
            match create_render_surface(&procs, &d3d_device, egl_display, egl_config, width, height)
            {
                Ok(pair) => pair,
                Err(err) => {
                    unsafe {
                        (procs.egl_destroy_context)(egl_display, egl_context);
                        (procs.egl_terminate)(egl_display);
                    }
                    procs.release_device(egl_device);
                    return Err(err.to_string());
                }
            };

        let pipeline = Self {
            procs,
            d3d_device,
            d3d_ctx,
            swap_chain,
            egl_device,
            egl_display,
            egl_config,
            egl_context,
            egl_surface,
            render_tex: Some(render_tex),
            width,
            height,
            gles_major,
        };
        pipeline.make_current()?;
        log::info!(
            "odvp-native: ANGLE+DirectComposition pipeline ready (EGL {major}.{minor}, GLES {gles_major}.0, {width}x{height})"
        );
        Ok(pipeline)
    }

    pub(crate) fn swap_chain(&self) -> SendSwapChain {
        SendSwapChain(self.swap_chain.clone())
    }

    pub(crate) fn size(&self) -> (u32, u32) {
        (self.width, self.height)
    }

    pub(crate) fn has_surface(&self) -> bool {
        self.egl_surface != EGL_NO_SURFACE && self.render_tex.is_some()
    }

    #[allow(dead_code)]
    pub(crate) fn gles_major(&self) -> i32 {
        self.gles_major
    }

    pub(crate) fn make_current(&self) -> Result<(), String> {
        let ok = unsafe {
            (self.procs.egl_make_current)(
                self.egl_display,
                self.egl_surface,
                self.egl_surface,
                self.egl_context,
            )
        };
        if ok == EGL_FALSE {
            Err(format!(
                "eglMakeCurrent failed (EGL error {})",
                self.procs.last_error_hex()
            ))
        } else {
            Ok(())
        }
    }

    fn unbind_current(&self) {
        unsafe {
            let _ = (self.procs.egl_make_current)(
                self.egl_display,
                EGL_NO_SURFACE,
                EGL_NO_SURFACE,
                EGL_NO_CONTEXT,
            );
        }
    }

    /// Creates a `mpv_render_context` bound to this pipeline's current ANGLE EGL context.
    pub(crate) fn create_mpv_render_context(
        &self,
        mpv: &MpvClient,
    ) -> Result<*mut MpvRenderContext, String> {
        self.make_current()?;
        let mut gl_init = MpvOpenGlInitParams {
            get_proc_address: Some(mpv_get_proc_address),
            get_proc_address_ctx: (&*self.procs as *const EglGlesProcs) as *mut c_void,
        };
        let mut params = [
            MpvRenderParam {
                param_type: MPV_RENDER_PARAM_API_TYPE,
                data: MPV_RENDER_API_TYPE_OPENGL.as_ptr() as *mut c_void,
            },
            MpvRenderParam {
                param_type: MPV_RENDER_PARAM_OPENGL_INIT_PARAMS,
                data: (&mut gl_init as *mut MpvOpenGlInitParams).cast(),
            },
            MpvRenderParam {
                param_type: MPV_RENDER_PARAM_INVALID,
                data: ptr::null_mut(),
            },
        ];
        let mut ctx: *mut MpvRenderContext = ptr::null_mut();
        let code = unsafe {
            (mpv.lib().mpv_render_context_create)(&mut ctx, mpv.raw(), params.as_mut_ptr())
        };
        if code < 0 || ctx.is_null() {
            return Err(format!(
                "mpv_render_context_create failed ({code}): {}",
                mpv.lib().error_string(code)
            ));
        }
        Ok(ctx)
    }

    /// Resizes the DXGI swap chain, D3D11 render texture, and ANGLE `EGLSurface`.
    pub(crate) fn resize(&mut self, width: u32, height: u32) -> Result<(), RenderError> {
        let width = width.max(1);
        let height = height.max(1);
        if self.width == width && self.height == height {
            return Ok(());
        }

        self.unbind_current();
        if self.egl_surface != EGL_NO_SURFACE {
            unsafe { (self.procs.egl_destroy_surface)(self.egl_display, self.egl_surface) };
            self.egl_surface = EGL_NO_SURFACE;
        }
        self.render_tex = None;
        // Flush pending D3D11 commands without calling ClearState(): ANGLE caches
        // immediate-context bindings on this shared ID3D11DeviceContext.
        unsafe {
            self.d3d_ctx.Flush();
        }

        if let Err(err) = unsafe {
            self.swap_chain.ResizeBuffers(
                3,
                width,
                height,
                DXGI_FORMAT_B8G8R8A8_UNORM,
                DXGI_SWAP_CHAIN_FLAG(0),
            )
        } {
            let hr = err.code();
            if hr == DXGI_ERROR_DEVICE_REMOVED || hr == DXGI_ERROR_DEVICE_RESET {
                return Err(RenderError::DeviceLost(err.to_string()));
            }
            return Err(RenderError::Other(format!(
                "IDXGISwapChain1::ResizeBuffers({width}x{height}) failed: {err}"
            )));
        }

        let (tex, surface) = create_render_surface(
            &self.procs,
            &self.d3d_device,
            self.egl_display,
            self.egl_config,
            width,
            height,
        )?;

        self.render_tex = Some(tex);
        self.egl_surface = surface;
        self.width = width;
        self.height = height;
        self.make_current().map_err(RenderError::Other)?;
        Ok(())
    }

    /// Renders one frame from libmpv into the shared D3D11 texture, copies it to
    /// the DXGI swap chain back buffer, and presents with zero-copy GPU transfer.
    /// Caller must run on the dedicated render thread where the EGL context is already current.
    pub(crate) fn render_frame(
        &self,
        mpv: &MpvClient,
        render_ctx: *mut MpvRenderContext,
    ) -> Result<(), RenderError> {
        let mut fbo = MpvOpenGlFbo {
            fbo: 0,
            w: self.width as c_int,
            h: self.height as c_int,
            internal_format: 0,
        };
        // ANGLE D3D11 Pbuffer surfaces share top-down coordinates with the DXGI swap chain
        // after CopyResource, so FLIP_Y must be 0 to present right-side-up.
        let mut flip_y: c_int = 0;
        // Never block inside mpv_render_context_render so the shared worker thread drains
        // mpv events and UI commands immediately without frame-pacing stalls.
        let mut block_for_target_time: c_int = 0;
        let mut params = [
            MpvRenderParam {
                param_type: MPV_RENDER_PARAM_OPENGL_FBO,
                data: (&mut fbo as *mut MpvOpenGlFbo).cast(),
            },
            MpvRenderParam {
                param_type: MPV_RENDER_PARAM_FLIP_Y,
                data: (&mut flip_y as *mut c_int).cast(),
            },
            MpvRenderParam {
                param_type: MPV_RENDER_PARAM_BLOCK_FOR_TARGET_TIME,
                data: (&mut block_for_target_time as *mut c_int).cast(),
            },
            MpvRenderParam {
                param_type: MPV_RENDER_PARAM_INVALID,
                data: ptr::null_mut(),
            },
        ];

        let code =
            unsafe { (mpv.lib().mpv_render_context_render)(render_ctx, params.as_mut_ptr()) };
        if code < 0 {
            return Err(RenderError::Other(format!(
                "mpv_render_context_render failed ({code}): {}",
                mpv.lib().error_string(code)
            )));
        }

        unsafe {
            (self.procs.gl_flush)();
        }

        let Some(ref render_tex) = self.render_tex else {
            return Err(RenderError::Other(
                "Missing D3D11 render target texture".to_owned(),
            ));
        };

        let back_buffer: ID3D11Texture2D = unsafe { self.swap_chain.GetBuffer(0) }.map_err(|e| {
            let hr = e.code();
            if hr == DXGI_ERROR_DEVICE_REMOVED || hr == DXGI_ERROR_DEVICE_RESET {
                RenderError::DeviceLost(e.to_string())
            } else {
                RenderError::Other(format!("IDXGISwapChain1::GetBuffer(0) failed: {e}"))
            }
        })?;

        unsafe { self.d3d_ctx.CopyResource(&back_buffer, render_tex) };
        drop(back_buffer);

        let hr = unsafe { self.swap_chain.Present(0, DXGI_PRESENT(0)) };
        if hr == DXGI_ERROR_DEVICE_REMOVED || hr == DXGI_ERROR_DEVICE_RESET {
            return Err(RenderError::DeviceLost(format!(
                "Present returned 0x{:08X}",
                hr.0
            )));
        }
        hr.ok()
            .map_err(|e| RenderError::Other(format!("IDXGISwapChain1::Present failed: {e}")))?;

        unsafe {
            (mpv.lib().mpv_render_context_report_swap)(render_ctx);
        }
        Ok(())
    }
}

impl Drop for AngleDcompPipeline {
    fn drop(&mut self) {
        self.unbind_current();
        unsafe {
            if self.egl_surface != EGL_NO_SURFACE {
                (self.procs.egl_destroy_surface)(self.egl_display, self.egl_surface);
                self.egl_surface = EGL_NO_SURFACE;
            }
            if self.egl_context != EGL_NO_CONTEXT {
                (self.procs.egl_destroy_context)(self.egl_display, self.egl_context);
                self.egl_context = EGL_NO_CONTEXT;
            }
            if self.egl_display != EGL_NO_DISPLAY {
                (self.procs.egl_terminate)(self.egl_display);
                self.egl_display = EGL_NO_DISPLAY;
            }
        }
        if self.egl_device != EGL_NO_DEVICE_EXT {
            self.procs.release_device(self.egl_device);
            self.egl_device = EGL_NO_DEVICE_EXT;
        }
        self.render_tex = None;
    }
}

// ============================================================================
// D3D11 / DXGI / EGL Surface Creation Helpers
// ============================================================================

fn create_d3d11_device() -> Result<(ID3D11Device, ID3D11DeviceContext), String> {
    let levels_11_1 = [
        D3D_FEATURE_LEVEL_11_1,
        D3D_FEATURE_LEVEL_11_0,
        D3D_FEATURE_LEVEL_10_1,
        D3D_FEATURE_LEVEL_10_0,
    ];
    let levels_11_0 = [
        D3D_FEATURE_LEVEL_11_0,
        D3D_FEATURE_LEVEL_10_1,
        D3D_FEATURE_LEVEL_10_0,
    ];

    let try_create = |driver, levels: &[_]| -> Result<(ID3D11Device, ID3D11DeviceContext), String> {
        let (mut device, mut ctx) = (None, None);
        unsafe {
            D3D11CreateDevice(
                None,
                driver,
                HMODULE::default(),
                D3D11_CREATE_DEVICE_BGRA_SUPPORT,
                Some(levels),
                D3D11_SDK_VERSION,
                Some(&mut device),
                None,
                Some(&mut ctx),
            )
            .map_err(|e| format!("{e}"))?;
        }
        match (device, ctx) {
            (Some(d), Some(c)) => Ok((d, c)),
            _ => Err("D3D11CreateDevice returned null device or context".to_owned()),
        }
    };

    let (device, ctx) = try_create(D3D_DRIVER_TYPE_HARDWARE, &levels_11_1)
        .or_else(|_| try_create(D3D_DRIVER_TYPE_HARDWARE, &levels_11_0))
        .or_else(|hw_err| {
            log::warn!("odvp-native: hardware D3D11 device failed ({hw_err}), falling back to WARP");
            try_create(D3D_DRIVER_TYPE_WARP, &levels_11_0)
        })
        .map_err(|e| format!("Failed to create D3D11 device: {e}"))?;

    if let Ok(mt) = device.cast::<ID3D11Multithread>() {
        unsafe {
            let _ = mt.SetMultithreadProtected(true);
        }
    }
    Ok((device, ctx))
}

fn create_composition_swap_chain(
    d3d_device: &ID3D11Device,
    width: u32,
    height: u32,
) -> Result<IDXGISwapChain1, String> {
    let factory: IDXGIFactory2 = d3d_device
        .cast::<IDXGIDevice>()
        .and_then(|dxgi_dev| unsafe { dxgi_dev.GetAdapter() })
        .and_then(|adapter| unsafe { adapter.GetParent::<IDXGIFactory2>() })
        .or_else(|_| unsafe { CreateDXGIFactory2(DXGI_CREATE_FACTORY_FLAGS(0)) })
        .map_err(|e| format!("Failed to obtain IDXGIFactory2: {e}"))?;

    let desc = DXGI_SWAP_CHAIN_DESC1 {
        Width: width.max(1),
        Height: height.max(1),
        Format: DXGI_FORMAT_B8G8R8A8_UNORM,
        Stereo: false.into(),
        SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
        BufferUsage: DXGI_USAGE_RENDER_TARGET_OUTPUT,
        BufferCount: 3,
        Scaling: DXGI_SCALING_STRETCH,
        SwapEffect: DXGI_SWAP_EFFECT_FLIP_SEQUENTIAL,
        AlphaMode: DXGI_ALPHA_MODE_IGNORE,
        Flags: 0,
    };

    unsafe { factory.CreateSwapChainForComposition(d3d_device, &desc, None) }
        .map_err(|e| format!("CreateSwapChainForComposition failed: {e}"))
}

fn choose_config_and_context(
    procs: &EglGlesProcs,
    display: EglDisplay,
    gles_major: i32,
) -> Result<(EglConfig, EglContext, i32), String> {
    let renderable_bit = if gles_major >= 3 {
        EGL_OPENGL_ES3_BIT
    } else {
        EGL_OPENGL_ES2_BIT
    };
    let config_attribs = [
        EGL_RED_SIZE, 8,
        EGL_GREEN_SIZE, 8,
        EGL_BLUE_SIZE, 8,
        EGL_ALPHA_SIZE, 8,
        EGL_SURFACE_TYPE, EGL_PBUFFER_BIT,
        EGL_RENDERABLE_TYPE, renderable_bit,
        EGL_NONE,
    ];
    let mut config: EglConfig = ptr::null_mut();
    let mut num_configs: EglInt = 0;
    let ok = unsafe {
        (procs.egl_choose_config)(
            display,
            config_attribs.as_ptr(),
            &mut config,
            1,
            &mut num_configs,
        )
    };
    if ok == EGL_FALSE || num_configs == 0 || config.is_null() {
        return Err(format!(
            "eglChooseConfig(GLES {gles_major}) failed (num_configs={num_configs}, EGL error {})",
            procs.last_error_hex()
        ));
    }

    let ctx_attribs = [EGL_CONTEXT_CLIENT_VERSION, gles_major, EGL_NONE];
    let context = unsafe {
        (procs.egl_create_context)(display, config, EGL_NO_CONTEXT, ctx_attribs.as_ptr())
    };
    if context == EGL_NO_CONTEXT {
        return Err(format!(
            "eglCreateContext(GLES {gles_major}) failed (EGL error {})",
            procs.last_error_hex()
        ));
    }
    Ok((config, context, gles_major))
}

fn create_render_surface(
    procs: &EglGlesProcs,
    d3d_device: &ID3D11Device,
    display: EglDisplay,
    config: EglConfig,
    width: u32,
    height: u32,
) -> Result<(ID3D11Texture2D, EglSurface), RenderError> {
    let desc = D3D11_TEXTURE2D_DESC {
        Width: width.max(1),
        Height: height.max(1),
        MipLevels: 1,
        ArraySize: 1,
        Format: DXGI_FORMAT_B8G8R8A8_UNORM,
        SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
        Usage: D3D11_USAGE_DEFAULT,
        BindFlags: (D3D11_BIND_RENDER_TARGET.0 | D3D11_BIND_SHADER_RESOURCE.0) as u32,
        CPUAccessFlags: 0,
        MiscFlags: 0,
    };
    let mut tex: Option<ID3D11Texture2D> = None;
    unsafe { d3d_device.CreateTexture2D(&desc, None, Some(&mut tex)) }.map_err(|e| {
        let hr = e.code();
        if hr == DXGI_ERROR_DEVICE_REMOVED || hr == DXGI_ERROR_DEVICE_RESET {
            RenderError::DeviceLost(format!(
                "ID3D11Device::CreateTexture2D({width}x{height}) failed: {e}"
            ))
        } else {
            RenderError::Other(format!(
                "ID3D11Device::CreateTexture2D({width}x{height}) failed: {e}"
            ))
        }
    })?;
    let tex = tex.ok_or_else(|| {
        RenderError::Other("CreateTexture2D returned null texture".to_owned())
    })?;

    let pbuffer_attribs = [
        EGL_WIDTH, width as EglInt,
        EGL_HEIGHT, height as EglInt,
        EGL_TEXTURE_TARGET, EGL_TEXTURE_2D,
        EGL_TEXTURE_FORMAT, EGL_TEXTURE_RGBA,
        EGL_NONE,
    ];
    let surface = unsafe {
        (procs.egl_create_pbuffer_from_client_buffer)(
            display,
            EGL_D3D_TEXTURE_ANGLE,
            tex.as_raw(),
            config,
            pbuffer_attribs.as_ptr(),
        )
    };
    if surface == EGL_NO_SURFACE {
        return Err(RenderError::Other(format!(
            "eglCreatePbufferFromClientBuffer(EGL_D3D_TEXTURE_ANGLE, {width}x{height}) failed (EGL error {})",
            procs.last_error_hex()
        )));
    }
    Ok((tex, surface))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dll_loader::probe_dlls;
    use crate::mpv_ffi::MpvLib;

    #[test]
    fn real_angle_dcomp_and_mpv_render_context_smoke_test() {
        let paths = probe_dlls();
        let (Some(mpv_path), Some(egl_path), Some(gles_path)) =
            (paths.mpv_path, paths.egl_path, paths.gles_path)
        else {
            return;
        };

        let mut pipeline = AngleDcompPipeline::new(&egl_path, &gles_path, 320, 180)
            .expect("AngleDcompPipeline should initialize with local ANGLE DLLs");
        assert!(pipeline.gles_major() == 3 || pipeline.gles_major() == 2);
        assert_eq!(pipeline.size(), (320, 180));

        let mpv_lib = MpvLib::load(&mpv_path).expect("load libmpv");
        let mpv = MpvClient::create(mpv_lib).expect("create mpv");
        mpv.request_log_messages("warn");
        mpv.set_option_string("vo", "libmpv").unwrap();
        mpv.set_option_string("hwdec", "auto-copy").unwrap();
        mpv.set_option_string("gpu-hwdec-interop", "no").unwrap();
        mpv.set_option_string("idle", "yes").unwrap();
        let _ = mpv.set_option_string("osc", "no");
        mpv.set_option_string("config", "no").unwrap();
        mpv.initialize().expect("init mpv");

        let render_ctx = pipeline
            .create_mpv_render_context(&mpv)
            .expect("create mpv render context");

        // Drain mpv log messages and verify no dxva2-egl surface probe error occurred.
        while let Some(ev) = mpv.wait_event(0.0) {
            if ev.event_id == crate::mpv_ffi::MPV_EVENT_NONE {
                break;
            }
            if ev.event_id == crate::mpv_ffi::MPV_EVENT_LOG_MESSAGE && !ev.data.is_null() {
                let msg = unsafe { *(ev.data as *const crate::mpv_ffi::MpvEventLogMessage) };
                let prefix = if msg.prefix.is_null() {
                    ""
                } else {
                    unsafe { std::ffi::CStr::from_ptr(msg.prefix) }
                        .to_str()
                        .unwrap_or("")
                };
                let text = if msg.text.is_null() {
                    ""
                } else {
                    unsafe { std::ffi::CStr::from_ptr(msg.text) }
                        .to_str()
                        .unwrap_or("")
                };
                assert!(
                    !prefix.contains("dxva2-egl"),
                    "unexpected dxva2-egl interop log when gpu-hwdec-interop=no: [{prefix}] {text}"
                );
            }
        }

        pipeline.resize(640, 360).expect("resize pipeline");
        assert_eq!(pipeline.size(), (640, 360));

        pipeline
            .render_frame(&mpv, render_ctx)
            .expect("render idle frame to swap chain");

        pipeline.make_current().unwrap();
        unsafe { (mpv.lib().mpv_render_context_free)(render_ctx) };
        drop(mpv);
        drop(pipeline);
    }
}
