/*!
 * [INPUT]: depends on std::net/sync/thread, ureq (rustls PlatformVerifier + SOCKS/HTTP proxy), and Windows registry proxy lookup
 * [OUTPUT]: exports StreamProxyHandle and proxy_stream_url() providing a local 127.0.0.1 multi-connection HTTP Range prefetch proxy for libmpv
 * [POS]: high-throughput streaming accelerator inside ext/odvp-native, eliminating single-TCP OneDrive CDN throttling and MKV seek stalls
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::collections::{HashMap, VecDeque};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::thread;
use std::time::Duration;

use ureq::Agent;

const CHUNK_SIZE: u64 = 2 * 1024 * 1024; // 2 MiB per concurrent Range request (fast seek + high throughput)
const PREFETCH_WORKERS: usize = 10;
const PREFETCH_AHEAD_CHUNKS: u64 = 48; // 96 MiB read-ahead sliding window
const MAX_CACHED_CHUNKS: usize = 96; // 192 MiB hard memory cap per session
const CHUNK_MAX_RETRIES: usize = 4;
const MAX_RETRY_AFTER_MS: u64 = 10_000;
const UPSTREAM_USER_AGENT: &str = "OneDriveVideoPlayer/2.0";

// ============================================================================
// Global Singleton Localhost Proxy Server
// ============================================================================

struct ProxyServer {
    addr: SocketAddr,
    agent: Agent,
    sessions: Arc<Mutex<HashMap<String, Arc<StreamSession>>>>,
    next_id: AtomicU64,
}

static PROXY: OnceLock<Result<ProxyServer, String>> = OnceLock::new();

/// RAII handle keeping a proxied stream session alive; dropping cancels all
/// prefetch workers and frees cached chunks immediately.
pub(crate) struct StreamProxyHandle {
    local_url: String,
    token: String,
    session: Arc<StreamSession>,
    sessions: Arc<Mutex<HashMap<String, Arc<StreamSession>>>>,
}

impl StreamProxyHandle {
    pub(crate) fn local_url(&self) -> &str {
        &self.local_url
    }
}

impl Drop for StreamProxyHandle {
    fn drop(&mut self) {
        self.session.cancel();
        if let Ok(mut map) = self.sessions.lock() {
            map.remove(&self.token);
        }
    }
}

/// Registers an HTTP(S) media URL with the local multi-connection Range proxy.
/// Returns `Ok(handle)` with a `http://127.0.0.1:<port>/s/<token>` URL when
/// the upstream supports Range requests and reports a valid content length;
/// returns `Err(reason)` so the caller can seamlessly fall back to direct URL.
pub(crate) fn proxy_stream_url(url: &str) -> Result<StreamProxyHandle, String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("not an HTTP(S) URL".to_owned());
    }
    let server = PROXY
        .get_or_init(ProxyServer::start)
        .as_ref()
        .map_err(|e| e.clone())?;

    let probe = probe_upstream(&server.agent, url)?;
    if probe.total_size < CHUNK_SIZE / 2 {
        return Err("stream too small to benefit from chunked proxy".to_owned());
    }

    let id = server.next_id.fetch_add(1, Ordering::Relaxed) + 1;
    let nonce = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let token = format!("{id:x}-{nonce:x}");

    let session = StreamSession::new(
        server.agent.clone(),
        url.to_owned(),
        probe.total_size,
        probe.content_type,
    );

    if let Ok(mut map) = server.sessions.lock() {
        map.insert(token.clone(), Arc::clone(&session));
    }

    // Kick off parallel prefetch workers immediately (warming head + MKV tail Cues).
    session.spawn_workers();

    let local_url = format!("http://{}/s/{token}", server.addr);
    log::info!(
        "odvp-native: proxying stream ({:.1} MiB, {} workers) via {local_url}",
        probe.total_size as f64 / (1024.0 * 1024.0),
        PREFETCH_WORKERS
    );

    Ok(StreamProxyHandle {
        local_url,
        token,
        session,
        sessions: Arc::clone(&server.sessions),
    })
}

impl ProxyServer {
    fn start() -> Result<Self, String> {
        let listener = TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("failed to bind local stream proxy: {e}"))?;
        let addr = listener
            .local_addr()
            .map_err(|e| format!("failed to read local proxy address: {e}"))?;
        let agent = build_http_agent();
        let sessions: Arc<Mutex<HashMap<String, Arc<StreamSession>>>> =
            Arc::new(Mutex::new(HashMap::new()));
        let accept_sessions = Arc::clone(&sessions);

        thread::Builder::new()
            .name("odvp-proxy-accept".to_owned())
            .spawn(move || {
                for incoming in listener.incoming() {
                    let Ok(stream) = incoming else {
                        continue;
                    };
                    let _ = stream.set_nodelay(true);
                    let map = Arc::clone(&accept_sessions);
                    let _ = thread::Builder::new()
                        .name("odvp-proxy-conn".to_owned())
                        .spawn(move || handle_client_connection(stream, map));
                }
            })
            .map_err(|e| format!("failed to spawn proxy accept thread: {e}"))?;

        Ok(Self {
            addr,
            agent,
            sessions,
            next_id: AtomicU64::new(0),
        })
    }
}

// ============================================================================
// Upstream HTTP Agent (System Proxy + Windows Root Store TLS)
// ============================================================================

fn build_http_agent() -> Agent {
    let mut builder = Agent::config_builder()
        .http_status_as_error(false)
        .tls_config(
            ureq::tls::TlsConfig::builder()
                .root_certs(ureq::tls::RootCerts::PlatformVerifier)
                .build(),
        )
        .max_redirects(10)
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

    // Check ProxyEnable == 1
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

    // Read ProxyServer string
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
    if ok_len.is_err() || val_type != REG_SZ || byte_len < 2 || byte_len > 8192 {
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

fn parse_windows_proxy_server(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    // Windows format can be either `host:port` or `http=h:p;https=h:p;socks=h:p`.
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

struct UpstreamProbe {
    total_size: u64,
    content_type: String,
}

fn probe_upstream(agent: &Agent, url: &str) -> Result<UpstreamProbe, String> {
    // Use a 1-byte Range GET: works reliably on OneDrive CDN even when HEAD omits Content-Range.
    let resp = agent
        .get(url)
        .header("Range", "bytes=0-0")
        .header("User-Agent", UPSTREAM_USER_AGENT)
        .call()
        .map_err(|e| format!("upstream probe failed: {e}"))?;

    let status = resp.status().as_u16();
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
        return Ok(UpstreamProbe {
            total_size: total,
            content_type,
        });
    }

    Err(format!(
        "upstream does not support byte ranges (HTTP {status})"
    ))
}

fn parse_content_range_total(header: &str) -> Option<u64> {
    // Format: `bytes 0-0/123456789`
    let (_, total_str) = header.trim().rsplit_once('/')?;
    total_str.trim().parse::<u64>().ok().filter(|&n| n > 0)
}

// ============================================================================
// Concurrent Sliding-Window Chunk Cache Session
// ============================================================================

enum ChunkSlot {
    InFlight,
    Ready(Arc<Vec<u8>>),
    Failed(String),
}

struct CacheState {
    chunks: HashMap<u64, ChunkSlot>,
    access_order: VecDeque<u64>,
    urgent: VecDeque<u64>,
}

struct StreamSession {
    agent: Agent,
    url: String,
    total_size: u64,
    total_chunks: u64,
    content_type: String,
    cancelled: AtomicBool,
    cursor_chunk: AtomicU64,
    state: Mutex<CacheState>,
    cond: Condvar,
}

impl StreamSession {
    fn new(agent: Agent, url: String, total_size: u64, content_type: String) -> Arc<Self> {
        let total_chunks = total_size.div_ceil(CHUNK_SIZE).max(1);
        let mut urgent = VecDeque::new();
        // MKV optimization: warm chunk 0 (EBML/Tracks) AND the final chunk (Cues seek table) first!
        urgent.push_back(0);
        if total_chunks > 1 {
            urgent.push_back(total_chunks - 1);
        }
        Arc::new(Self {
            agent,
            url,
            total_size,
            total_chunks,
            content_type,
            cancelled: AtomicBool::new(false),
            cursor_chunk: AtomicU64::new(0),
            state: Mutex::new(CacheState {
                chunks: HashMap::new(),
                access_order: VecDeque::new(),
                urgent,
            }),
            cond: Condvar::new(),
        })
    }

    fn cancel(&self) {
        self.cancelled.store(true, Ordering::Release);
        if let Ok(mut st) = self.state.lock() {
            st.chunks.clear();
            st.access_order.clear();
            st.urgent.clear();
        }
        self.cond.notify_all();
    }

    fn spawn_workers(self: &Arc<Self>) {
        for idx in 0..PREFETCH_WORKERS {
            let sess = Arc::clone(self);
            let _ = thread::Builder::new()
                .name(format!("odvp-prefetch-{idx}"))
                .spawn(move || sess.worker_loop());
        }
    }

    fn chunk_bounds(&self, chunk_idx: u64) -> Option<(u64, u64)> {
        let start = chunk_idx.checked_mul(CHUNK_SIZE)?;
        if start >= self.total_size {
            return None;
        }
        let end = (start + CHUNK_SIZE - 1).min(self.total_size - 1);
        Some((start, end))
    }

    /// Reads chunk `chunk_idx`, prioritizing it ahead of prefetch chunks and
    /// waking background workers to fill the sliding read-ahead window.
    fn get_chunk(&self, chunk_idx: u64) -> Result<Arc<Vec<u8>>, String> {
        if chunk_idx >= self.total_chunks {
            return Err("chunk index out of range".to_owned());
        }
        let prev_cursor = self.cursor_chunk.swap(chunk_idx, Ordering::AcqRel);

        let mut st = self
            .state
            .lock()
            .map_err(|_| "cache lock poisoned".to_owned())?;

        // On a large seek jump, drop stale urgent requests so all workers pivot to the new target.
        if chunk_idx.abs_diff(prev_cursor) > 4 {
            st.urgent.clear();
        }

        loop {
            if self.cancelled.load(Ordering::Acquire) {
                return Err("stream session cancelled".to_owned());
            }
            match st.chunks.get(&chunk_idx) {
                Some(ChunkSlot::Ready(data)) => {
                    let data = Arc::clone(data);
                    touch_lru(&mut st.access_order, chunk_idx);
                    self.cond.notify_all();
                    return Ok(data);
                }
                Some(ChunkSlot::Failed(err)) => {
                    let msg = err.clone();
                    // Allow a future attempt to retry after reporting error.
                    st.chunks.remove(&chunk_idx);
                    return Err(msg);
                }
                Some(ChunkSlot::InFlight) => {
                    // Already being fetched by a worker; wait for completion.
                }
                None => {
                    if !st.urgent.contains(&chunk_idx) {
                        st.urgent.push_front(chunk_idx);
                    }
                    self.cond.notify_all();
                }
            }
            let (guard, _) = self
                .cond
                .wait_timeout(st, Duration::from_millis(250))
                .map_err(|_| "cache condvar poisoned".to_owned())?;
            st = guard;
        }
    }

    fn pick_next_chunk(&self) -> Option<u64> {
        let mut st = self.state.lock().ok()?;
        loop {
            if self.cancelled.load(Ordering::Acquire) {
                return None;
            }
            // 1. Urgent demand chunks (active read + MKV head/tail)
            while let Some(idx) = st.urgent.pop_front() {
                if idx < self.total_chunks && !st.chunks.contains_key(&idx) {
                    st.chunks.insert(idx, ChunkSlot::InFlight);
                    return Some(idx);
                }
            }
            // 2. Sliding read-ahead window `[cursor .. cursor + PREFETCH_AHEAD_CHUNKS]`
            let cursor = self.cursor_chunk.load(Ordering::Acquire);
            let end = (cursor + PREFETCH_AHEAD_CHUNKS).min(self.total_chunks);
            for idx in cursor..end {
                if !st.chunks.contains_key(&idx) {
                    st.chunks.insert(idx, ChunkSlot::InFlight);
                    return Some(idx);
                }
            }
            // Window completely full: sleep until cursor advances or session cancels.
            let (guard, _) = self.cond.wait_timeout(st, Duration::from_millis(500)).ok()?;
            st = guard;
        }
    }

    fn worker_loop(&self) {
        while let Some(chunk_idx) = self.pick_next_chunk() {
            if self.cancelled.load(Ordering::Acquire) {
                break;
            }
            let fetched = self.fetch_chunk_with_retry(chunk_idx);
            let Ok(mut st) = self.state.lock() else {
                break;
            };
            if self.cancelled.load(Ordering::Acquire) {
                break;
            }
            match fetched {
                Ok(bytes) => {
                    st.chunks.insert(chunk_idx, ChunkSlot::Ready(Arc::new(bytes)));
                    touch_lru(&mut st.access_order, chunk_idx);
                    evict_if_needed(&mut st, self.cursor_chunk.load(Ordering::Acquire));
                }
                Err(err) => {
                    log::warn!("odvp-native: proxy chunk #{chunk_idx} failed: {err}");
                    st.chunks.insert(chunk_idx, ChunkSlot::Failed(err));
                }
            }
            self.cond.notify_all();
        }
    }

    fn fetch_chunk_with_retry(&self, chunk_idx: u64) -> Result<Vec<u8>, String> {
        let (start, end) = self
            .chunk_bounds(chunk_idx)
            .ok_or("chunk out of file bounds")?;
        let expected_len = (end - start + 1) as usize;
        let range_header = format!("bytes={start}-{end}");
        let mut last_err = String::new();

        for attempt in 0..CHUNK_MAX_RETRIES {
            if self.cancelled.load(Ordering::Acquire) {
                return Err("cancelled".to_owned());
            }
            match self.fetch_range_once(&range_header, expected_len) {
                Ok(buf) => return Ok(buf),
                Err(FetchChunkErr::RateLimited { status, retry_after_ms }) => {
                    last_err = format!("upstream rate-limited (HTTP {status}) for {range_header}");
                    if attempt + 1 < CHUNK_MAX_RETRIES {
                        let fallback_ms = 500u64.saturating_mul(1 << attempt);
                        let delay_ms = retry_after_ms.unwrap_or(fallback_ms).min(MAX_RETRY_AFTER_MS);
                        self.sleep_cancellable(delay_ms);
                    }
                }
                Err(FetchChunkErr::Other(err)) => {
                    last_err = err;
                    if attempt + 1 < CHUNK_MAX_RETRIES {
                        self.sleep_cancellable(200u64.saturating_mul(1 << attempt));
                    }
                }
            }
        }
        Err(last_err)
    }

    fn sleep_cancellable(&self, total_ms: u64) {
        let mut remaining = total_ms;
        while remaining > 0 && !self.cancelled.load(Ordering::Acquire) {
            let step = remaining.min(100);
            thread::sleep(Duration::from_millis(step));
            remaining -= step;
        }
    }

    fn fetch_range_once(
        &self,
        range_header: &str,
        expected_len: usize,
    ) -> Result<Vec<u8>, FetchChunkErr> {
        let mut resp = self
            .agent
            .get(&self.url)
            .header("Range", range_header)
            .header("User-Agent", UPSTREAM_USER_AGENT)
            .call()
            .map_err(|e| FetchChunkErr::Other(format!("HTTP Range request failed: {e}")))?;

        let status = resp.status().as_u16();
        if status == 429 || status == 503 {
            let retry_after_ms = resp
                .headers()
                .get("retry-after")
                .and_then(|v| v.to_str().ok())
                .and_then(parse_retry_after_ms);
            return Err(FetchChunkErr::RateLimited {
                status,
                retry_after_ms,
            });
        }
        if status != 206 && status != 200 {
            return Err(FetchChunkErr::Other(format!(
                "upstream returned HTTP {status} for {range_header}"
            )));
        }

        let mut reader = resp.body_mut().as_reader();
        let mut out = Vec::with_capacity(expected_len);
        let mut scratch = [0u8; 64 * 1024];
        loop {
            if self.cancelled.load(Ordering::Acquire) {
                return Err(FetchChunkErr::Other("cancelled".to_owned()));
            }
            match reader.read(&mut scratch) {
                Ok(0) => break,
                Ok(n) => {
                    let remaining = expected_len.saturating_sub(out.len());
                    if remaining == 0 {
                        break;
                    }
                    out.extend_from_slice(&scratch[..n.min(remaining)]);
                    if out.len() >= expected_len {
                        break;
                    }
                }
                Err(e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
                Err(e) => return Err(FetchChunkErr::Other(format!("chunk body read error: {e}"))),
            }
        }
        if out.is_empty() {
            return Err(FetchChunkErr::Other("empty chunk body".to_owned()));
        }
        Ok(out)
    }
}

enum FetchChunkErr {
    RateLimited {
        status: u16,
        retry_after_ms: Option<u64>,
    },
    Other(String),
}

fn parse_retry_after_ms(header: &str) -> Option<u64> {
    let secs = header.trim().parse::<u64>().ok()?;
    Some(secs.saturating_mul(1000).min(MAX_RETRY_AFTER_MS))
}

fn touch_lru(order: &mut VecDeque<u64>, idx: u64) {
    if let Some(pos) = order.iter().position(|&v| v == idx) {
        order.remove(pos);
    }
    order.push_back(idx);
}

fn evict_if_needed(st: &mut CacheState, cursor: u64) {
    let protect_end = cursor.saturating_add(PREFETCH_AHEAD_CHUNKS);
    let mut ready_count = st
        .chunks
        .values()
        .filter(|slot| matches!(slot, ChunkSlot::Ready(_)))
        .count();

    let mut scanned = 0;
    let max_scan = st.access_order.len();
    while ready_count > MAX_CACHED_CHUNKS && scanned < max_scan {
        scanned += 1;
        let Some(candidate) = st.access_order.pop_front() else {
            break;
        };
        // Never evict chunks inside the active read-ahead window or chunk 0 (MKV header).
        if candidate == 0 || (candidate >= cursor && candidate < protect_end) {
            st.access_order.push_back(candidate);
            continue;
        }
        if matches!(st.chunks.get(&candidate), Some(ChunkSlot::Ready(_))) {
            st.chunks.remove(&candidate);
            ready_count -= 1;
        }
    }
}

// ============================================================================
// Local HTTP/1.1 Range Request Handler (for libmpv)
// ============================================================================

fn handle_client_connection(
    mut stream: TcpStream,
    sessions: Arc<Mutex<HashMap<String, Arc<StreamSession>>>>,
) {
    let Ok(cloned) = stream.try_clone() else {
        return;
    };
    let mut reader = BufReader::new(cloned);

    let mut request_line = String::new();
    if reader.read_line(&mut request_line).unwrap_or(0) == 0 {
        return;
    }
    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let path = parts.next().unwrap_or("");

    let mut range_header: Option<String> = None;
    loop {
        let mut line = String::new();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => break,
            Ok(_) => {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    break;
                }
                if let Some((k, v)) = trimmed.split_once(':')
                    && k.trim().eq_ignore_ascii_case("range")
                {
                    range_header = Some(v.trim().to_owned());
                }
            }
        }
    }

    if method != "GET" && method != "HEAD" {
        let _ = write_simple_response(&mut stream, 405, "Method Not Allowed");
        return;
    }

    let Some(token) = path.strip_prefix("/s/") else {
        let _ = write_simple_response(&mut stream, 404, "Not Found");
        return;
    };
    let session = sessions
        .lock()
        .ok()
        .and_then(|map| map.get(token).cloned());
    let Some(session) = session else {
        let _ = write_simple_response(&mut stream, 404, "Not Found");
        return;
    };

    let total = session.total_size;
    let (start, end, is_partial) = match range_header.as_deref() {
        Some(hdr) => match parse_http_range(hdr, total) {
            Some((s, e)) => (s, e, true),
            None => {
                let resp = format!(
                    "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{total}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"
                );
                let _ = stream.write_all(resp.as_bytes());
                return;
            }
        },
        None => (0, total - 1, false),
    };

    let content_len = end - start + 1;
    let header = if is_partial {
        format!(
            "HTTP/1.1 206 Partial Content\r\n\
             Content-Type: {}\r\n\
             Accept-Ranges: bytes\r\n\
             Content-Range: bytes {start}-{end}/{total}\r\n\
             Content-Length: {content_len}\r\n\
             Connection: close\r\n\r\n",
            session.content_type
        )
    } else {
        format!(
            "HTTP/1.1 200 OK\r\n\
             Content-Type: {}\r\n\
             Accept-Ranges: bytes\r\n\
             Content-Length: {content_len}\r\n\
             Connection: close\r\n\r\n",
            session.content_type
        )
    };

    if stream.write_all(header.as_bytes()).is_err() || method == "HEAD" {
        return;
    }

    let mut pos = start;
    while pos <= end {
        if session.cancelled.load(Ordering::Acquire) {
            break;
        }
        let chunk_idx = pos / CHUNK_SIZE;
        let offset_in_chunk = (pos % CHUNK_SIZE) as usize;
        let Ok(chunk) = session.get_chunk(chunk_idx) else {
            break;
        };
        if offset_in_chunk >= chunk.len() {
            break;
        }
        let remaining_req = (end - pos + 1) as usize;
        let available = (chunk.len() - offset_in_chunk).min(remaining_req);
        if stream
            .write_all(&chunk[offset_in_chunk..offset_in_chunk + available])
            .is_err()
        {
            // Client closed socket (e.g. mpv initiated a seek); exit cleanly.
            break;
        }
        pos += available as u64;
    }
}

fn write_simple_response(stream: &mut TcpStream, code: u16, reason: &str) -> std::io::Result<()> {
    let resp = format!("HTTP/1.1 {code} {reason}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    stream.write_all(resp.as_bytes())
}

fn parse_http_range(header: &str, total: u64) -> Option<(u64, u64)> {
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
// Unit Tests
// ============================================================================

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
    fn end_to_end_chunked_proxy_serves_ranges_and_tail_seek() {
        // Spin up a local Range-capable upstream mock serving 5 MiB deterministic payload.
        let payload_len: usize = 5 * 1024 * 1024 + 1234;
        let payload: Arc<Vec<u8>> = Arc::new(
            (0..payload_len)
                .map(|i| ((i.wrapping_mul(31).wrapping_add(7)) & 0xFF) as u8)
                .collect(),
        );

        let upstream = TcpListener::bind("127.0.0.1:0").unwrap();
        let upstream_addr = upstream.local_addr().unwrap();
        let stop_upstream = Arc::new(AtomicBool::new(false));
        let stop_flag = Arc::clone(&stop_upstream);
        let up_payload = Arc::clone(&payload);
        let _ = upstream.set_nonblocking(true);

        let up_thread = thread::spawn(move || {
            while !stop_flag.load(Ordering::Acquire) {
                match upstream.accept() {
                    Ok((mut conn, _)) => {
                        let _ = conn.set_nonblocking(false);
                        let data = Arc::clone(&up_payload);
                        thread::spawn(move || {
                            let Ok(cloned) = conn.try_clone() else {
                                return;
                            };
                            let mut reader = BufReader::new(cloned);
                            let mut line = String::new();
                            let _ = reader.read_line(&mut line);
                            let mut range_hdr = None;
                            loop {
                                let mut h = String::new();
                                if reader.read_line(&mut h).unwrap_or(0) == 0 || h.trim().is_empty()
                                {
                                    break;
                                }
                                if let Some((k, v)) = h.trim().split_once(':')
                                    && k.trim().eq_ignore_ascii_case("range")
                                {
                                    range_hdr = Some(v.trim().to_owned());
                                }
                            }
                            let total = data.len() as u64;
                            let (s, e) = range_hdr
                                .as_deref()
                                .and_then(|r| parse_http_range(r, total))
                                .unwrap_or((0, total - 1));
                            let len = e - s + 1;
                            let resp = format!(
                                "HTTP/1.1 206 Partial Content\r\nContent-Type: video/x-matroska\r\nContent-Range: bytes {s}-{e}/{total}\r\nContent-Length: {len}\r\nConnection: close\r\n\r\n"
                            );
                            let _ = conn.write_all(resp.as_bytes());
                            let _ = conn.write_all(&data[s as usize..=e as usize]);
                        });
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(10));
                    }
                    Err(_) => break,
                }
            }
        });

        let upstream_url = format!("http://{upstream_addr}/video.mkv");
        let handle = proxy_stream_url(&upstream_url).expect("proxy should register upstream");

        // 1. Read across a 2 MiB chunk boundary
        let client = Agent::new_with_defaults();
        let start = (CHUNK_SIZE - 512) as usize;
        let end = (CHUNK_SIZE + 1024) as usize;
        let mut r1 = client
            .get(handle.local_url())
            .header("Range", &format!("bytes={start}-{end}"))
            .call()
            .expect("cross-chunk range GET should succeed");
        assert_eq!(r1.status().as_u16(), 206);
        let b1 = r1.body_mut().read_to_vec().unwrap();
        assert_eq!(b1, &payload[start..=end]);

        // 2. Tail seek (simulating MKV Cues read at EOF)
        let tail_start = payload_len - 4096;
        let mut r2 = client
            .get(handle.local_url())
            .header("Range", &format!("bytes={tail_start}-"))
            .call()
            .expect("tail range GET should succeed");
        assert_eq!(r2.status().as_u16(), 206);
        let b2 = r2.body_mut().read_to_vec().unwrap();
        assert_eq!(b2, &payload[tail_start..]);

        drop(handle);
        stop_upstream.store(true, Ordering::Release);
        let _ = up_thread.join();
    }
}
