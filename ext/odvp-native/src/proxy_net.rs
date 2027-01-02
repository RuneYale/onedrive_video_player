/*!
 * [INPUT]: depends on ureq (rustls PlatformVerifier + SOCKS/HTTP proxy) and Windows Registry API (via nsh_platform_windows)
 * [OUTPUT]: exports build_http_agent(), probe_upstream(), UpstreamProbe, and HTTP range/retry-after/proxy parsers
 * [POS]: network & HTTP protocol helper layer used by stream_proxy inside ext/odvp-native
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::time::Duration;

use ureq::{Agent, ResponseExt};

pub(crate) const UPSTREAM_USER_AGENT: &str = "OneDriveVideoPlayer/2.0";
pub(crate) const MAX_RETRY_AFTER_MS: u64 = 10_000;
/// 256 KiB initial probe window: captures Content-Range, Content-Type, final redirect URL,
/// and enough MKV/MP4 header bytes for instant 0ms first-frame probing.
pub(crate) const HEAD_PROBE_BYTES: usize = 256 * 1024;

// ============================================================================
// Upstream HTTP Agent (Pooled Keep-Alive + System Proxy + Windows Root Store)
// ============================================================================

pub(crate) fn build_http_agent(pool_per_host: usize) -> Agent {
    // On Android, ureq's PlatformVerifier requires explicit Java-side initialization
    // via rustls-platform-verifier; using WebPki avoids silent proxy fallback to
    // single-connection direct mpv downloads.
    #[cfg(target_os = "android")]
    let root_certs = ureq::tls::RootCerts::WebPki;
    #[cfg(not(target_os = "android"))]
    let root_certs = ureq::tls::RootCerts::PlatformVerifier;

    let mut builder = Agent::config_builder()
        .http_status_as_error(false)
        .tls_config(
            ureq::tls::TlsConfig::builder()
                .root_certs(root_certs)
                .build(),
        )
        .max_redirects(10)
        .max_idle_connections(32)
        .max_idle_connections_per_host(pool_per_host)
        .timeout_connect(Some(Duration::from_secs(15)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
        .timeout_recv_body(Some(Duration::from_secs(45)));

    if let Some(proxy) = detect_system_proxy() {
        builder = builder.proxy(Some(proxy));
    }

    Agent::new_with_config(builder.build())
}

fn detect_system_proxy() -> Option<ureq::Proxy> {
    if let Some(proxy) = ureq::Proxy::try_from_env() {
        return Some(proxy);
    }
    #[cfg(target_os = "windows")]
    {
        if let Some(uri) = read_windows_registry_proxy()
            && let Ok(proxy) = ureq::Proxy::new(&uri)
        {
            log::info!("odvp-native: stream proxy using Windows system proxy {uri}");
            return Some(proxy);
        }
    }
    None
}

#[cfg(target_os = "windows")]
fn read_windows_registry_proxy() -> Option<String> {
    use std::ffi::OsString;
    use std::os::windows::ffi::OsStringExt;
    use std::ptr;

    use nsh_platform_windows::windows::Win32::System::Registry::{
        HKEY, HKEY_CURRENT_USER, KEY_READ, REG_DWORD, REG_SZ, REG_VALUE_TYPE, RegCloseKey,
        RegOpenKeyExW, RegQueryValueExW,
    };
    use nsh_platform_windows::windows::core::PCWSTR;

    let subkey: Vec<u16> = "Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings\0"
        .encode_utf16()
        .collect();
    let mut hkey = HKEY::default();
    let status = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            Some(0),
            KEY_READ,
            &mut hkey,
        )
    };
    if status.is_err() {
        return None;
    }

    struct KeyGuard(HKEY);
    impl Drop for KeyGuard {
        fn drop(&mut self) {
            unsafe {
                let _ = RegCloseKey(self.0);
            }
        }
    }
    let _guard = KeyGuard(hkey);

    let enable_name: Vec<u16> = "ProxyEnable\0".encode_utf16().collect();
    let mut val_type = REG_VALUE_TYPE(0);
    let mut enabled: u32 = 0;
    let mut enabled_len: u32 = std::mem::size_of::<u32>() as u32;
    let ok_enable = unsafe {
        RegQueryValueExW(
            hkey,
            PCWSTR(enable_name.as_ptr()),
            None,
            Some(&mut val_type),
            Some((&mut enabled as *mut u32).cast()),
            Some(&mut enabled_len),
        )
    };
    if ok_enable.is_err() || val_type != REG_DWORD || enabled == 0 {
        return None;
    }

    let server_name: Vec<u16> = "ProxyServer\0".encode_utf16().collect();
    let mut byte_len: u32 = 0;
    let ok_len = unsafe {
        RegQueryValueExW(
            hkey,
            PCWSTR(server_name.as_ptr()),
            None,
            Some(&mut val_type),
            Some(ptr::null_mut()),
            Some(&mut byte_len),
        )
    };
    if ok_len.is_err() || val_type != REG_SZ || !(2..=8192).contains(&byte_len) {
        return None;
    }
    let mut buf = vec![0u16; (byte_len as usize).div_ceil(2)];
    let ok_val = unsafe {
        RegQueryValueExW(
            hkey,
            PCWSTR(server_name.as_ptr()),
            None,
            Some(&mut val_type),
            Some(buf.as_mut_ptr().cast()),
            Some(&mut byte_len),
        )
    };
    if ok_val.is_err() {
        return None;
    }
    let nul = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    let raw = OsString::from_wide(&buf[..nul])
        .to_string_lossy()
        .trim()
        .to_owned();
    parse_windows_proxy_server(&raw)
}

pub(crate) fn parse_windows_proxy_server(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if !trimmed.contains('=') {
        return Some(if trimmed.contains("://") {
            trimmed.to_owned()
        } else {
            format!("http://{trimmed}")
        });
    }
    let mut http_entry: Option<&str> = None;
    let mut https_entry: Option<&str> = None;
    let mut socks_entry: Option<&str> = None;
    for part in trimmed.split(';') {
        if let Some((k, v)) = part.split_once('=') {
            let v = v.trim();
            if v.is_empty() {
                continue;
            }
            match k.trim().to_ascii_lowercase().as_str() {
                "https" => https_entry = Some(v),
                "http" => http_entry = Some(v),
                "socks" => socks_entry = Some(v),
                _ => {}
            }
        }
    }
    if let Some(v) = https_entry.or(http_entry) {
        return Some(if v.contains("://") {
            v.to_owned()
        } else {
            format!("http://{v}")
        });
    }
    socks_entry.map(|v| {
        if v.contains("://") {
            v.to_owned()
        } else {
            format!("socks5://{v}")
        }
    })
}

// ============================================================================
// Single-RTT 256 KiB Head Probe & HTTP Header Parsers
// ============================================================================

pub(crate) struct UpstreamProbe {
    pub total_size: u64,
    pub content_type: String,
    pub resolved_url: String,
    pub head_bytes: Vec<u8>,
}

pub(crate) fn probe_upstream(agent: &Agent, url: &str) -> Result<UpstreamProbe, String> {
    let range = format!("bytes=0-{}", HEAD_PROBE_BYTES - 1);
    let mut resp = agent
        .get(url)
        .header("Range", &range)
        .header("User-Agent", UPSTREAM_USER_AGENT)
        .call()
        .map_err(|e| format!("upstream probe failed: {e}"))?;

    let status = resp.status().as_u16();
    let resolved_url = resp.get_uri().to_string();
    let content_type = resp
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_owned();

    if status == 206 {
        let cr = resp
            .headers()
            .get("content-range")
            .and_then(|v| v.to_str().ok())
            .ok_or("206 response missing Content-Range")?;
        let total = parse_content_range_total(cr)
            .ok_or_else(|| format!("unparseable Content-Range: {cr}"))?;

        let want_head = (total as usize).min(HEAD_PROBE_BYTES);
        let mut head_bytes = Vec::with_capacity(want_head);
        let mut reader = resp.body_mut().as_reader();
        let mut scratch = [0u8; 32 * 1024];
        while head_bytes.len() < want_head {
            match reader.read(&mut scratch) {
                Ok(0) => break,
                Ok(n) => {
                    let take = n.min(want_head - head_bytes.len());
                    head_bytes.extend_from_slice(&scratch[..take]);
                }
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(_) => break,
            }
        }

        return Ok(UpstreamProbe {
            total_size: total,
            content_type,
            resolved_url,
            head_bytes,
        });
    }

    Err(format!(
        "upstream does not support byte ranges (HTTP {status})"
    ))
}

pub(crate) fn parse_content_range_total(header: &str) -> Option<u64> {
    let (_, total_str) = header.trim().rsplit_once('/')?;
    total_str.trim().parse::<u64>().ok().filter(|&n| n > 0)
}

pub(crate) fn parse_retry_after_ms(header: &str) -> Option<u64> {
    let secs = header.trim().parse::<u64>().ok()?;
    Some(secs.saturating_mul(1000).min(MAX_RETRY_AFTER_MS))
}

pub(crate) fn parse_http_range(header: &str, total: u64) -> Option<(u64, u64)> {
    if total == 0 {
        return None;
    }
    let spec = header.trim().strip_prefix("bytes=")?;
    let first_range = spec.split(',').next()?.trim();
    let (start_s, end_s) = first_range.split_once('-')?;
    let start_s = start_s.trim();
    let end_s = end_s.trim();

    if start_s.is_empty() {
        let suffix = end_s.parse::<u64>().ok()?;
        if suffix == 0 {
            return None;
        }
        let start = total.saturating_sub(suffix);
        return Some((start, total - 1));
    }

    let start = start_s.parse::<u64>().ok()?;
    if start >= total {
        return None;
    }
    let end = if end_s.is_empty() {
        total - 1
    } else {
        end_s.parse::<u64>().ok()?.min(total - 1)
    };
    (start <= end).then_some((start, end))
}

// ============================================================================
// Local HTTP/1.1 Keep-Alive Request / Response Helpers
// ============================================================================

pub(crate) struct LocalHttpRequest {
    pub method: String,
    pub path: String,
    pub range_header: Option<String>,
    pub wants_close: bool,
}

pub(crate) fn read_local_http_request(reader: &mut BufReader<TcpStream>) -> Option<LocalHttpRequest> {
    let mut request_line = String::new();
    if reader.read_line(&mut request_line).unwrap_or(0) == 0 {
        return None;
    }
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("").to_owned();
    let path = parts.next().unwrap_or("").to_owned();

    let mut range_header = None;
    let mut wants_close = false;
    loop {
        let mut line = String::new();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => return None,
            Ok(_) => {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    break;
                }
                if let Some((k, v)) = trimmed.split_once(':') {
                    let key = k.trim();
                    let val = v.trim();
                    if key.eq_ignore_ascii_case("range") {
                        range_header = Some(val.to_owned());
                    } else if key.eq_ignore_ascii_case("connection")
                        && val.eq_ignore_ascii_case("close")
                    {
                        wants_close = true;
                    }
                }
            }
        }
    }
    Some(LocalHttpRequest {
        method,
        path,
        range_header,
        wants_close,
    })
}

pub(crate) fn format_range_response_header(
    content_type: &str,
    start: u64,
    end: u64,
    total: u64,
    is_partial: bool,
    keep_alive: bool,
) -> String {
    let content_len = end - start + 1;
    let conn_hdr = if keep_alive {
        "Connection: keep-alive\r\nKeep-Alive: timeout=15"
    } else {
        "Connection: close"
    };
    if is_partial {
        format!(
            "HTTP/1.1 206 Partial Content\r\n\
             Content-Type: {content_type}\r\n\
             Accept-Ranges: bytes\r\n\
             Content-Range: bytes {start}-{end}/{total}\r\n\
             Content-Length: {content_len}\r\n\
             {conn_hdr}\r\n\r\n"
        )
    } else {
        format!(
            "HTTP/1.1 200 OK\r\n\
             Content-Type: {content_type}\r\n\
             Accept-Ranges: bytes\r\n\
             Content-Length: {content_len}\r\n\
             {conn_hdr}\r\n\r\n"
        )
    }
}

pub(crate) fn write_simple_response(
    stream: &mut TcpStream,
    code: u16,
    reason: &str,
) -> std::io::Result<()> {
    let resp =
        format!("HTTP/1.1 {code} {reason}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    stream.write_all(resp.as_bytes())
}

#[cfg(test)]
pub(crate) fn spawn_mock_range_upstream(
    payload: std::sync::Arc<Vec<u8>>,
) -> (
    std::net::SocketAddr,
    std::sync::Arc<std::sync::atomic::AtomicBool>,
    std::thread::JoinHandle<()>,
) {
    use std::net::TcpListener;
    use std::sync::Arc;
    use std::sync::atomic::{AtomicBool, Ordering};

    let upstream = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = upstream.local_addr().unwrap();
    let stop = Arc::new(AtomicBool::new(false));
    let stop_flag = Arc::clone(&stop);
    let _ = upstream.set_nonblocking(true);

    let handle = std::thread::spawn(move || {
        while !stop_flag.load(Ordering::Acquire) {
            match upstream.accept() {
                Ok((mut conn, _)) => {
                    let _ = conn.set_nonblocking(false);
                    let data = Arc::clone(&payload);
                    std::thread::spawn(move || {
                        let Ok(cloned) = conn.try_clone() else {
                            return;
                        };
                        let mut reader = BufReader::new(cloned);
                        let Some(req) = read_local_http_request(&mut reader) else {
                            return;
                        };
                        let total = data.len() as u64;
                        let (s, e) = req
                            .range_header
                            .as_deref()
                            .and_then(|r| parse_http_range(r, total))
                            .unwrap_or((0, total - 1));
                        let resp = format_range_response_header(
                            "video/x-matroska",
                            s,
                            e,
                            total,
                            true,
                            false,
                        );
                        let _ = conn.write_all(resp.as_bytes());
                        let _ = conn.write_all(&data[s as usize..=e as usize]);
                    });
                }
                Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(10));
                }
                Err(_) => break,
            }
        }
    });
    (addr, stop, handle)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_http_ranges_and_content_range() {
        assert_eq!(parse_content_range_total("bytes 0-0/10485760"), Some(10485760));
        assert_eq!(parse_content_range_total("bytes 0-0/*"), None);

        assert_eq!(parse_http_range("bytes=0-99", 1000), Some((0, 99)));
        assert_eq!(parse_http_range("bytes=500-", 1000), Some((500, 999)));
        assert_eq!(parse_http_range("bytes=-100", 1000), Some((900, 999)));
        assert_eq!(parse_http_range("bytes=900-5000", 1000), Some((900, 999)));
        assert_eq!(parse_http_range("bytes=1000-", 1000), None);

        assert_eq!(parse_retry_after_ms("3"), Some(3000));
        assert_eq!(parse_retry_after_ms("60"), Some(MAX_RETRY_AFTER_MS));
        assert_eq!(parse_retry_after_ms("invalid"), None);
    }

    #[test]
    fn parses_windows_registry_proxy_formats() {
        assert_eq!(
            parse_windows_proxy_server("127.0.0.1:7890").as_deref(),
            Some("http://127.0.0.1:7890")
        );
        assert_eq!(
            parse_windows_proxy_server("http=127.0.0.1:7890;https=127.0.0.1:7891").as_deref(),
            Some("http://127.0.0.1:7891")
        );
        assert_eq!(
            parse_windows_proxy_server("socks=127.0.0.1:1080").as_deref(),
            Some("socks5://127.0.0.1:1080")
        );
        assert_eq!(parse_windows_proxy_server("   "), None);
    }

    #[test]
    fn end_to_end_chunked_proxy_serves_head_ranges_tail_and_prewarm() {
        use std::sync::Arc;
        use std::sync::atomic::Ordering;

        let payload_len: usize = 5 * 1024 * 1024 + 1234;
        let payload: Arc<Vec<u8>> = Arc::new(
            (0..payload_len)
                .map(|i| ((i.wrapping_mul(31).wrapping_add(7)) & 0xFF) as u8)
                .collect(),
        );

        let (upstream_addr, stop_upstream, up_thread) =
            spawn_mock_range_upstream(Arc::clone(&payload));
        let upstream_url = format!("http://{upstream_addr}/video.mkv");

        crate::stream_proxy::prewarm_stream_url(&upstream_url);
        std::thread::sleep(Duration::from_millis(120));
        let handle = crate::stream_proxy::proxy_stream_url(&upstream_url)
            .expect("proxy should register/claim upstream");

        let client = Agent::new_with_defaults();

        // 1. Instant head read (served from 256 KiB head_bytes)
        let mut r0 = client
            .get(handle.local_url())
            .header("Range", "bytes=0-4095")
            .call()
            .expect("head range GET should succeed");
        assert_eq!(r0.status().as_u16(), 206);
        assert_eq!(r0.body_mut().read_to_vec().unwrap(), &payload[0..=4095]);

        // 2. Read across a 2 MiB chunk boundary (reuses Keep-Alive socket on localhost)
        let start = (2 * 1024 * 1024) - 512;
        let end = (2 * 1024 * 1024) + 1024;
        let mut r1 = client
            .get(handle.local_url())
            .header("Range", &format!("bytes={start}-{end}"))
            .call()
            .expect("cross-chunk range GET should succeed");
        assert_eq!(r1.status().as_u16(), 206);
        assert_eq!(r1.body_mut().read_to_vec().unwrap(), &payload[start..=end]);

        // 3. Tail seek (simulating MKV Cues read at EOF)
        let tail_start = payload_len - 4096;
        let mut r2 = client
            .get(handle.local_url())
            .header("Range", &format!("bytes={tail_start}-"))
            .call()
            .expect("tail range GET should succeed");
        assert_eq!(r2.status().as_u16(), 206);
        assert_eq!(r2.body_mut().read_to_vec().unwrap(), &payload[tail_start..]);

        drop(handle);
        stop_upstream.store(true, Ordering::Release);
        let _ = up_thread.join();
    }
}
