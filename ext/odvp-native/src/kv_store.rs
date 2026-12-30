/*!
 * [INPUT]: depends on nsh_core::prelude::module, nsh_core::data_dir, serde_json, std::fs, and std::sync::{Mutex, OnceLock}
 * [OUTPUT]: exports #[module] KvStore with get_item(key), set_item(key, value), and remove_item(key)
 * [POS]: atomic Windows-safe key-value persistence module inside ext/odvp-native; bypasses nsh-engine 0.11.1 FileStorage rename-while-open os error 5 bug and migrates legacy storage.json automatically
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::collections::BTreeMap;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::Duration;

use nsh_core::prelude::*;

const KV_FILE_NAME: &str = "kv_store.json";
const LEGACY_STORAGE_FILE_NAME: &str = "storage.json";
const RENAME_RETRY_DELAYS_MS: [u64; 4] = [20, 50, 100, 200];

#[module]
pub struct KvStore;

#[module]
impl KvStore {
    pub fn get_item(key: String) -> Option<String> {
        let mut engine = global_engine().lock().unwrap_or_else(|e| e.into_inner());
        engine.get(&key)
    }

    pub fn set_item(key: String, value: String) -> bool {
        let mut engine = global_engine().lock().unwrap_or_else(|e| e.into_inner());
        match engine.set(key, value) {
            Ok(()) => true,
            Err(err) => {
                log::error!("odvp-native KvStore set_item failed: {err}");
                false
            }
        }
    }

    pub fn remove_item(key: String) -> bool {
        let mut engine = global_engine().lock().unwrap_or_else(|e| e.into_inner());
        match engine.remove(&key) {
            Ok(()) => true,
            Err(err) => {
                log::error!("odvp-native KvStore remove_item failed: {err}");
                false
            }
        }
    }
}

fn global_engine() -> &'static Mutex<KvEngine> {
    static ENGINE: OnceLock<Mutex<KvEngine>> = OnceLock::new();
    ENGINE.get_or_init(|| Mutex::new(KvEngine::open(resolve_store_dir())))
}

fn resolve_store_dir() -> PathBuf {
    if let Some(dir) = nsh_core::data_dir() {
        return dir;
    }
    if let Some(appdata) = std::env::var_os("APPDATA").filter(|v| !v.is_empty()) {
        return PathBuf::from(appdata).join("com.odvp.player");
    }
    std::env::temp_dir().join("com.odvp.player")
}

struct KvEngine {
    path: PathBuf,
    entries: BTreeMap<String, String>,
}

impl KvEngine {
    fn open(dir: PathBuf) -> Self {
        let path = dir.join(KV_FILE_NAME);
        let entries = load_entries_or_migrate(&dir, &path);
        Self { path, entries }
    }

    fn get(&mut self, key: &str) -> Option<String> {
        self.entries.get(key).cloned()
    }

    fn set(&mut self, key: String, value: String) -> std::io::Result<()> {
        if self.entries.get(&key).map(String::as_str) == Some(value.as_str()) {
            return Ok(());
        }
        self.entries.insert(key, value);
        write_atomic(&self.path, &self.entries)
    }

    fn remove(&mut self, key: &str) -> std::io::Result<()> {
        if self.entries.remove(key).is_none() {
            return Ok(());
        }
        write_atomic(&self.path, &self.entries)
    }
}

fn load_entries_or_migrate(dir: &Path, path: &Path) -> BTreeMap<String, String> {
    if let Ok(bytes) = fs::read(path)
        && let Ok(parsed) = serde_json::from_slice::<BTreeMap<String, String>>(&bytes)
    {
        return parsed;
    }
    let legacy_path = dir.join(LEGACY_STORAGE_FILE_NAME);
    if let Ok(bytes) = fs::read(&legacy_path)
        && let Ok(parsed) = serde_json::from_slice::<BTreeMap<String, String>>(&bytes)
    {
        let _ = write_atomic(path, &parsed);
        return parsed;
    }
    BTreeMap::new()
}

/// Writes `entries` to a temp file, explicitly closes the handle BEFORE renaming
/// (required on Windows NTFS to avoid `os error 5` when replacing an existing file),
/// and retries briefly if an external AV/indexer holds a transient read handle.
fn write_atomic(path: &Path, entries: &BTreeMap<String, String>) -> std::io::Result<()> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let tmp = path.with_extension("json.tmp");
    let bytes = serde_json::to_vec(entries)?;
    {
        let mut file = File::create(&tmp)?;
        file.write_all(&bytes)?;
        file.sync_all()?;
    }

    for (idx, delay_ms) in RENAME_RETRY_DELAYS_MS.iter().enumerate() {
        match fs::rename(&tmp, path) {
            Ok(()) => return Ok(()),
            Err(err) if idx < RENAME_RETRY_DELAYS_MS.len() - 1 => {
                let kind = err.kind();
                if kind == std::io::ErrorKind::PermissionDenied
                    || matches!(err.raw_os_error(), Some(5 | 32))
                {
                    thread::sleep(Duration::from_millis(*delay_ms));
                    continue;
                }
                return Err(err);
            }
            Err(err) => return Err(err),
        }
    }
    fs::rename(&tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn unique_temp_dir(tag: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!(
            "odvp_kv_test_{tag}_{}_{}",
            std::process::id(),
            nanos
        ))
    }

    #[test]
    fn kv_engine_persists_overwrites_and_removes_on_real_filesystem() {
        let dir = unique_temp_dir("roundtrip");
        let mut engine = KvEngine::open(dir.clone());
        assert_eq!(engine.get("k1"), None);

        engine.set("k1".into(), "v1".into()).expect("first write");
        engine.set("k1".into(), "v2".into()).expect("overwrite existing file");
        engine.set("k2".into(), "中文值".into()).expect("unicode write");
        engine.remove("k1").expect("remove key");

        let mut reopened = KvEngine::open(dir.clone());
        assert_eq!(reopened.get("k1"), None);
        assert_eq!(reopened.get("k2").as_deref(), Some("中文值"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn kv_engine_migrates_legacy_storage_json_automatically() {
        let dir = unique_temp_dir("migrate");
        fs::create_dir_all(&dir).expect("create temp dir");
        fs::write(
            dir.join(LEGACY_STORAGE_FILE_NAME),
            r#"{"odvp_locale_v1":"zh-CN","odvp_folder":"root"}"#,
        )
        .expect("seed legacy storage.json");

        let mut engine = KvEngine::open(dir.clone());
        assert_eq!(engine.get("odvp_locale_v1").as_deref(), Some("zh-CN"));
        assert_eq!(engine.get("odvp_folder").as_deref(), Some("root"));
        assert!(dir.join(KV_FILE_NAME).exists());

        let _ = fs::remove_dir_all(&dir);
    }
}
