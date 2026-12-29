# ext/odvp-native/
> L2 | Parent: ../../GEMINI.md

Member list
Cargo.toml: Crate manifest for `odvp-native` depending on `nsh-core`, `nsh-base`, `nsh-platform-windows` (re-exporting `windows` 0.62), `libloading`, `base64`, `serde`, `serde_json`, `log`, `ureq` (`platform-verifier`, `socks-proxy`).
src/lib.rs: Crate root exporting `#[native_module("odvp-native")]` (`SecretStore`, `MpvRuntime`) and `#[native_components(windows)]` (`"com.odvp.mpv_video"`).
src/secret_store.rs: `#[module] SecretStore` invoking `crypt32.dll` DPAPI (`CryptProtectData`/`CryptUnprotectData`, `CRYPTPROTECT_UI_FORBIDDEN`) and `kernel32.dll` `LocalFree`/`GetLastError`, zeroizing decrypted buffers before free.
src/dll_loader.rs: Cached priority DLL discovery for `libmpv-2.dll`, `libEGL.dll`, `libGLESv2.dll` (exe dir -> `ODVP_NATIVE_DIR` -> workspace ancestors -> `PATH`) with co-located ANGLE pair preference, absolutized altered-search-path loading, async startup warmup, and `#[module] MpvRuntime` (`probe()`, `prewarm_url()`).
src/mpv_ffi.rs: Dynamic `libmpv-2.dll` FFI table (21 symbols) with process-global `MpvLib::load_cached()`, `#[repr(C)]` ABI structs, `MpvClient`, and deadlock-free `MpvWakeup`.
src/egl_ffi.rs: Dynamic `libEGL.dll` / `libGLESv2.dll` symbol table, ANGLE extension resolution (`eglCreateDeviceANGLE`, `eglGetPlatformDisplayEXT`), and `mpv_get_proc_address` trampoline.
src/angle_dcomp.rs: Plan B zero-copy GPU pipeline creating an independent multithread-protected `ID3D11Device`, triple-buffered `IDXGISwapChain1` (`CreateSwapChainForComposition`, `BGRA8_UNORM`, `FLIP_SEQUENTIAL`), ANGLE `EGLDevice`/`EGLDisplay`/`EGLContext` (ES 3.0 -> ES 2.0 fallback), shared D3D11 `EGLSurface`, zero-redundant-makeCurrent frame render/copy/present/report_swap, ANGLE-safe resize, and `DXGI_ERROR_DEVICE_REMOVED` error typing.
src/subtitle_style.rs: Pure `SubtitleStyle` JSON to libmpv subtitle property mapper (`sub-font-size`, `sub-bold`, `sub-color`, `sub-back-color`, `sub-border-style`, `sub-border-size`, `sub-border-color`) supporting `#AARRGGBB`, ARGB integers, `#RGB`/`#RRGGBB`, and finite CSS `rgb()`/`rgba()`.
src/proxy_net.rs: Pooled keep-alive `ureq` HTTP agent (`max_idle_connections_per_host`), Windows registry/env system proxy detection, `rustls` PlatformVerifier TLS, single-RTT 256 KiB head probe capturing resolved redirect URL, and HTTP Range/Retry-After parsers.
src/stream_proxy.rs: Local `127.0.0.1` HTTP/1.1 Keep-Alive multi-connection (10-worker, 2 MiB chunk, 96 MiB read-ahead, 192 MiB LRU cap) Range prefetch proxy with 0ms head-bytes fast path, `seek_gen` stale-fetch cancellation, MKV tail Cues warming, and background URL pre-warming (`prewarm_stream_url()`).
src/mpv_events.rs: `PlaybackSnapshot`, async command tags (`CMD_LOADFILE`, `CMD_SEEK`, `CMD_SUB_ADD`, `CMD_STOP`), libmpv property observation, deduplicated event translation (`load`, `progress`, `state`, `tracks`, `buffer`, `end`, `error`, `MPV_EVENT_COMMAND_REPLY`), and JSON emitters used by `mpv_worker.rs`.
src/mpv_worker.rs: Dedicated background render/event thread owning `MpvClient`, `mpv_render_context`, `AngleDcompPipeline`, and `StreamProxyHandle`, tuned for low-latency probing/seeking (`cache-pause-wait=0.5`, `hr-seek`), atomic resizes with paused-frame `force_redraw`, device-lost recovery, and leak-free teardown.
src/mpv_component.rs: `nsh_platform_windows::NativeComponent` (`"com.odvp.mpv_video"`) managing DirectComposition `outer`/`inner` visuals, non-blocking `placed()` atomic size signaling, TSX prop/command forwarding, and ordered shutdown.

[PROTOCOL]: Update this header on change, then check GEMINI.md
