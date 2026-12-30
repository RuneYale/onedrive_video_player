/*!
 * [INPUT]: depends on std::fs/io/path/collections/hash, crate::proxy_net::{UPSTREAM_USER_AGENT, build_http_agent}
 * [OUTPUT]: exports SubtitleFontAsset, stage_external_subtitle(), stage_subtitle_fonts(), and sanitize_asset_filename()
 * [POS]: local disk staging & caching layer for external subtitle files (preserving .ass/.ssa extensions) and companion font directories (sub-fonts-dir) inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::collections::hash_map::DefaultHasher;
use std::fs::{self, File};
use std::hash::{Hash, Hasher};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Duration, SystemTime};

use ureq::Agent;

use crate::proxy_net::{UPSTREAM_USER_AGENT, build_http_agent};

const MAX_SUBTITLE_BYTES: u64 = 32 * 1024 * 1024;
const MAX_FONT_BYTES: u64 = 64 * 1024 * 1024;
const MAX_FONT_FILES: usize = 64;
const MAX_CONCURRENT_FONT_DOWNLOADS: usize = 4;
const STALE_CACHE_AGE: Duration = Duration::from_secs(24 * 60 * 60);

const RECOGNIZED_SUB_EXTS: &[&str] = &[
    ".ass", ".ssa", ".srt", ".vtt", ".webvtt", ".sub", ".smi", ".sbv",
];
const RECOGNIZED_FONT_EXTS: &[&str] = &[".ttf", ".otf", ".ttc", ".woff", ".woff2"];

#[derive(Debug, Clone)]
pub(crate) struct SubtitleFontAsset {
    pub name: String,
    pub url: String,
}

fn shared_asset_agent() -> &'static Agent {
    static AGENT: OnceLock<Agent> = OnceLock::new();
    AGENT.get_or_init(|| build_http_agent(MAX_CONCURRENT_FONT_DOWNLOADS))
}

fn cache_root_dir() -> PathBuf {
    static ROOT: OnceLock<PathBuf> = OnceLock::new();
    ROOT.get_or_init(|| {
        let mut candidates: Vec<PathBuf> = Vec::new();
        if let Some(local) = std::env::var_os("LOCALAPPDATA").filter(|v| !v.is_empty()) {
            candidates.push(
                PathBuf::from(local)
                    .join("OneDriveVideoPlayer")
                    .join("sub-cache"),
            );
        }
        candidates.push(std::env::temp_dir().join("odvp-sub-cache"));
        if let Ok(exe) = std::env::current_exe()
            && let Some(parent) = exe.parent()
        {
            candidates.push(parent.join("odvp-sub-cache"));
        }

        for dir in candidates {
            if fs::create_dir_all(&dir).is_ok() {
                let probe = dir.join(format!(".probe.{}", std::process::id()));
                if File::create(&probe).is_ok() {
                    let _ = fs::remove_file(&probe);
                    prune_stale_entries(&dir);
                    return dir;
                }
            }
        }
        std::env::temp_dir().join("odvp-sub-cache")
    })
    .clone()
}

fn prune_stale_entries(root: &Path) {
    let now = SystemTime::now();
    for sub in ["subs", "fonts"] {
        let dir = root.join(sub);
        let Ok(entries) = fs::read_dir(&dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let Ok(modified) = meta.modified() else {
                continue;
            };
            if now.duration_since(modified).unwrap_or_default() > STALE_CACHE_AGE {
                let path = entry.path();
                if meta.is_dir() {
                    let _ = fs::remove_dir_all(&path);
                } else {
                    let _ = fs::remove_file(&path);
                }
            }
        }
    }
}

fn short_hash(parts: &[&str]) -> String {
    let mut hasher = DefaultHasher::new();
    for part in parts {
        part.hash(&mut hasher);
        0xffu8.hash(&mut hasher);
    }
    format!("{:016x}", hasher.finish())
}

/// Sanitizes an untrusted filename into a single Windows-safe path segment while
/// preserving its extension.
pub(crate) fn sanitize_asset_filename(raw: &str, fallback_stem: &str) -> String {
    let leaf = raw
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .trim();
    let mut cleaned = String::with_capacity(leaf.len());
    for ch in leaf.chars() {
        let invalid = matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*')
            || ch.is_control();
        cleaned.push(if invalid { '_' } else { ch });
    }
    let cleaned = cleaned.trim_matches(['.', ' ']);
    if cleaned.is_empty() {
        return fallback_stem.to_owned();
    }
    // Keep path segment well within Windows MAX_PATH bounds while preserving extension.
    if cleaned.chars().count() <= 100 {
        return cleaned.to_owned();
    }
    let (stem, ext) = match cleaned.rfind('.') {
        Some(idx) if idx > 0 && cleaned.len() - idx <= 12 => (&cleaned[..idx], &cleaned[idx..]),
        _ => (cleaned, ""),
    };
    let truncated: String = stem.chars().take(80).collect();
    format!("{truncated}{ext}")
}

fn has_recognized_ext(name: &str, exts: &[&str]) -> bool {
    let lower = name.to_ascii_lowercase();
    exts.iter().any(|ext| lower.ends_with(ext))
}

fn looks_like_ass_payload(bytes: &[u8]) -> bool {
    // Skip UTF-8 / UTF-16 BOMs and inspect the opening header for `[Script Info]`.
    if bytes.starts_with(&[0xFF, 0xFE]) || bytes.starts_with(&[0xFE, 0xFF]) {
        let mut ascii = Vec::with_capacity(64);
        for chunk in bytes[2..bytes.len().min(512)].as_chunks::<2>().0 {
            let b = if bytes[0] == 0xFF { chunk[0] } else { chunk[1] };
            if b.is_ascii() {
                ascii.push(b.to_ascii_lowercase());
            }
        }
        return ascii
            .windows(b"[script info]".len())
            .any(|w| w == b"[script info]");
    }
    let slice = bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes);
    let head = &slice[..slice.len().min(512)];
    let lower: Vec<u8> = head.iter().map(u8::to_ascii_lowercase).collect();
    lower
        .windows(b"[script info]".len())
        .any(|w| w == b"[script info]")
}

fn download_url_bytes(agent: &Agent, url: &str, max_bytes: u64) -> Result<Vec<u8>, String> {
    let resp = agent
        .get(url)
        .header("User-Agent", UPSTREAM_USER_AGENT)
        .call()
        .map_err(|e| format!("HTTP request failed: {e}"))?;
    let status = resp.status().as_u16();
    if !(200..300).contains(&status) {
        return Err(format!("HTTP {status}"));
    }
    let mut reader = resp.into_body().into_reader().take(max_bytes + 1);
    let mut buf = Vec::new();
    reader
        .read_to_end(&mut buf)
        .map_err(|e| format!("read body failed: {e}"))?;
    if (buf.len() as u64) > max_bytes {
        return Err(format!("asset exceeded {max_bytes} byte limit"));
    }
    if buf.is_empty() {
        return Err("empty response body".to_owned());
    }
    Ok(buf)
}

fn write_file_atomic(target: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("create_dir_all failed: {e}"))?;
    }
    let tmp_name = format!(
        ".{}.{}.tmp",
        target
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("asset"),
        std::process::id()
    );
    let tmp_path = target.with_file_name(tmp_name);
    {
        let mut f = File::create(&tmp_path).map_err(|e| format!("create tmp failed: {e}"))?;
        f.write_all(bytes)
            .map_err(|e| format!("write tmp failed: {e}"))?;
        let _ = f.flush();
    }
    if target.exists() {
        let _ = fs::remove_file(target);
    }
    fs::rename(&tmp_path, target).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("rename tmp failed: {e}")
    })
}

/// Downloads an external subtitle URL into a local temporary file that preserves
/// its original extension (e.g. `.ass` / `.ssa` / `.srt`) so libmpv/FFmpeg
/// reliably detects ASS styling and character encoding.
pub(crate) fn stage_external_subtitle(
    url: &str,
    filename_hint: Option<&str>,
) -> Result<PathBuf, String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("empty subtitle URL".to_owned());
    }
    // Already a local filesystem path: return directly.
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        let p = PathBuf::from(trimmed);
        if p.is_file() {
            return Ok(p);
        }
        return Err("unsupported non-HTTP subtitle URL".to_owned());
    }

    let hint = filename_hint
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("subtitle");
    let sanitized = sanitize_asset_filename(hint, "subtitle");
    let url_hash = short_hash(&[trimmed, &sanitized]);
    let subs_dir = cache_root_dir().join("subs");

    // Fast path: reuse cached file if the same URL + filename was already staged.
    if has_recognized_ext(&sanitized, RECOGNIZED_SUB_EXTS) {
        let candidate = subs_dir.join(format!("{url_hash}_{sanitized}"));
        if candidate
            .metadata()
            .map(|m| m.is_file() && m.len() > 0)
            .unwrap_or(false)
        {
            return Ok(candidate);
        }
    }

    let bytes = download_url_bytes(shared_asset_agent(), trimmed, MAX_SUBTITLE_BYTES)?;
    let final_name = if has_recognized_ext(&sanitized, RECOGNIZED_SUB_EXTS) {
        sanitized
    } else if looks_like_ass_payload(&bytes) {
        format!("{sanitized}.ass")
    } else {
        sanitized
    };
    let target = subs_dir.join(format!("{url_hash}_{final_name}"));
    write_file_atomic(&target, &bytes)?;
    Ok(target)
}

/// Downloads companion font files (`.ttf`, `.otf`, `.ttc`, `.woff`, `.woff2`) into a
/// per-folder cache directory suitable for libmpv's `sub-fonts-dir` option.
/// Already-cached non-empty files are reused immediately with zero network traffic.
pub(crate) fn stage_subtitle_fonts(
    scope_key: &str,
    fonts: &[SubtitleFontAsset],
) -> Result<PathBuf, String> {
    if fonts.is_empty() {
        return Err("no fonts provided".to_owned());
    }
    let scope_hash = short_hash(&[scope_key]);
    let dir = cache_root_dir().join("fonts").join(scope_hash);
    fs::create_dir_all(&dir).map_err(|e| format!("create font cache dir failed: {e}"))?;

    let mut pending: Vec<(PathBuf, String)> = Vec::new();
    let mut ready_count = 0usize;

    for font in fonts.iter().take(MAX_FONT_FILES) {
        let url = font.url.trim();
        if !url.starts_with("http://") && !url.starts_with("https://") {
            continue;
        }
        let clean = sanitize_asset_filename(&font.name, "font.ttf");
        if !has_recognized_ext(&clean, RECOGNIZED_FONT_EXTS) {
            continue;
        }
        let target = dir.join(&clean);
        if target
            .metadata()
            .map(|m| m.is_file() && m.len() > 0)
            .unwrap_or(false)
        {
            ready_count += 1;
            continue;
        }
        pending.push((target, url.to_owned()));
    }

    if !pending.is_empty() {
        let agent = shared_asset_agent();
        let downloaded = std::sync::atomic::AtomicUsize::new(0);
        let next_idx = std::sync::atomic::AtomicUsize::new(0);
        let workers = pending.len().min(MAX_CONCURRENT_FONT_DOWNLOADS);

        std::thread::scope(|scope| {
            for _ in 0..workers {
                scope.spawn(|| {
                    loop {
                        let idx = next_idx.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        let Some((target, url)) = pending.get(idx) else {
                            break;
                        };
                        match download_url_bytes(agent, url, MAX_FONT_BYTES)
                            .and_then(|bytes| write_file_atomic(target, &bytes))
                        {
                            Ok(()) => {
                                downloaded.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                            }
                            Err(err) => {
                                log::warn!(
                                    "odvp-native: failed to stage subtitle font `{}`: {err}",
                                    target.display()
                                );
                            }
                        }
                    }
                });
            }
        });
        ready_count += downloaded.load(std::sync::atomic::Ordering::Relaxed);
    }

    if ready_count == 0 {
        return Err("no companion fonts could be staged".to_owned());
    }
    Ok(dir)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader};
    use std::net::TcpListener;

    #[test]
    fn sanitizes_windows_unsafe_asset_filenames_and_preserves_extensions() {
        assert_eq!(
            sanitize_asset_filename("folder/ep01:zh*?.ass", "sub"),
            "ep01_zh__.ass"
        );
        assert_eq!(sanitize_asset_filename("...", "fallback.ass"), "fallback.ass");
        let long_name = format!("{}.ass", "a".repeat(140));
        let clean = sanitize_asset_filename(&long_name, "sub");
        assert!(clean.ends_with(".ass"));
        assert!(clean.len() <= 90);
    }

    #[test]
    fn detects_utf8_and_utf16_ass_headers() {
        assert!(looks_like_ass_payload(b"\xEF\xBB\xBF[Script Info]\r\nTitle: Demo"));
        let utf16le: Vec<u8> = std::iter::once(0xFFu8)
            .chain(std::iter::once(0xFEu8))
            .chain("[Script Info]\n".encode_utf16().flat_map(u16::to_le_bytes))
            .collect();
        assert!(looks_like_ass_payload(&utf16le));
        assert!(!looks_like_ass_payload(b"1\n00:00:01,000 --> 00:00:02,000\nHello"));
    }

    #[test]
    fn stages_external_ass_and_companion_fonts_from_http() {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind test server");
        let addr = listener.local_addr().unwrap();
        let ass_body = b"[Script Info]\nScriptType: v4.00+\n[Events]\n".to_vec();
        let font_body = vec![0x00, 0x01, 0x00, 0x00, 0xAA, 0xBB, 0xCC, 0xDD];

        let ass_clone = ass_body.clone();
        let font_clone = font_body.clone();
        let server = std::thread::spawn(move || {
            for _ in 0..2 {
                let Ok((mut stream, _)) = listener.accept() else {
                    break;
                };
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut req_line = String::new();
                let _ = reader.read_line(&mut req_line);
                loop {
                    let mut h = String::new();
                    if reader.read_line(&mut h).unwrap_or(0) == 0 || h == "\r\n" {
                        break;
                    }
                }
                let body = if req_line.contains("/font") {
                    &font_clone
                } else {
                    &ass_clone
                };
                let header = format!(
                    "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = stream.write_all(header.as_bytes());
                let _ = stream.write_all(body);
            }
        });

        let sub_url = format!("http://{addr}/download.aspx?tempauth=abc123");
        let staged_sub = stage_external_subtitle(&sub_url, Some("Movie.zh-Hans.ass"))
            .expect("stage external ass");
        assert!(staged_sub.is_file());
        assert_eq!(
            staged_sub.extension().and_then(|e| e.to_str()),
            Some("ass")
        );
        assert_eq!(fs::read(&staged_sub).unwrap(), ass_body);

        let font_url = format!("http://{addr}/font?tempauth=xyz");
        let font_dir = stage_subtitle_fonts(
            "test-scope-ass-fonts",
            &[SubtitleFontAsset {
                name: "TestFansub.ttf".to_owned(),
                url: font_url,
            }],
        )
        .expect("stage companion font");
        assert!(font_dir.is_dir());
        assert_eq!(fs::read(font_dir.join("TestFansub.ttf")).unwrap(), font_body);

        let _ = fs::remove_file(&staged_sub);
        let _ = fs::remove_dir_all(&font_dir);
        let _ = server.join();
    }
}
