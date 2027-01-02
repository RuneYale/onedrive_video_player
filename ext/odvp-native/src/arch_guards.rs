/*!
 * [INPUT]: depends on std::fs, std::path::{Path, PathBuf}, and CARGO_MANIFEST_DIR
 * [OUTPUT]: executable architectural invariant tests replacing prose rules in GEMINI.md
 * [POS]: compile-time #[cfg(test)] architectural guard suite in ext/odvp-native/src/, executed on cargo test, nsh test, and CI
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::fs;
use std::path::{Path, PathBuf};

fn repo_root() -> PathBuf {
    // Prefer runtime cwd walk (works cleanly with shared CARGO_TARGET_DIR across worktrees)
    // and fall back to compile-time CARGO_MANIFEST_DIR.
    if let Ok(cwd) = std::env::current_dir() {
        for ancestor in cwd.ancestors() {
            if ancestor.join("nsh.json").is_file() && ancestor.join("App.tsx").is_file() {
                return ancestor.to_path_buf();
            }
        }
    }
    Path::new(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .and_then(Path::parent)
        .expect("ext/odvp-native must live two levels under repo root")
        .to_path_buf()
}

fn collect_ts_files(dir: &Path, out: &mut Vec<PathBuf>) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_ts_files(&path, out);
        } else if matches!(
            path.extension().and_then(|e| e.to_str()),
            Some("ts" | "tsx")
        ) {
            out.push(path);
        }
    }
}

fn all_app_ts_files() -> Vec<PathBuf> {
    let root = repo_root();
    let mut files = vec![root.join("App.tsx")];
    collect_ts_files(&root.join("src"), &mut files);
    files
}

fn rel_path(path: &Path) -> String {
    let root = repo_root();
    path.strip_prefix(&root)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

#[test]
fn guard_no_backdrop_filter_over_directcomposition_video() {
    let root = repo_root();
    let mut targets = vec![root.join("src/pages/PlayerPage.tsx")];
    collect_ts_files(&root.join("src/player"), &mut targets);

    let mut violations = Vec::new();
    for path in targets {
        let content = fs::read_to_string(&path).expect("read player file");
        for (idx, line) in content.lines().enumerate() {
            let trimmed = line.trim();
            if trimmed.starts_with("//") || trimmed.starts_with('*') {
                continue;
            }
            if line.contains("backdropFilter") {
                violations.push(format!("{}:{}", rel_path(&path), idx + 1));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "backdropFilter is forbidden over DirectComposition video surfaces: {violations:?}"
    );
}

#[test]
fn guard_all_storage_mutations_route_through_storage_adapter() {
    let mut violations = Vec::new();
    for path in all_app_ts_files() {
        let rel = rel_path(&path);
        if rel == "src/services/storageAdapter.ts" {
            continue;
        }
        let content = fs::read_to_string(&path).expect("read ts file");
        for (idx, line) in content.lines().enumerate() {
            let trimmed = line.trim();
            if trimmed.starts_with("//") || trimmed.starts_with('*') {
                continue;
            }
            if line.contains("Storage.setItem") || line.contains("Storage.removeItem") {
                violations.push(format!("{rel}:{}", idx + 1));
            }
            if line.contains("restoreBounds={") && !line.contains("restoreBounds={false}") {
                violations.push(format!("{rel}:{} (restoreBounds writes to NSH storage.json)", idx + 1));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "Direct Storage.setItem/removeItem bypasses native KvStore (Windows os error 5): {violations:?}"
    );
}

#[test]
fn guard_no_global_jsx_intrinsics_imported_from_nsh() {
    let mut violations = Vec::new();
    for path in all_app_ts_files() {
        let rel = rel_path(&path);
        let content = fs::read_to_string(&path).expect("read ts file");
        for (idx, line) in content.lines().enumerate() {
            if !line.contains("from \"nsh\"") && !line.contains("from 'nsh'") {
                continue;
            }
            if line.contains(" If") || line.contains("{If") || line.contains(" Each") || line.contains("{Each") {
                violations.push(format!("{rel}:{}", idx + 1));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "If and Each are global NSH JSX intrinsics and must not be imported from \"nsh\": {violations:?}"
    );
}

fn contains_bare_call(line: &str, needle: &str) -> bool {
    let mut start = 0;
    while let Some(pos) = line[start..].find(needle) {
        let abs = start + pos;
        let prev = line[..abs].chars().next_back();
        let is_ident = prev.is_some_and(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.');
        if !is_ident {
            return true;
        }
        start = abs + needle.len();
    }
    false
}

#[test]
fn guard_no_raw_fetch_in_ui_layer() {
    let root = repo_root();
    let mut ui_files = Vec::new();
    for sub in ["src/pages", "src/components", "src/player"] {
        collect_ts_files(&root.join(sub), &mut ui_files);
    }

    let mut violations = Vec::new();
    for path in ui_files {
        let content = fs::read_to_string(&path).expect("read ui file");
        for (idx, line) in content.lines().enumerate() {
            let trimmed = line.trim();
            if trimmed.starts_with("//") || trimmed.starts_with('*') {
                continue;
            }
            if contains_bare_call(line, "fetch(") {
                violations.push(format!("{}:{}", rel_path(&path), idx + 1));
            }
        }
    }
    assert!(
        violations.is_empty(),
        "UI layer must call services/stores instead of raw fetch(): {violations:?}"
    );
}

#[test]
fn guard_no_console_log_and_bounded_ts_file_lengths() {
    let mut log_violations = Vec::new();
    let mut size_violations = Vec::new();
    for path in all_app_ts_files() {
        let rel = rel_path(&path);
        let content = fs::read_to_string(&path).expect("read ts file");
        let line_count = content.lines().count();
        if line_count > 850 {
            size_violations.push(format!("{rel} ({line_count} lines > 850)"));
        }
        for (idx, line) in content.lines().enumerate() {
            let trimmed = line.trim();
            if trimmed.starts_with("//") || trimmed.starts_with('*') {
                continue;
            }
            if line.contains("console.log(") {
                log_violations.push(format!("{rel}:{}", idx + 1));
            }
        }
    }
    assert!(
        log_violations.is_empty(),
        "Remove stray console.log calls from application source: {log_violations:?}"
    );
    assert!(
        size_violations.is_empty(),
        "Source files exceeding modularity ceiling: {size_violations:?}"
    );
}
