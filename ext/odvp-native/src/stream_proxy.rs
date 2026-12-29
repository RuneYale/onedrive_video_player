/*!
 * [INPUT]: depends on std::net/sync/thread, ureq::Agent, and crate::proxy_net
 * [OUTPUT]: exports StreamProxyHandle, proxy_stream_url(), prewarm_stream_url(), and warm_start_proxy() providing a local 127.0.0.1 multi-connection HTTP Range prefetch proxy
 * [POS]: high-throughput streaming accelerator inside ext/odvp-native eliminating single-TCP OneDrive CDN throttling, seek stalls, and episode-switch latency
 * [PROTOCOL]: Update this header on change, then check GEMINI.md
 */

use std::collections::{HashMap, VecDeque};
use std::io::{BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Condvar, Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

use ureq::Agent;

use crate::proxy_net::{
    MAX_RETRY_AFTER_MS, UPSTREAM_USER_AGENT, build_http_agent, format_range_response_header,
    parse_http_range, parse_retry_after_ms, probe_upstream, read_local_http_request,
    write_simple_response,
};

const CHUNK_SIZE: u64 = 2 * 1024 * 1024; // 2 MiB per concurrent Range request
const PREFETCH_WORKERS: usize = 10;
const PREFETCH_AHEAD_CHUNKS: u64 = 48; // 96 MiB read-ahead sliding window
const MAX_CACHED_CHUNKS: usize = 96; // 192 MiB hard memory cap per session
const CHUNK_MAX_RETRIES: usize = 4;
const PREWARM_TTL: Duration = Duration::from_secs(90);
const MAX_PREWARM_ENTRIES: usize = 2;
const KEEPALIVE_IDLE_TIMEOUT: Duration = Duration::from_secs(15);

// ============================================================================
// Global Singleton Localhost Proxy Server & Pre-warm Registry
// ============================================================================

struct PrewarmEntry {
    token: String,
    session: Arc<StreamSession>,
    created_at: Instant,
}

struct ProxyServer {
    addr: SocketAddr,
    agent: Agent,
    sessions: Arc<Mutex<HashMap<String, Arc<StreamSession>>>>,
    prewarmed: Mutex<HashMap<String, PrewarmEntry>>,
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

/// Ensures the localhost proxy listener and TLS HTTP pool are initialized.
pub(crate) fn warm_start_proxy() {
    let _ = PROXY.get_or_init(ProxyServer::start);
}

/// Pre-warms an HTTP(S) media URL in the background (256 KiB head probe + MKV tail Cues
/// + initial chunks) so a subsequent `proxy_stream_url(url)` claims it with 0ms wait.
pub(crate) fn prewarm_stream_url(url: &str) {
    let trimmed = url.trim();
    if !(trimmed.starts_with("http://") || trimmed.starts_with("https://")) {
        return;
    }
    let url_owned = trimmed.to_owned();
    let _ = thread::Builder::new()
        .name("odvp-proxy-prewarm".to_owned())
        .spawn(move || {
            let Ok(server) = PROXY.get_or_init(ProxyServer::start).as_ref() else {
                return;
            };
            // Skip if already pre-warmed and fresh.
            if let Ok(mut pw) = server.prewarmed.lock() {
                purge_expired_prewarms(&mut pw, &server.sessions);
                if let Some(existing) = pw.get(&url_owned)
                    && !existing.session.cancelled.load(Ordering::Acquire)
                {
                    return;
                }
            }
            let Ok(probe) = probe_upstream(&server.agent, &url_owned) else {
                return;
            };
            if probe.total_size < CHUNK_SIZE / 2 {
                return;
            }
            let (token, session) = server.register_session(probe);
            if let Ok(mut pw) = server.prewarmed.lock() {
                purge_expired_prewarms(&mut pw, &server.sessions);
                while pw.len() >= MAX_PREWARM_ENTRIES {
                    if let Some(oldest_key) = pw
                        .iter()
                        .min_by_key(|(_, e)| e.created_at)
                        .map(|(k, _)| k.clone())
                    {
                        if let Some(evicted) = pw.remove(&oldest_key) {
                            evicted.session.cancel();
                            if let Ok(mut map) = server.sessions.lock() {
                                map.remove(&evicted.token);
                            }
                        }
                    } else {
                        break;
                    }
                }
                pw.insert(
                    url_owned,
                    PrewarmEntry {
                        token,
                        session,
                        created_at: Instant::now(),
                    },
                );
            }
        });
}

/// Registers an HTTP(S) media URL with the local multi-connection Range proxy.
/// Claims an existing pre-warmed session in 0ms when available; otherwise runs a
/// single-RTT 256 KiB head probe that seeds initial header bytes immediately.
pub(crate) fn proxy_stream_url(url: &str) -> Result<StreamProxyHandle, String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("not an HTTP(S) URL".to_owned());
    }
    let server = PROXY
        .get_or_init(ProxyServer::start)
        .as_ref()
        .map_err(|e| e.clone())?;

    // Fast path: claim a fresh pre-warmed session with 0ms network latency.
    if let Ok(mut pw) = server.prewarmed.lock() {
        purge_expired_prewarms(&mut pw, &server.sessions);
        if let Some(entry) = pw.remove(url)
            && !entry.session.cancelled.load(Ordering::Acquire)
        {
            let local_url = format!("http://{}/s/{}", server.addr, entry.token);
            log::info!(
                "odvp-native: claimed pre-warmed stream ({:.1} MiB) via {local_url}",
                entry.session.total_size as f64 / (1024.0 * 1024.0),
            );
            return Ok(StreamProxyHandle {
                local_url,
                token: entry.token,
                session: entry.session,
                sessions: Arc::clone(&server.sessions),
            });
        }
    }

    let probe = probe_upstream(&server.agent, url)?;
    if probe.total_size < CHUNK_SIZE / 2 {
        return Err("stream too small to benefit from chunked proxy".to_owned());
    }

    let total_size = probe.total_size;
    let (token, session) = server.register_session(probe);
    let local_url = format!("http://{}/s/{token}", server.addr);
    log::info!(
        "odvp-native: proxying stream ({:.1} MiB, {} workers) via {local_url}",
        total_size as f64 / (1024.0 * 1024.0),
        PREFETCH_WORKERS
    );

    Ok(StreamProxyHandle {
        local_url,
        token,
        session,
        sessions: Arc::clone(&server.sessions),
    })
}

fn purge_expired_prewarms(
    prewarmed: &mut HashMap<String, PrewarmEntry>,
    sessions: &Mutex<HashMap<String, Arc<StreamSession>>>,
) {
    let now = Instant::now();
    let expired: Vec<String> = prewarmed
        .iter()
        .filter(|(_, e)| {
            now.duration_since(e.created_at) >= PREWARM_TTL
                || e.session.cancelled.load(Ordering::Acquire)
        })
        .map(|(k, _)| k.clone())
        .collect();
    for key in expired {
        if let Some(entry) = prewarmed.remove(&key) {
            entry.session.cancel();
            if let Ok(mut map) = sessions.lock() {
                map.remove(&entry.token);
            }
        }
    }
}

impl ProxyServer {
    fn start() -> Result<Self, String> {
        let listener = TcpListener::bind("127.0.0.1:0")
            .map_err(|e| format!("failed to bind local stream proxy: {e}"))?;
        let addr = listener
            .local_addr()
            .map_err(|e| format!("failed to read local proxy address: {e}"))?;
        let agent = build_http_agent(PREFETCH_WORKERS + 2);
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
            prewarmed: Mutex::new(HashMap::new()),
            next_id: AtomicU64::new(0),
        })
    }

    fn register_session(&self, probe: crate::proxy_net::UpstreamProbe) -> (String, Arc<StreamSession>) {
        let id = self.next_id.fetch_add(1, Ordering::Relaxed) + 1;
        let nonce = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let token = format!("{id:x}-{nonce:x}");

        let session = StreamSession::new(
            self.agent.clone(),
            probe.resolved_url,
            probe.total_size,
            probe.content_type,
            probe.head_bytes,
        );
        if let Ok(mut map) = self.sessions.lock() {
            map.insert(token.clone(), Arc::clone(&session));
        }
        session.spawn_workers();
        (token, session)
    }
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
    /// Instant 0ms head bytes seeded from the initial 256 KiB probe.
    head_bytes: Arc<Vec<u8>>,
    cancelled: AtomicBool,
    cursor_chunk: AtomicU64,
    /// Monotonic generation incremented on large seeks to abort stale in-flight fetches.
    seek_gen: AtomicU64,
    state: Mutex<CacheState>,
    cond: Condvar,
}

impl StreamSession {
    fn new(
        agent: Agent,
        url: String,
        total_size: u64,
        content_type: String,
        head_bytes: Vec<u8>,
    ) -> Arc<Self> {
        let total_chunks = total_size.div_ceil(CHUNK_SIZE).max(1);
        let mut urgent = VecDeque::new();
        // MKV optimization: warm chunk 0 (EBML/Tracks) AND the final chunk (Cues seek table) first.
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
            head_bytes: Arc::new(head_bytes),
            cancelled: AtomicBool::new(false),
            cursor_chunk: AtomicU64::new(0),
            seek_gen: AtomicU64::new(0),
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

    fn is_chunk_stale(&self, chunk_idx: u64, started_gen: u64) -> bool {
        if self.seek_gen.load(Ordering::Acquire) == started_gen {
            return false;
        }
        if chunk_idx == 0 || chunk_idx + 1 == self.total_chunks {
            return false;
        }
        let cursor = self.cursor_chunk.load(Ordering::Acquire);
        !(chunk_idx >= cursor && chunk_idx < cursor.saturating_add(PREFETCH_AHEAD_CHUNKS))
    }

    /// Reads chunk `chunk_idx`, prioritizing it ahead of prefetch chunks and
    /// waking background workers to pivot immediately on seeks.
    fn get_chunk(&self, chunk_idx: u64) -> Result<Arc<Vec<u8>>, String> {
        if chunk_idx >= self.total_chunks {
            return Err("chunk index out of range".to_owned());
        }
        let prev_cursor = self.cursor_chunk.swap(chunk_idx, Ordering::AcqRel);

        let mut st = self
            .state
            .lock()
            .map_err(|_| "cache lock poisoned".to_owned())?;

        // On a large seek jump, bump seek_gen so workers abort obsolete downloads within <50ms.
        if chunk_idx.abs_diff(prev_cursor) > 4 {
            self.seek_gen.fetch_add(1, Ordering::AcqRel);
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
                    st.chunks.remove(&chunk_idx);
                    return Err(msg);
                }
                Some(ChunkSlot::InFlight) => {}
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

    fn pick_next_chunk(&self) -> Option<(u64, u64)> {
        let mut st = self.state.lock().ok()?;
        loop {
            if self.cancelled.load(Ordering::Acquire) {
                return None;
            }
            let epoch = self.seek_gen.load(Ordering::Acquire);
            while let Some(idx) = st.urgent.pop_front() {
                if idx < self.total_chunks && !st.chunks.contains_key(&idx) {
                    st.chunks.insert(idx, ChunkSlot::InFlight);
                    return Some((idx, epoch));
                }
            }
            let cursor = self.cursor_chunk.load(Ordering::Acquire);
            let end = (cursor + PREFETCH_AHEAD_CHUNKS).min(self.total_chunks);
            for idx in cursor..end {
                if let std::collections::hash_map::Entry::Vacant(e) = st.chunks.entry(idx) {
                    e.insert(ChunkSlot::InFlight);
                    return Some((idx, epoch));
                }
            }
            let (guard, _) = self.cond.wait_timeout(st, Duration::from_millis(500)).ok()?;
            st = guard;
        }
    }

    fn worker_loop(&self) {
        while let Some((chunk_idx, started_gen)) = self.pick_next_chunk() {
            if self.cancelled.load(Ordering::Acquire) {
                break;
            }
            let fetched = self.fetch_chunk_with_retry(chunk_idx, started_gen);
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
                Err(FetchChunkErr::Stale) => {
                    // Aborted because a seek moved the window; remove InFlight so future seeks can retry.
                    st.chunks.remove(&chunk_idx);
                }
                Err(FetchChunkErr::Other(err)) => {
                    log::warn!("odvp-native: proxy chunk #{chunk_idx} failed: {err}");
                    st.chunks.insert(chunk_idx, ChunkSlot::Failed(err));
                }
                Err(FetchChunkErr::RateLimited { status, .. }) => {
                    let err = format!("upstream rate-limited (HTTP {status})");
                    log::warn!("odvp-native: proxy chunk #{chunk_idx} failed: {err}");
                    st.chunks.insert(chunk_idx, ChunkSlot::Failed(err));
                }
            }
            self.cond.notify_all();
        }
    }

    fn fetch_chunk_with_retry(
        &self,
        chunk_idx: u64,
        started_gen: u64,
    ) -> Result<Vec<u8>, FetchChunkErr> {
        let (start, end) = self
            .chunk_bounds(chunk_idx)
            .ok_or_else(|| FetchChunkErr::Other("chunk out of file bounds".to_owned()))?;
        let expected_len = (end - start + 1) as usize;
        let range_header = format!("bytes={start}-{end}");
        let mut last_err = FetchChunkErr::Other(String::new());

        for attempt in 0..CHUNK_MAX_RETRIES {
            if self.cancelled.load(Ordering::Acquire) {
                return Err(FetchChunkErr::Other("cancelled".to_owned()));
            }
            if self.is_chunk_stale(chunk_idx, started_gen) {
                return Err(FetchChunkErr::Stale);
            }
            match self.fetch_range_once(chunk_idx, started_gen, &range_header, expected_len) {
                Ok(buf) => return Ok(buf),
                Err(FetchChunkErr::Stale) => return Err(FetchChunkErr::Stale),
                Err(FetchChunkErr::RateLimited {
                    status,
                    retry_after_ms,
                }) => {
                    last_err = FetchChunkErr::RateLimited {
                        status,
                        retry_after_ms,
                    };
                    if attempt + 1 < CHUNK_MAX_RETRIES {
                        let fallback_ms = 500u64.saturating_mul(1 << attempt);
                        let delay_ms = retry_after_ms.unwrap_or(fallback_ms).min(MAX_RETRY_AFTER_MS);
                        if !self.sleep_cancellable(delay_ms, chunk_idx, started_gen) {
                            return Err(FetchChunkErr::Stale);
                        }
                    }
                }
                Err(FetchChunkErr::Other(err)) => {
                    last_err = FetchChunkErr::Other(err);
                    if attempt + 1 < CHUNK_MAX_RETRIES
                        && !self.sleep_cancellable(
                            200u64.saturating_mul(1 << attempt),
                            chunk_idx,
                            started_gen,
                        )
                    {
                        return Err(FetchChunkErr::Stale);
                    }
                }
            }
        }
        Err(last_err)
    }

    fn sleep_cancellable(&self, total_ms: u64, chunk_idx: u64, started_gen: u64) -> bool {
        let mut remaining = total_ms;
        while remaining > 0 && !self.cancelled.load(Ordering::Acquire) {
            if self.is_chunk_stale(chunk_idx, started_gen) {
                return false;
            }
            let step = remaining.min(50);
            thread::sleep(Duration::from_millis(step));
            remaining -= step;
        }
        true
    }

    fn fetch_range_once(
        &self,
        chunk_idx: u64,
        started_gen: u64,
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
            if self.is_chunk_stale(chunk_idx, started_gen) {
                return Err(FetchChunkErr::Stale);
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
    Stale,
    RateLimited {
        status: u16,
        retry_after_ms: Option<u64>,
    },
    Other(String),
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
// Local HTTP/1.1 Keep-Alive Range Request Handler (for libmpv)
// ============================================================================

fn handle_client_connection(
    mut stream: TcpStream,
    sessions: Arc<Mutex<HashMap<String, Arc<StreamSession>>>>,
) {
    let _ = stream.set_read_timeout(Some(KEEPALIVE_IDLE_TIMEOUT));
    let Ok(cloned) = stream.try_clone() else {
        return;
    };
    let mut reader = BufReader::new(cloned);

    loop {
        let Some(req) = read_local_http_request(&mut reader) else {
            return;
        };
        if req.method != "GET" && req.method != "HEAD" {
            let _ = write_simple_response(&mut stream, 405, "Method Not Allowed");
            return;
        }
        let Some(token) = req.path.strip_prefix("/s/") else {
            let _ = write_simple_response(&mut stream, 404, "Not Found");
            return;
        };
        let Some(session) = sessions.lock().ok().and_then(|map| map.get(token).cloned()) else {
            let _ = write_simple_response(&mut stream, 404, "Not Found");
            return;
        };

        let total = session.total_size;
        let (start, end, is_partial) = match req.range_header.as_deref() {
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

        let keep_alive = !req.wants_close;
        let header = format_range_response_header(
            &session.content_type,
            start,
            end,
            total,
            is_partial,
            keep_alive,
        );
        if stream.write_all(header.as_bytes()).is_err() {
            return;
        }
        if req.method == "HEAD" {
            if !keep_alive {
                return;
            }
            continue;
        }

        let mut pos = start;
        let head_len = session.head_bytes.len() as u64;
        while pos <= end {
            if session.cancelled.load(Ordering::Acquire) {
                return;
            }
            // Instant 0ms fast path: serve initial header bytes directly from the 256 KiB probe.
            if pos < head_len {
                let offset = pos as usize;
                let available = (head_len - pos).min(end - pos + 1) as usize;
                if stream
                    .write_all(&session.head_bytes[offset..offset + available])
                    .is_err()
                {
                    return;
                }
                pos += available as u64;
                continue;
            }

            let chunk_idx = pos / CHUNK_SIZE;
            let offset_in_chunk = (pos % CHUNK_SIZE) as usize;
            let Ok(chunk) = session.get_chunk(chunk_idx) else {
                return;
            };
            if offset_in_chunk >= chunk.len() {
                return;
            }
            let remaining_req = (end - pos + 1) as usize;
            let available = (chunk.len() - offset_in_chunk).min(remaining_req);
            if stream
                .write_all(&chunk[offset_in_chunk..offset_in_chunk + available])
                .is_err()
            {
                return;
            }
            pos += available as u64;
        }

        if !keep_alive {
            return;
        }
    }
}
