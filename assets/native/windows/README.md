# Windows Native Video Runtime DLLs

Place the x64 Windows runtime binaries required by `ext/odvp-native` in this directory (gitignored):

- `libmpv-2.dll` (libmpv 2.x x64 build)
- `libEGL.dll` (ANGLE EGL x64)
- `libGLESv2.dll` (ANGLE GLESv2 x64)

At runtime, `odvp-native` probes directories in priority order: executable directory → `ODVP_NATIVE_DIR` → `assets/native/windows/` → system `PATH`.
