/*!
 * [INPUT]: depends on nsh_core::prelude::module, serde, serde_json, log, libloading, crate::mpv_ffi, and crate::stream_proxy
 * [OUTPUT]: exports #[module] MpvRuntime (probe, prewarm_url) and internal cached NativeDllPaths / load_library_path helpers
 * [POS]: dynamic DLL discovery, startup warm-loader, and stream pre-warm entry for libmpv-2.dll, libEGL.dll, and libGLESv2.dll inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::env;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::thread;

use libloading::Library;
use nsh_core::prelude::*;
use serde::Serialize;

pub(crate) const MPV_DLL: &str = "libmpv-2.dll";
pub(crate) const EGL_DLL: &str = "libEGL.dll";
pub(crate) const GLES_DLL: &str = "libGLESv2.dll";

/// Relative candidate directories probed under the current working directory
/// and each of its ancestor directories, in priority order.
const WORKSPACE_REL_DIRS: &[&str] = &[
    "assets/native/windows",
    "build/windows/x64/runner/Release",
    "build/windows/x64/runner/Debug",
    "build/windows/x64/libmpv",
    "build/windows/x64/ANGLE",
];

/// Resolved absolute paths to the native video rendering DLLs.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub(crate) struct NativeDllPaths {
    pub mpv_path: Option<PathBuf>,
    pub egl_path: Option<PathBuf>,
    pub gles_path: Option<PathBuf>,
}

impl NativeDllPaths {
    /// Returns true when all three required DLLs were located on disk.
    pub(crate) fn is_complete(&self) -> bool {
        self.mpv_path.is_some() && self.egl_path.is_some() && self.gles_path.is_some()
    }

    /// Formats a human-readable diagnostic describing any missing DLLs.
    pub(crate) fn missing_error(&self) -> Option<String> {
        let mut missing = Vec::new();
        if self.mpv_path.is_none() {
            missing.push(MPV_DLL);
        }
        if self.egl_path.is_none() {
            missing.push(EGL_DLL);
        }
        if self.gles_path.is_none() {
            missing.push(GLES_DLL);
        }
        if missing.is_empty() {
            None
        } else {
            Some(format!(
                "Missing native video runtime DLL(s): {}. Place them beside the executable, set ODVP_NATIVE_DIR, or copy into assets/native/windows/.",
                missing.join(", ")
            ))
        }
    }
}

/// JSON payload returned by [`MpvRuntime::probe`].
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProbeReport {
    available: bool,
    mpv_path: Option<String>,
    egl_path: Option<String>,
    gles_path: Option<String>,
    error: Option<String>,
}

/// Native runtime diagnostics for libmpv + ANGLE DLL discovery.
#[module]
pub struct MpvRuntime;

#[module]
impl MpvRuntime {
    /// Probes for `libmpv-2.dll`, `libEGL.dll`, and `libGLESv2.dll` and returns
    /// a JSON report: `{ available, mpvPath?, eglPath?, glesPath?, error? }`.
    /// When all DLLs are present, kicks off async background warmup of `libmpv` and
    /// the local stream proxy so the first video open has zero DLL/socket cold start.
    pub fn probe() -> String {
        #[cfg(target_os = "android")]
        {
            return probe_android_report();
        }
        #[cfg(not(target_os = "android"))]
        {
            let paths = probe_dlls();
            if paths.is_complete()
                && let Some(mpv_path) = paths.mpv_path.clone()
            {
                warm_up_runtime_async(mpv_path);
            }
            let report = ProbeReport {
                available: paths.is_complete(),
                mpv_path: paths.mpv_path.as_ref().map(|p| p.to_string_lossy().into_owned()),
                egl_path: paths.egl_path.as_ref().map(|p| p.to_string_lossy().into_owned()),
                gles_path: paths.gles_path.as_ref().map(|p| p.to_string_lossy().into_owned()),
                error: paths.missing_error(),
            };
            serde_json::to_string(&report).unwrap_or_else(|_| {
                r#"{"available":false,"error":"Failed to serialize probe report"}"#.to_owned()
            })
        }
    }

    /// Pre-warms an HTTP(S) media download URL in the local Range prefetch proxy
    /// (head probe + MKV tail Cues + initial sliding window) off the UI thread.
    pub fn prewarm_url(url: String) {
        crate::stream_proxy::prewarm_stream_url(&url);
    }
}

#[cfg(target_os = "android")]
pub(crate) const ANDROID_MPV_SO: &str = "libmpv.so";

#[cfg(target_os = "android")]
fn probe_android_report() -> String {
    let available = unsafe { Library::new(ANDROID_MPV_SO) }.is_ok();
    if available {
        warm_up_runtime_async(PathBuf::from(ANDROID_MPV_SO));
    }
    let report = ProbeReport {
        available,
        mpv_path: available.then(|| ANDROID_MPV_SO.to_owned()),
        egl_path: Some("libEGL.so".to_owned()),
        gles_path: Some("libGLESv2.so".to_owned()),
        error: (!available).then(|| {
            "Missing Android libmpv.so in APK native libraries (arm64-v8a).".to_owned()
        }),
    };
    serde_json::to_string(&report).unwrap_or_else(|_| {
        r#"{"available":false,"error":"Failed to serialize probe report"}"#.to_owned()
    })
}

fn warm_up_runtime_async(mpv_path: PathBuf) {
    static WARMED: OnceLock<()> = OnceLock::new();
    WARMED.get_or_init(|| {
        let _ = thread::Builder::new()
            .name("odvp-runtime-warmup".to_owned())
            .spawn(move || {
                crate::stream_proxy::warm_start_proxy();
                let _ = crate::mpv_ffi::MpvLib::load_cached(&mpv_path);
            });
    });
}

/// Collects candidate search directories in strict priority order:
/// 1. Executable directory
/// 2. `ODVP_NATIVE_DIR` environment variable
/// 3. CWD + ancestors joined with [`WORKSPACE_REL_DIRS`]
/// 4. System `PATH`
pub(crate) fn collect_search_dirs() -> Vec<PathBuf> {
    let exe_dir = env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(Path::to_path_buf));
    let env_dir = env::var_os("ODVP_NATIVE_DIR")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from);
    let cwd = env::current_dir().ok();
    let path_dirs: Vec<PathBuf> = env::var_os("PATH")
        .map(|raw| env::split_paths(&raw).collect())
        .unwrap_or_default();

    build_search_dirs(exe_dir, env_dir, cwd, path_dirs)
}

fn build_search_dirs(
    exe_dir: Option<PathBuf>,
    env_dir: Option<PathBuf>,
    cwd: Option<PathBuf>,
    path_dirs: Vec<PathBuf>,
) -> Vec<PathBuf> {
    let mut dirs = Vec::new();
    let mut push_unique = |dir: PathBuf| {
        if !dir.as_os_str().is_empty() && !dirs.iter().any(|existing| existing == &dir) {
            dirs.push(dir);
        }
    };

    if let Some(dir) = exe_dir {
        push_unique(dir);
    }
    if let Some(dir) = env_dir {
        push_unique(dir);
    }
    if let Some(start) = cwd {
        for ancestor in start.ancestors() {
            for rel in WORKSPACE_REL_DIRS {
                push_unique(ancestor.join(rel));
            }
        }
    }
    for dir in path_dirs {
        push_unique(dir);
    }
    dirs
}

/// Probes the process environment and filesystem for the three required DLLs,
/// caching the resolved paths once all three DLLs are found.
pub(crate) fn probe_dlls() -> NativeDllPaths {
    static CACHED: OnceLock<NativeDllPaths> = OnceLock::new();
    if let Some(paths) = CACHED.get() {
        return paths.clone();
    }
    let dirs = collect_search_dirs();
    let found = probe_in_dirs(&dirs);
    if found.is_complete() {
        let _ = CACHED.set(found.clone());
    }
    found
}

fn probe_in_dirs(dirs: &[PathBuf]) -> NativeDllPaths {
    let find = |file_name: &str| -> Option<PathBuf> {
        dirs.iter()
            .map(|dir| dir.join(file_name))
            .find(|candidate| candidate.is_file())
    };
    let mpv_path = find(MPV_DLL);

    // Prefer a single directory containing both ANGLE DLLs to prevent ABI mismatches
    // from mixing e.g. a bundled libEGL.dll with a system PATH libGLESv2.dll.
    let colocated_angle = dirs.iter().find_map(|dir| {
        let egl = dir.join(EGL_DLL);
        let gles = dir.join(GLES_DLL);
        (egl.is_file() && gles.is_file()).then_some((egl, gles))
    });
    let (egl_path, gles_path) = match colocated_angle {
        Some((egl, gles)) => (Some(egl), Some(gles)),
        None => {
            let egl = find(EGL_DLL);
            let gles = find(GLES_DLL);
            if let (Some(e), Some(g)) = (&egl, &gles)
                && e.parent() != g.parent()
            {
                log::warn!(
                    "odvp-native: ANGLE DLLs resolved from different directories ('{}' vs '{}'); ABI mismatch possible",
                    e.display(),
                    g.display()
                );
            }
            (egl, gles)
        }
    };

    NativeDllPaths {
        mpv_path,
        egl_path,
        gles_path,
    }
}

/// Dynamically loads a DLL from `path`, allowing Windows to resolve sibling
/// dependencies (such as `libGLESv2.dll` / `d3dcompiler_47.dll`) from the DLL's
/// own directory first.
pub(crate) fn load_library_path(path: &Path) -> Result<Library, String> {
    #[cfg(target_os = "windows")]
    {
        use libloading::os::windows::{Library as WinLibrary, LOAD_WITH_ALTERED_SEARCH_PATH};
        // MSDN specifies LOAD_WITH_ALTERED_SEARCH_PATH is undefined for relative paths.
        let abs_path = std::path::absolute(path).unwrap_or_else(|_| path.to_path_buf());
        // SAFETY: Loading a native DLL specified by our verified absolute search path.
        let loaded =
            unsafe { WinLibrary::load_with_flags(&abs_path, LOAD_WITH_ALTERED_SEARCH_PATH) }
                .map(Library::from)
                .or_else(|_| unsafe { Library::new(&abs_path) });
        loaded.map_err(|err| format!("Failed to load '{}': {err}", abs_path.display()))
    }
    #[cfg(not(target_os = "windows"))]
    {
        // SAFETY: Loading a native shared library specified by `path`.
        unsafe { Library::new(path) }
            .map_err(|err| format!("Failed to load '{}': {err}", path.display()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn make_temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let name = format!("odvp_dll_loader_{label}_{nanos}");
        // Prefer Cargo's target directory so tests still pass when OS %TEMP% is restricted.
        let base = env::var_os("CARGO_TARGET_TMPDIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/tmp"));
        let dir = base.join(&name);
        if fs::create_dir_all(&dir).is_ok() {
            return dir;
        }
        let fallback = env::temp_dir().join(&name);
        fs::create_dir_all(&fallback).expect("create temp dir");
        fallback
    }

    #[test]
    fn priority_prefers_exe_then_env_then_workspace_then_path() {
        let root = make_temp_dir("priority");
        let exe_dir = root.join("exe");
        let env_dir = root.join("env");
        let ws_root = root.join("repo");
        let ws_cwd = ws_root.join("ext").join("odvp-native");
        let ws_release = ws_root.join("build/windows/x64/runner/Release");
        let path_dir = root.join("sys_path");

        for d in [&exe_dir, &env_dir, &ws_cwd, &ws_release, &path_dir] {
            fs::create_dir_all(d).unwrap();
        }
        // Put libmpv-2.dll in exe and ws_release; exe must win.
        fs::write(exe_dir.join(MPV_DLL), b"exe").unwrap();
        fs::write(ws_release.join(MPV_DLL), b"ws").unwrap();
        // Put lone libEGL.dll in env, and a co-located ANGLE pair in ws_release + path;
        // co-located pair in ws_release must win over split env+path.
        fs::write(env_dir.join(EGL_DLL), b"env").unwrap();
        fs::write(ws_release.join(EGL_DLL), b"ws").unwrap();
        fs::write(ws_release.join(GLES_DLL), b"ws").unwrap();
        fs::write(path_dir.join(EGL_DLL), b"path").unwrap();
        fs::write(path_dir.join(GLES_DLL), b"path").unwrap();

        let dirs = build_search_dirs(
            Some(exe_dir.clone()),
            Some(env_dir.clone()),
            Some(ws_cwd),
            vec![path_dir],
        );
        let found = probe_in_dirs(&dirs);
        assert!(found.is_complete());
        assert_eq!(found.mpv_path, Some(exe_dir.join(MPV_DLL)));
        assert_eq!(found.egl_path, Some(ws_release.join(EGL_DLL)));
        assert_eq!(found.gles_path, Some(ws_release.join(GLES_DLL)));

        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn missing_report_lists_absent_dlls() {
        let paths = NativeDllPaths {
            mpv_path: Some(PathBuf::from("C:/mpv/libmpv-2.dll")),
            egl_path: None,
            gles_path: None,
        };
        assert!(!paths.is_complete());
        let err = paths.missing_error().expect("should report missing DLLs");
        assert!(err.contains(EGL_DLL));
        assert!(err.contains(GLES_DLL));
        assert!(!err.contains(MPV_DLL));
    }

    #[test]
    fn runtime_probe_returns_valid_json() {
        let json = MpvRuntime::probe();
        let parsed: serde_json::Value =
            serde_json::from_str(&json).expect("probe() must return valid JSON");
        assert!(parsed.get("available").and_then(|v| v.as_bool()).is_some());
    }
}
