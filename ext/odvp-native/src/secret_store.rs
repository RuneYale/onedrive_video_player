/*!
 * [INPUT]: depends on nsh_core::prelude::module, base64, log, and libloading for crypt32.dll / kernel32.dll DPAPI symbols
 * [OUTPUT]: exports #[module] SecretStore with protect(plaintext) and unprotect(ciphertext)
 * [POS]: Windows DPAPI credential protection module inside ext/odvp-native, consumed by src/services/nativeBridge.ts and wire-compatible with standard Base64 DPAPI blobs
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use nsh_core::prelude::*;

/// Windows DPAPI credential protector exposed to TSX via `odvp-native`.
///
/// Encrypts and decrypts UTF-8 strings using the current Windows user's DPAPI
/// key (`CryptProtectData` / `CryptUnprotectData` with `CRYPTPROTECT_UI_FORBIDDEN`),
/// returning standard Base64 ciphertext identical in format to the Flutter runner.
#[module]
pub struct SecretStore;

#[module]
impl SecretStore {
    /// Encrypts `plaintext` with Windows DPAPI (current user scope) and encodes
    /// the resulting blob as standard Base64. Returns `None` on failure or on
    /// non-Windows targets.
    pub fn protect(plaintext: String) -> Option<String> {
        #[cfg(target_os = "windows")]
        {
            win::protect_str(&plaintext)
        }
        #[cfg(target_os = "android")]
        {
            android::protect_str(&plaintext)
        }
        #[cfg(not(any(target_os = "windows", target_os = "android")))]
        {
            let _ = plaintext;
            None
        }
    }

    /// Decodes standard Base64 `ciphertext`, decrypts it with Windows DPAPI or
    /// Android Keystore AES-GCM, and returns the UTF-8 plaintext. Returns `None`
    /// on corrupt input, wrong user/device, or unsupported targets.
    pub fn unprotect(ciphertext: String) -> Option<String> {
        #[cfg(target_os = "windows")]
        {
            win::unprotect_str(&ciphertext)
        }
        #[cfg(target_os = "android")]
        {
            android::unprotect_str(&ciphertext)
        }
        #[cfg(not(any(target_os = "windows", target_os = "android")))]
        {
            let _ = ciphertext;
            None
        }
    }
}

#[cfg(target_os = "windows")]
mod win {
    use std::ffi::c_void;
    use std::ptr;
    use std::sync::OnceLock;

    use base64::Engine;
    use base64::engine::general_purpose::STANDARD;
    use libloading::Library;

    const CRYPTPROTECT_UI_FORBIDDEN: u32 = 0x1;

    #[repr(C)]
    struct DataBlob {
        cb_data: u32,
        pb_data: *mut u8,
    }

    type CryptProtectDataFn = unsafe extern "system" fn(
        p_data_in: *const DataBlob,
        sz_data_descr: *const u16,
        p_optional_entropy: *const DataBlob,
        pv_reserved: *mut c_void,
        p_prompt_struct: *mut c_void,
        dw_flags: u32,
        p_data_out: *mut DataBlob,
    ) -> i32;

    type CryptUnprotectDataFn = unsafe extern "system" fn(
        p_data_in: *const DataBlob,
        ppsz_data_descr: *mut *mut u16,
        p_optional_entropy: *const DataBlob,
        pv_reserved: *mut c_void,
        p_prompt_struct: *mut c_void,
        dw_flags: u32,
        p_data_out: *mut DataBlob,
    ) -> i32;

    type LocalFreeFn = unsafe extern "system" fn(h_mem: *mut c_void) -> *mut c_void;
    type GetLastErrorFn = unsafe extern "system" fn() -> u32;

    struct DpapiFns {
        _crypt32: Library,
        _kernel32: Library,
        crypt_protect_data: CryptProtectDataFn,
        crypt_unprotect_data: CryptUnprotectDataFn,
        local_free: LocalFreeFn,
        get_last_error: GetLastErrorFn,
    }

    // SAFETY: Loaded DLL handles and resolved Win32 function pointers are process-global and thread-safe.
    unsafe impl Send for DpapiFns {}
    unsafe impl Sync for DpapiFns {}

    fn dpapi() -> Option<&'static DpapiFns> {
        static FNS: OnceLock<Option<DpapiFns>> = OnceLock::new();
        FNS.get_or_init(|| unsafe {
            let crypt32 = match Library::new("crypt32.dll") {
                Ok(lib) => lib,
                Err(err) => {
                    log::warn!("odvp-native: failed to load crypt32.dll: {err}");
                    return None;
                }
            };
            let kernel32 = match Library::new("kernel32.dll") {
                Ok(lib) => lib,
                Err(err) => {
                    log::warn!("odvp-native: failed to load kernel32.dll: {err}");
                    return None;
                }
            };
            let crypt_protect_data = *crypt32
                .get::<CryptProtectDataFn>(b"CryptProtectData\0")
                .ok()?;
            let crypt_unprotect_data = *crypt32
                .get::<CryptUnprotectDataFn>(b"CryptUnprotectData\0")
                .ok()?;
            let local_free = *kernel32.get::<LocalFreeFn>(b"LocalFree\0").ok()?;
            let get_last_error = *kernel32.get::<GetLastErrorFn>(b"GetLastError\0").ok()?;
            Some(DpapiFns {
                _crypt32: crypt32,
                _kernel32: kernel32,
                crypt_protect_data,
                crypt_unprotect_data,
                local_free,
                get_last_error,
            })
        })
        .as_ref()
    }

    /// RAII guard ensuring DPAPI-allocated output memory is optionally zeroized
    /// and always released with `LocalFree`.
    struct LocalMemGuard {
        ptr: *mut u8,
        zero_len: usize,
        local_free: LocalFreeFn,
    }

    impl Drop for LocalMemGuard {
        fn drop(&mut self) {
            if !self.ptr.is_null() {
                unsafe {
                    for i in 0..self.zero_len {
                        ptr::write_volatile(self.ptr.add(i), 0);
                    }
                    // SAFETY: Pointer was allocated by CryptProtectData / CryptUnprotectData.
                    (self.local_free)(self.ptr.cast());
                }
            }
        }
    }

    pub(super) fn protect_str(plaintext: &str) -> Option<String> {
        let fns = dpapi()?;
        let bytes = plaintext.as_bytes();
        let cb_data = u32::try_from(bytes.len()).ok()?;
        let in_blob = DataBlob {
            cb_data,
            pb_data: bytes.as_ptr() as *mut u8,
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };

        // SAFETY: `in_blob` points to valid memory for `cb_data` bytes; `out_blob` is writable.
        let ok = unsafe {
            (fns.crypt_protect_data)(
                &in_blob,
                ptr::null(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        let _guard = LocalMemGuard {
            ptr: out_blob.pb_data,
            zero_len: 0,
            local_free: fns.local_free,
        };
        if ok == 0 {
            let code = unsafe { (fns.get_last_error)() };
            log::warn!("odvp-native: CryptProtectData failed (Win32 error 0x{code:08X})");
            return None;
        }
        let protected = if out_blob.cb_data == 0 {
            &[][..]
        } else if out_blob.pb_data.is_null() {
            return None;
        } else {
            // SAFETY: DPAPI succeeded and returned `cb_data` valid bytes in `pb_data`.
            unsafe { std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize) }
        };
        Some(STANDARD.encode(protected))
    }

    pub(super) fn unprotect_str(ciphertext: &str) -> Option<String> {
        if ciphertext.is_empty() {
            return None;
        }
        let fns = dpapi()?;
        let encrypted = STANDARD.decode(ciphertext).ok()?;
        let cb_data = u32::try_from(encrypted.len()).ok()?;
        let in_blob = DataBlob {
            cb_data,
            pb_data: encrypted.as_ptr() as *mut u8,
        };
        let mut out_blob = DataBlob {
            cb_data: 0,
            pb_data: ptr::null_mut(),
        };

        // SAFETY: `in_blob` points to decoded ciphertext; `out_blob` receives DPAPI plaintext buffer.
        let ok = unsafe {
            (fns.crypt_unprotect_data)(
                &in_blob,
                ptr::null_mut(),
                ptr::null(),
                ptr::null_mut(),
                ptr::null_mut(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out_blob,
            )
        };
        let _guard = LocalMemGuard {
            ptr: out_blob.pb_data,
            zero_len: if ok != 0 { out_blob.cb_data as usize } else { 0 },
            local_free: fns.local_free,
        };
        if ok == 0 {
            let code = unsafe { (fns.get_last_error)() };
            log::warn!("odvp-native: CryptUnprotectData failed (Win32 error 0x{code:08X})");
            return None;
        }
        let plain_bytes = if out_blob.cb_data == 0 {
            Vec::new()
        } else if out_blob.pb_data.is_null() {
            return None;
        } else {
            // SAFETY: DPAPI succeeded and returned `cb_data` valid bytes in `pb_data`.
            unsafe {
                std::slice::from_raw_parts(out_blob.pb_data, out_blob.cb_data as usize).to_vec()
            }
        };
        String::from_utf8(plain_bytes).ok()
    }
}

#[cfg(target_os = "android")]
mod android {
    use base64::Engine;
    use base64::engine::general_purpose::STANDARD;
    use jni::JNIEnv;
    use jni::JavaVM;
    use jni::objects::{JByteArray, JObject, JValue};

    const KEYSTORE_PROVIDER: &str = "AndroidKeyStore";
    const KEY_ALIAS: &str = "com.odvp.player.token_key";
    const CIPHER_TRANSFORMATION: &str = "AES/GCM/NoPadding";
    const GCM_IV_LEN: usize = 12;
    const GCM_TAG_BITS: i32 = 128;
    const ENCRYPT_MODE: i32 = 1;
    const DECRYPT_MODE: i32 = 2;
    const PURPOSE_ENCRYPT_DECRYPT: i32 = 3; // PURPOSE_ENCRYPT (1) | PURPOSE_DECRYPT (2)

    fn with_jni<R>(f: impl FnOnce(&mut JNIEnv<'_>) -> jni::errors::Result<R>) -> Option<R> {
        let vm_ptr = ndk_context::android_context().vm();
        if vm_ptr.is_null() {
            return None;
        }
        // SAFETY: NSH initializes ndk_context once with a live JavaVM pointer.
        let vm = unsafe { JavaVM::from_raw(vm_ptr.cast()) }.ok()?;
        let mut env = vm.attach_current_thread().ok()?;
        let res = env.with_local_frame(32, f);
        if res.is_err() {
            let _ = env.exception_clear();
        }
        res.ok()
    }

    fn get_or_create_key<'local>(env: &mut JNIEnv<'local>) -> jni::errors::Result<JObject<'local>> {
        let provider = env.new_string(KEYSTORE_PROVIDER)?;
        let alias = env.new_string(KEY_ALIAS)?;

        let ks = env
            .call_static_method(
                "java/security/KeyStore",
                "getInstance",
                "(Ljava/lang/String;)Ljava/security/KeyStore;",
                &[JValue::Object(&provider)],
            )?
            .l()?;
        env.call_method(
            &ks,
            "load",
            "(Ljava/security/KeyStore$LoadStoreParameter;)V",
            &[JValue::Object(&JObject::null())],
        )?;

        let existing = env
            .call_method(
                &ks,
                "getKey",
                "(Ljava/lang/String;[C)Ljava/security/Key;",
                &[JValue::Object(&alias), JValue::Object(&JObject::null())],
            )?
            .l()?;
        if !existing.is_null() {
            return Ok(existing);
        }

        // Generate a hardware-backed AES-256-GCM key inside AndroidKeyStore.
        let alg = env.new_string("AES")?;
        let kg = env
            .call_static_method(
                "javax/crypto/KeyGenerator",
                "getInstance",
                "(Ljava/lang/String;Ljava/lang/String;)Ljavax/crypto/KeyGenerator;",
                &[JValue::Object(&alg), JValue::Object(&provider)],
            )?
            .l()?;

        let builder = env.new_object(
            "android/security/keystore/KeyGenParameterSpec$Builder",
            "(Ljava/lang/String;I)V",
            &[JValue::Object(&alias), JValue::Int(PURPOSE_ENCRYPT_DECRYPT)],
        )?;

        let block_modes = env.new_object_array(1, "java/lang/String", JObject::null())?;
        let gcm_str = env.new_string("GCM")?;
        env.set_object_array_element(&block_modes, 0, &gcm_str)?;
        let builder = env
            .call_method(
                &builder,
                "setBlockModes",
                "([Ljava/lang/String;)Landroid/security/keystore/KeyGenParameterSpec$Builder;",
                &[JValue::Object(&block_modes)],
            )?
            .l()?;

        let paddings = env.new_object_array(1, "java/lang/String", JObject::null())?;
        let no_pad = env.new_string("NoPadding")?;
        env.set_object_array_element(&paddings, 0, &no_pad)?;
        let builder = env
            .call_method(
                &builder,
                "setEncryptionPaddings",
                "([Ljava/lang/String;)Landroid/security/keystore/KeyGenParameterSpec$Builder;",
                &[JValue::Object(&paddings)],
            )?
            .l()?;

        let builder = env
            .call_method(
                &builder,
                "setKeySize",
                "(I)Landroid/security/keystore/KeyGenParameterSpec$Builder;",
                &[JValue::Int(256)],
            )?
            .l()?;

        let spec = env
            .call_method(
                &builder,
                "build",
                "()Landroid/security/keystore/KeyGenParameterSpec;",
                &[],
            )?
            .l()?;

        env.call_method(
            &kg,
            "init",
            "(Ljava/security/spec/AlgorithmParameterSpec;)V",
            &[JValue::Object(&spec)],
        )?;

        env.call_method(&kg, "generateKey", "()Ljavax/crypto/SecretKey;", &[])?
            .l()
    }

    pub(crate) fn protect_str(plaintext: &str) -> Option<String> {
        with_jni(|env| {
            let key = get_or_create_key(env)?;
            let transform = env.new_string(CIPHER_TRANSFORMATION)?;
            let cipher = env
                .call_static_method(
                    "javax/crypto/Cipher",
                    "getInstance",
                    "(Ljava/lang/String;)Ljavax/crypto/Cipher;",
                    &[JValue::Object(&transform)],
                )?
                .l()?;
            env.call_method(
                &cipher,
                "init",
                "(ILjava/security/Key;)V",
                &[JValue::Int(ENCRYPT_MODE), JValue::Object(&key)],
            )?;

            let input_arr = env.byte_array_from_slice(plaintext.as_bytes())?;
            let cipher_arr = env
                .call_method(&cipher, "doFinal", "([B)[B", &[JValue::Object(&input_arr)])?
                .l()?;
            let iv_arr = env.call_method(&cipher, "getIV", "()[B", &[])?.l()?;

            let iv = env.convert_byte_array(JByteArray::from(iv_arr))?;
            let encrypted = env.convert_byte_array(JByteArray::from(cipher_arr))?;
            if iv.len() != GCM_IV_LEN {
                return Ok(None);
            }
            let mut blob = Vec::with_capacity(iv.len() + encrypted.len());
            blob.extend_from_slice(&iv);
            blob.extend_from_slice(&encrypted);
            Ok(Some(STANDARD.encode(blob)))
        })
        .flatten()
    }

    pub(crate) fn unprotect_str(ciphertext: &str) -> Option<String> {
        if ciphertext.is_empty() {
            return None;
        }
        let decoded = STANDARD.decode(ciphertext.trim()).ok()?;
        if decoded.len() <= GCM_IV_LEN {
            return None;
        }
        let (iv_bytes, cipher_bytes) = decoded.split_at(GCM_IV_LEN);

        with_jni(|env| {
            let key = get_or_create_key(env)?;
            let transform = env.new_string(CIPHER_TRANSFORMATION)?;
            let cipher = env
                .call_static_method(
                    "javax/crypto/Cipher",
                    "getInstance",
                    "(Ljava/lang/String;)Ljavax/crypto/Cipher;",
                    &[JValue::Object(&transform)],
                )?
                .l()?;

            let iv_arr = env.byte_array_from_slice(iv_bytes)?;
            let gcm_spec = env.new_object(
                "javax/crypto/spec/GCMParameterSpec",
                "(I[B)V",
                &[JValue::Int(GCM_TAG_BITS), JValue::Object(&iv_arr)],
            )?;
            env.call_method(
                &cipher,
                "init",
                "(ILjava/security/Key;Ljava/security/spec/AlgorithmParameterSpec;)V",
                &[
                    JValue::Int(DECRYPT_MODE),
                    JValue::Object(&key),
                    JValue::Object(&gcm_spec),
                ],
            )?;

            let input_arr = env.byte_array_from_slice(cipher_bytes)?;
            let plain_arr = env
                .call_method(&cipher, "doFinal", "([B)[B", &[JValue::Object(&input_arr)])?
                .l()?;
            let plain_bytes = env.convert_byte_array(JByteArray::from(plain_arr))?;
            Ok(String::from_utf8(plain_bytes).ok())
        })
        .flatten()
    }
}

#[cfg(all(test, target_os = "windows"))]
mod tests {
    use super::SecretStore;

    #[test]
    fn dpapi_roundtrip_ascii_and_unicode() {
        let samples = [
            "",
            "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.refresh-token-sample",
            "中文密钥-🔐-OneDrive-Video-Player",
        ];
        for sample in samples {
            let encrypted = SecretStore::protect(sample.to_owned())
                .expect("DPAPI protect should succeed on Windows");
            assert!(!encrypted.is_empty());
            assert_ne!(encrypted, sample);
            let decrypted = SecretStore::unprotect(encrypted)
                .expect("DPAPI unprotect should recover original plaintext");
            assert_eq!(decrypted, sample);
        }
    }

    #[test]
    fn dpapi_rejects_corrupt_and_empty_ciphertext() {
        assert_eq!(SecretStore::unprotect(String::new()), None);
        assert_eq!(SecretStore::unprotect("not-valid-base64!!!".to_owned()), None);
        assert_eq!(SecretStore::unprotect("SGVsbG8gd29ybGQ=".to_owned()), None);
    }
}
