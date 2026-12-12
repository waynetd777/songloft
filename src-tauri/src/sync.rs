// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

//! Sync with the tablets, on the Mac: a small HTTP server on the home network, announced over Bonjour
//! as `_songloft._tcp`, that the tablets paired with this Mac sync through. The songs and sets are
//! merged by the page (src/sync.ts, src/syncHost.ts), which owns them: a request is passed to it as an
//! event, and its answer goes back. Two-edged-sword's sync.rs, without its journal.
//!
//! The server runs only while a tablet is paired or a pairing code is showing, and answers only
//! addresses on the home network.
//!
//! Pairing: the Mac shows a six-digit code for two minutes. The tablet and the Mac agree a key with it
//! (sync_crypto.rs, SPAKE2): five wrong tries and the code is gone. The key is kept per device in
//! sync-devices.json, and every request and reply after that is encrypted with it. Forgetting a
//! device drops its key.

use crate::sync_crypto as crypto;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::net::IpAddr;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager};

pub const SERVICE: &str = "_songloft._tcp.local.";
/// The port asked for first, so a firewall rule stays put; any free one if it stays taken. Not
/// two-edged-sword's 47615, so both can run on one Mac.
pub const PORT: u16 = 47616;
/// How long a pairing code works, and how many wrong tries it takes.
const CODE_FOR: u64 = 2 * 60_000;
const MAX_TRIES: u32 = 5;
/// The most a pairing or hello request may carry; a sync carries the whole library.
const SMALL: usize = 4096;
const BIG: usize = 64_000_000;
/// How long the port is waited for when a server that has just stopped may still hold it.
const PORT_TRIES: u32 = 6;
/// How long the page has to answer a sync.
const PAGE_WAIT: Duration = Duration::from_secs(20);

#[derive(Serialize, Deserialize, Clone)]
pub struct Device {
    pub id: String,
    pub name: String,
    /// The key agreed when it paired (hex).
    #[serde(default)]
    key: String,
    pub paired: u64,
    pub seen: u64,
    /// The highest request counter taken from it: a request with one no higher is a replay.
    #[serde(default)]
    ctr: u64,
    /// How its syncs are going (src/syncStatus.ts): when one last worked, and then how many items
    /// this Mac sent it and took from it; the last failure since, if any, and when.
    #[serde(default)]
    ok: u64,
    #[serde(default)]
    sent: u64,
    #[serde(default)]
    received: u64,
    #[serde(default)]
    err: String,
    #[serde(default)]
    err_at: u64,
    #[serde(default)]
    red: bool,
}

impl Device {
    fn key(&self) -> Option<Vec<u8>> {
        crypto::unhex(&self.key).filter(|k| k.len() == 32)
    }
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    id: String,
    name: String,
    paired: u64,
    seen: u64,
    ok: u64,
    sent: u64,
    received: u64,
    err: String,
    err_at: u64,
    red: bool,
}

/// The pairing code showing: until when (ms), wrong tries so far, and the pairings begun with it (by
/// session), waiting for the tablet's proof.
struct Code {
    code: String,
    until: u64,
    tries: u32,
    sessions: HashMap<String, (crypto::Shared, u64)>,
}

/// The server while it runs.
struct Running {
    port: u16,
    stop: Arc<AtomicBool>,
    /// Kept so the Bonjour announcement lasts as long as the server.
    mdns: Option<mdns_sd::ServiceDaemon>,
}

#[derive(Default)]
pub struct Sync {
    data: Mutex<Option<PathBuf>>,
    app: Mutex<Option<AppHandle>>,
    /// Held across every read-modify-write of sync-devices.json.
    devices_lock: Mutex<()>,
    code: Mutex<Option<Code>>,
    /// Syncs waiting for the page's merge, by number.
    waiting: Mutex<HashMap<u64, mpsc::Sender<serde_json::Value>>>,
    /// Devices with a sync under way: one each at a time.
    busy: Mutex<HashSet<String>>,
    next: Mutex<u64>,
    running: Mutex<Option<Running>>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn random_hex(bytes: usize) -> Result<String, String> {
    crypto::random(bytes).map(|b| crypto::hex(&b))
}

/// This Mac's address on the home network, for typing into a tablet that doesn't find it: the one a
/// connection out would use (connecting a UDP socket sends nothing).
pub fn local_ip() -> String {
    std::net::UdpSocket::bind("0.0.0.0:0")
        .and_then(|s| s.connect("192.0.2.1:9").and_then(|_| s.local_addr()))
        .map(|a| a.ip().to_string())
        .unwrap_or_default()
}

/// This computer's name as people know it ("Anna's MacBook Air"; on Windows, the PC's name).
pub fn computer_name() -> String {
    #[cfg(windows)]
    if let Some(s) = std::env::var("COMPUTERNAME")
        .ok()
        .filter(|s| !s.trim().is_empty())
    {
        return s.trim().to_string();
    }
    #[cfg(not(windows))]
    if let Ok(o) = std::process::Command::new("scutil")
        .args(["--get", "ComputerName"])
        .output()
    {
        let s = String::from_utf8_lossy(&o.stdout).trim().to_string();
        if !s.is_empty() {
            return s;
        }
    }
    "Songloft".into()
}

/// An address on the home network (or this Mac): the only ones answered.
pub fn home_network(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(a) => a.is_private() || a.is_loopback() || a.is_link_local(),
        IpAddr::V6(a) => {
            let s = a.segments()[0];
            a.is_loopback()
                || (s & 0xffc0) == 0xfe80
                || (s & 0xfe00) == 0xfc00
                || a.to_ipv4_mapped()
                    .is_some_and(|v| home_network(IpAddr::V4(v)))
        }
    }
}

impl Sync {
    fn devices_path(&self) -> Option<PathBuf> {
        self.data
            .lock()
            .unwrap()
            .as_ref()
            // A debug build (make app-dev) runs beside the installed app with its own library, so its
            // pairings are its own too: a tablet paired with one never syncs with the other's songs.
            .map(|d| {
                d.join(if cfg!(debug_assertions) {
                    "sync-devices-debug.json"
                } else {
                    "sync-devices.json"
                })
            })
    }

    pub fn devices(&self) -> Vec<Device> {
        let all: Vec<Device> = self
            .devices_path()
            .and_then(|p| std::fs::read_to_string(p).ok())
            .and_then(|t| serde_json::from_str(&t).ok())
            .unwrap_or_default();
        all.into_iter().filter(|d| d.key().is_some()).collect()
    }

    fn save_devices(&self, ds: &[Device]) {
        if let Some(p) = self.devices_path() {
            if let Err(e) = crate::store::write_atomic(
                &p,
                &serde_json::to_string_pretty(ds).unwrap_or_default(),
            ) {
                eprintln!("sync: couldn't save the devices: {e}");
            }
        }
    }

    /// Reads the devices, changes them, and saves them if `f` says so, all under one lock.
    fn with_devices<T>(&self, f: impl FnOnce(&mut Vec<Device>) -> (T, bool)) -> T {
        let _held = self.devices_lock.lock().unwrap_or_else(|e| e.into_inner());
        let mut ds = self.devices();
        let (out, changed) = f(&mut ds);
        if changed {
            self.save_devices(&ds);
        }
        out
    }

    pub fn infos(&self) -> Vec<DeviceInfo> {
        self.devices()
            .into_iter()
            .map(|d| DeviceInfo {
                id: d.id,
                name: d.name,
                paired: d.paired,
                seen: d.seen,
                ok: d.ok,
                sent: d.sent,
                received: d.received,
                err: d.err,
                err_at: d.err_at,
                red: d.red,
            })
            .collect()
    }

    pub fn forget(self: &Arc<Self>, id: &str) {
        self.with_devices(|ds| {
            ds.retain(|d| d.id != id);
            ((), true)
        });
        self.update();
    }

    fn code_showing(&self) -> bool {
        self.code
            .lock()
            .unwrap()
            .as_ref()
            .is_some_and(|c| now_ms() < c.until)
    }

    /// A new pairing code, good for two minutes; the server is started for it if need be.
    pub fn new_code(self: &Arc<Self>) -> Result<String, String> {
        let b = crypto::random(4)?;
        let code = format!(
            "{:06}",
            u32::from_le_bytes([b[0], b[1], b[2], b[3]]) % 1_000_000
        );
        let until = now_ms() + CODE_FOR;
        *self.code.lock().unwrap() = Some(Code {
            code: code.clone(),
            until,
            tries: 0,
            sessions: HashMap::new(),
        });
        self.update();
        if self.port() == 0 {
            return Err(
                "This computer couldn't start listening for phones and tablets on this network."
                    .into(),
            );
        }
        // Gone when it runs out, and the server with it if nothing is paired.
        let me = self.clone();
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(CODE_FOR + 1000));
            let mut c = me.code.lock().unwrap();
            if c.as_ref().is_some_and(|c| c.until == until) {
                *c = None;
                drop(c);
                me.update();
            }
        });
        Ok(code)
    }

    /// The code no longer shown (the dialog closed).
    pub fn cancel_code(self: &Arc<Self>) {
        *self.code.lock().unwrap() = None;
        self.update();
    }

    pub fn port(&self) -> u16 {
        self.running.lock().unwrap().as_ref().map_or(0, |r| r.port)
    }

    /// The page's answer to a sync request.
    pub fn reply(&self, rid: u64, merged: serde_json::Value) {
        if let Some(tx) = self.waiting.lock().unwrap().remove(&rid) {
            let _ = tx.send(merged);
        }
    }

    /// Starts the server and its announcement when a device is paired or a code is showing; stops
    /// them when neither.
    fn update(self: &Arc<Self>) {
        // Decided under the lock it acts under, so two calls at once can't stop a server one of them
        // wants.
        let mut running = self.running.lock().unwrap();
        let wanted = self.code_showing() || !self.devices().is_empty();
        if wanted && running.is_none() {
            *running = self.listen();
        } else if !wanted {
            if let Some(r) = running.take() {
                r.stop.store(true, Ordering::SeqCst);
                if let Some(m) = r.mdns {
                    let _ = m.shutdown();
                }
            }
        }
    }

    fn listen(self: &Arc<Self>) -> Option<Running> {
        let app = self.app.lock().unwrap().clone()?;
        // A server stopped a moment ago lets go of the port within its next wait, so try again
        // briefly before settling for another.
        let mut server = tiny_http::Server::http(("0.0.0.0", PORT));
        for _ in 1..PORT_TRIES {
            if server.is_ok() {
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
            server = tiny_http::Server::http(("0.0.0.0", PORT));
        }
        let server = server
            .or_else(|_| tiny_http::Server::http(("0.0.0.0", 0)))
            .ok()?;
        let port = server.server_addr().to_ip().map(|a| a.port()).unwrap_or(0);
        let stop = Arc::new(AtomicBool::new(false));
        // One thread takes the requests and hands each to its own, so a request that stalls (a tablet
        // that falls asleep part-way through sending) holds up nothing else. The listener closes
        // when this thread stops.
        {
            let (stop, sync) = (stop.clone(), self.clone());
            std::thread::spawn(move || {
                while !stop.load(Ordering::SeqCst) {
                    if let Ok(Some(req)) = server.recv_timeout(Duration::from_millis(100)) {
                        let (app, sync) = (app.clone(), sync.clone());
                        std::thread::spawn(move || handle(&app, &sync, req));
                    }
                }
            });
        }
        Some(Running {
            port,
            stop,
            mdns: announce(port),
        })
    }
}

#[derive(Deserialize)]
struct PairStart {
    msg: String,
}

#[derive(Deserialize)]
struct PairFinish {
    session: String,
    proof: String,
    name: String,
}

/// An encrypted request's contents.
#[derive(Deserialize)]
struct Sealed {
    ctr: u64,
    #[serde(default)]
    body: serde_json::Value,
}

/// Starts sync: the server, if a device is paired; otherwise it waits for a pairing code.
pub fn start(app: &AppHandle) {
    let Ok(data) = app.path().app_data_dir() else {
        return;
    };
    let sync = app.state::<Arc<Sync>>().inner().clone();
    *sync.data.lock().unwrap() = Some(data);
    *sync.app.lock().unwrap() = Some(app.clone());
    // Debug builds: a fixed pairing code from SONGLOFT_PAIR_CODE, for testing a tablet unattended.
    if cfg!(debug_assertions) {
        if let Ok(c) = std::env::var("SONGLOFT_PAIR_CODE") {
            *sync.code.lock().unwrap() = Some(Code {
                code: c,
                until: u64::MAX,
                tries: 0,
                sessions: HashMap::new(),
            });
        }
    }
    sync.update();
}

fn announce(port: u16) -> Option<mdns_sd::ServiceDaemon> {
    let d = mdns_sd::ServiceDaemon::new().ok()?;
    // IPv4 only: the server listens on IPv4, and a tablet given an IPv6 address would be refused.
    let _ = d.disable_interface(mdns_sd::IfKind::IPv6);
    let name = computer_name();
    let host = format!("songloft-{}.local.", random_hex(4).ok()?);
    // Its address too: Android may be told only an IPv6 link-local one (fe80::), which can't be
    // connected to.
    let ip = local_ip();
    let props = [("app", "songloft"), ("v", "1"), ("ip", ip.as_str())];
    if let Ok(info) = mdns_sd::ServiceInfo::new(SERVICE, &name, &host, "", port, &props[..]) {
        let _ = d.register(info.enable_addr_auto());
    }
    Some(d)
}

fn respond_text(req: tiny_http::Request, status: u16, body: String) {
    let h = tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]).unwrap();
    let _ = req.respond(
        tiny_http::Response::from_string(body)
            .with_status_code(status)
            .with_header(h),
    );
}

fn respond(req: tiny_http::Request, status: u16, body: serde_json::Value) {
    respond_text(req, status, body.to_string())
}

fn error(req: tiny_http::Request, status: u16, msg: &str) {
    respond(req, status, serde_json::json!({ "error": msg }))
}

/// The body, if its stated length is within `max` (checked before anything is read).
fn body(req: &mut tiny_http::Request, max: usize) -> Option<String> {
    if req.body_length().is_some_and(|n| n > max) {
        return None;
    }
    let mut s = String::new();
    req.as_reader()
        .take(max as u64 + 1)
        .read_to_string(&mut s)
        .ok()?;
    (s.len() <= max).then_some(s)
}

const WRONG_CODE: &str = "That code isn't the one shown on the Mac, or it has expired.";

fn handle(app: &AppHandle, sync: &Arc<Sync>, mut req: tiny_http::Request) {
    if !req.remote_addr().is_some_and(|a| home_network(a.ip())) {
        return error(req, 403, "Only devices on the same network can sync.");
    }
    let url = req.url().to_string();
    match (req.method().clone(), url.as_str()) {
        // Found over Bonjour: the app, and its name. Nothing secret.
        (tiny_http::Method::Get, "/hello") => respond(
            req,
            200,
            serde_json::json!({"app": "songloft", "v": 1, "name": computer_name()}),
        ),
        (tiny_http::Method::Post, "/pair/start") => {
            let Some(p) =
                body(&mut req, SMALL).and_then(|b| serde_json::from_str::<PairStart>(&b).ok())
            else {
                return error(req, 400, "bad request");
            };
            let mut code = sync.code.lock().unwrap();
            let Some(c) = code.as_mut().filter(|c| now_ms() < c.until) else {
                drop(code);
                return error(req, 403, WRONG_CODE);
            };
            let (Ok((msg, shared)), Ok(session)) =
                (crypto::computer_answer(&c.code, &p.msg), random_hex(16))
            else {
                drop(code);
                return error(req, 400, "bad request");
            };
            // A few begun at once at most; the oldest go.
            c.sessions.retain(|_, (_, t)| now_ms() < *t);
            if c.sessions.len() >= 4 {
                let oldest = c
                    .sessions
                    .iter()
                    .min_by_key(|(_, (_, t))| *t)
                    .map(|(k, _)| k.clone());
                if let Some(k) = oldest {
                    c.sessions.remove(&k);
                }
            }
            c.sessions
                .insert(session.clone(), (shared, now_ms() + 60_000));
            drop(code);
            respond(
                req,
                200,
                serde_json::json!({"session": session, "msg": msg}),
            )
        }
        (tiny_http::Method::Post, "/pair/finish") => {
            let Some(p) =
                body(&mut req, SMALL).and_then(|b| serde_json::from_str::<PairFinish>(&b).ok())
            else {
                return error(req, 400, "bad request");
            };
            // The proof is checked, and the code used up or a wrong try counted, under one lock.
            let mut code = sync.code.lock().unwrap();
            let shared = code
                .as_mut()
                .filter(|c| now_ms() < c.until)
                .and_then(|c| c.sessions.remove(&p.session))
                .map(|(s, _)| s);
            let ok = shared.as_ref().is_some_and(|s| s.check_phone(&p.proof));
            let Some(shared) = shared.filter(|_| ok) else {
                let gone = code.as_mut().is_some_and(|c| {
                    c.tries += 1;
                    c.tries >= MAX_TRIES
                });
                if gone {
                    *code = None;
                    let _ = app.emit("sync-code", "tries");
                }
                drop(code);
                // Slows guessing.
                std::thread::sleep(Duration::from_secs(1));
                sync.update();
                return error(req, 403, WRONG_CODE);
            };
            *code = None;
            drop(code);
            let Ok(id) = random_hex(8) else {
                return error(req, 500, "The Mac couldn't pair.");
            };
            let d = Device {
                id: id.clone(),
                name: p.name.chars().take(60).collect(),
                key: crypto::hex(&shared.key),
                paired: now_ms(),
                seen: 0,
                ctr: 0,
                ok: 0,
                sent: 0,
                received: 0,
                err: String::new(),
                err_at: 0,
                red: false,
            };
            sync.with_devices(|ds| {
                ds.push(d);
                ((), true)
            });
            let _ = app.emit("sync-devices", ());
            respond(
                req,
                200,
                serde_json::json!({"id": id, "name": computer_name(), "proof": shared.computer_proof()}),
            )
        }
        (tiny_http::Method::Post, path @ ("/hello" | "/sync")) => sealed(app, sync, req, path),
        _ => error(req, 404, "not found"),
    }
}

/// An encrypted request from a paired device: which one is known before its body is read.
fn sealed(app: &AppHandle, sync: &Arc<Sync>, mut req: tiny_http::Request, path: &str) {
    let id = req
        .headers()
        .iter()
        .find(|h| h.field.equiv("X-Songloft-Device"))
        .map(|h| h.value.as_str().to_string())
        .unwrap_or_default();
    let Some(key) = sync
        .devices()
        .into_iter()
        .find(|d| !id.is_empty() && d.id == id)
        .and_then(|d| d.key())
    else {
        return error(req, 401, "not paired");
    };
    let Some(text) = body(&mut req, if path == "/sync" { BIG } else { SMALL }) else {
        return error(req, 413, "too large");
    };
    let Some(inner) = crypto::open(&key, &crypto::request_aad(&id, path), &text)
        .ok()
        .and_then(|p| serde_json::from_slice::<Sealed>(&p).ok())
    else {
        return error(req, 401, "not paired");
    };
    // Each request's counter is higher than the last: one sent again is refused.
    let fresh = sync.with_devices(|ds| match ds.iter_mut().find(|d| d.id == id) {
        Some(d) if inner.ctr > d.ctr => {
            d.ctr = inner.ctr;
            (true, true)
        }
        _ => (false, false),
    });
    if !fresh {
        return error(req, 409, "That request was sent before.");
    }
    let reply = |req: tiny_http::Request, body: serde_json::Value| match crypto::seal(
        &key,
        &crypto::reply_aad(&id, path, inner.ctr),
        body.to_string().as_bytes(),
    ) {
        Ok(s) => respond_text(req, 200, s),
        Err(e) => error(req, 500, &e),
    };
    if path == "/hello" {
        return reply(
            req,
            serde_json::json!({"app": "songloft", "name": computer_name()}),
        );
    }
    if !sync.busy.lock().unwrap().insert(id.clone()) {
        return error(req, 429, "A sync from this device is already under way.");
    }
    let out = sync_one(app, sync, &id, inner.body);
    sync.busy.lock().unwrap().remove(&id);
    match out {
        Ok(merged) => reply(req, merged),
        Err((status, msg, red)) => {
            // Noted for the Tablets dialog (not for a device forgotten meanwhile).
            sync.with_devices(|ds| match ds.iter_mut().find(|d| d.id == id) {
                Some(d) => {
                    (d.err, d.err_at, d.red) = (msg.clone(), now_ms(), red);
                    ((), true)
                }
                None => ((), false),
            });
            let _ = app.emit("sync-devices", ());
            respond(req, status, serde_json::json!({ "error": msg, "red": red }))
        }
    }
}

/// Passes a device's sync to the page and waits for its merge. A failure is its status, its message,
/// and whether it needs the user.
fn sync_one(
    app: &AppHandle,
    sync: &Arc<Sync>,
    id: &str,
    payload: serde_json::Value,
) -> Result<serde_json::Value, (u16, String, bool)> {
    let rid = {
        let mut n = sync.next.lock().unwrap();
        *n += 1;
        *n
    };
    let name = sync
        .devices()
        .into_iter()
        .find(|d| d.id == id)
        .map(|d| d.name)
        .unwrap_or_default();
    let (tx, rx) = mpsc::channel();
    sync.waiting.lock().unwrap().insert(rid, tx);
    let _ = app.emit(
        "sync-request",
        serde_json::json!({"rid": rid, "device": name, "payload": payload}),
    );
    let Ok(merged) = rx.recv_timeout(PAGE_WAIT) else {
        sync.waiting.lock().unwrap().remove(&rid);
        return Err((503, "Songloft on the Mac didn't answer.".into(), false));
    };
    if let Some(e) = merged.get("error").and_then(|e| e.as_str()) {
        let red = merged.get("red").and_then(|r| r.as_bool()).unwrap_or(false);
        return Err((503, e.to_string(), red));
    }
    // What this sync changed each way (the page counts them).
    let count = |k: &str| {
        merged
            .get("stats")
            .and_then(|s| s.get(k))
            .and_then(|n| n.as_u64())
            .unwrap_or(0)
    };
    let (sent, received) = (count("sent"), count("received"));
    let known = sync.with_devices(|ds| match ds.iter_mut().find(|d| d.id == id) {
        Some(d) => {
            let now = now_ms();
            (d.seen, d.ok, d.sent, d.received) = (now, now, sent, received);
            (d.err, d.err_at, d.red) = (String::new(), 0, false);
            (true, true)
        }
        None => (false, false),
    });
    if !known {
        return Err((401, "not paired".into(), false));
    }
    let _ = app.emit("sync-devices", ());
    Ok(merged)
}

/// The Mac's daily backup: a `.songloft` file (Back up's own, so Restore reads it) in the app's data
/// folder, `backups/Songloft <day>.songloft`, written once a day: when the app is open that day, and
/// before a sync changes the library. The last 14 are kept. Debug builds use backups-debug.
pub fn daily_backup(app: &AppHandle, text: &str) -> Result<(), String> {
    // One at a time: the hourly check and a sync can both ask in the same moment.
    static WRITING: Mutex<()> = Mutex::new(());
    let _held = WRITING.lock().unwrap_or_else(|e| e.into_inner());
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        // A debug build keeps another library (its page is http://localhost): its copies go apart, so
        // they can't take the installed app's day.
        .join(if cfg!(debug_assertions) {
            "backups-debug"
        } else {
            "backups"
        });
    let day = chrono::Local::now().format("%Y-%m-%d").to_string();
    let file = dir.join(format!("Songloft {day}.songloft"));
    if file.exists() {
        return Ok(());
    }
    crate::store::write_atomic(&file, text)?;
    let mut old: Vec<_> = std::fs::read_dir(&dir)
        .map_err(|e| e.to_string())?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| {
            p.file_name()
                .and_then(|n| n.to_str())
                .is_some_and(|n| n.starts_with("Songloft ") && n.ends_with(".songloft"))
        })
        .collect();
    old.sort();
    let extra = old.len().saturating_sub(14);
    for p in &old[..extra] {
        let _ = std::fs::remove_file(p);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_home_network() {
        for a in [
            "192.168.1.5",
            "10.0.0.2",
            "172.16.4.1",
            "127.0.0.1",
            "169.254.1.1",
            "fe80::1",
            "fd00::1",
            "::1",
            "::ffff:192.168.1.5",
        ] {
            assert!(home_network(a.parse().unwrap()), "{a}");
        }
        for a in ["8.8.8.8", "100.64.0.1", "2001:db8::1", "::ffff:8.8.8.8"] {
            assert!(!home_network(a.parse().unwrap()), "{a}");
        }
    }
}
