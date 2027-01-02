/*!
 * [INPUT]: depends on nsh_core, nsh_platform_windows (Windows), and internal submodules kv_store, secret_store, dll_loader, mpv_ffi, egl_ffi, angle_dcomp, subtitle_style, subtitle_assets, proxy_net, stream_proxy, mpv_events, mpv_worker, mpv_component
 * [OUTPUT]: exports #[native_module("odvp-native")] (SecretStore, MpvRuntime, KvStore) and #[native_components(windows)] ("com.odvp.mpv_video")
 * [POS]: root entry of ext/odvp-native Rust extension bridging Windows DPAPI and DirectComposition + ANGLE + libmpv zero-copy video rendering to TSX
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

#[cfg(target_os = "android")]
mod android_mpv;
#[cfg(target_os = "windows")]
mod angle_dcomp;
#[cfg(test)]
mod arch_guards;
mod dll_loader;
#[cfg(target_os = "windows")]
mod egl_ffi;
mod kv_store;
mod mpv_component;
mod mpv_events;
mod mpv_ffi;
#[cfg(target_os = "windows")]
mod mpv_worker;
mod proxy_net;
mod secret_store;
mod stream_proxy;
mod subtitle_assets;
mod subtitle_style;

use nsh_core::prelude::*;

pub use dll_loader::MpvRuntime;
pub use kv_store::KvStore;
pub use mpv_component::MPV_VIDEO_COMPONENT_NAME;
pub use secret_store::SecretStore;

#[native_module("odvp-native")]
fn native(registry: &mut Registry) {
    registry
        .module::<SecretStore>()
        .module::<MpvRuntime>()
        .module::<KvStore>();
}

#[native_components(windows)]
fn windows_components(components: &nsh_platform_windows::Components) {
    mpv_component::register_windows_components(components);
}

#[native_components(android)]
fn android_components(components: &nsh_android::Components) {
    android_mpv::register_android_components(components);
}
