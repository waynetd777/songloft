// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

//! Reaching the web for the front end, as the prototype's dev server did (`server/proxy.ts`,
//! `server/search.ts`): the page at a pasted link, lyrics from LRCLIB, a song's tempo, and chord pages
//! found by a search. A web page can't read other sites; the app can.

use futures_util::future::join_all;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::net::IpAddr;
use std::sync::LazyLock;
use std::time::Duration;
use url::Url;

const UA: &str = "Songloft/0.1";
const BROWSER_UA: &str =
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const MAX_BYTES: usize = 3_000_000;
const TIMEOUT: Duration = Duration::from_secs(12);

type Res<T> = Result<T, String>;

/// Redirects are followed by hand, so each hop is checked against private addresses too.
static CLIENT: LazyLock<reqwest::Client> = LazyLock::new(|| {
    reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .timeout(TIMEOUT)
        .build()
        .expect("HTTP client")
});

fn re(s: &str) -> Regex {
    Regex::new(s).expect("regex")
}

fn err(e: impl std::fmt::Display) -> String {
    e.to_string()
}

/// True for loopback, private, link-local and other addresses a pasted link must not reach.
pub fn is_private(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => {
            let [a, b, ..] = v.octets();
            a == 0
                || a == 10
                || a == 127
                || (a == 169 && b == 254)
                || (a == 172 && (16..=31).contains(&b))
                || (a == 192 && b == 168)
                || (a == 100 && (64..=127).contains(&b))
                || a >= 224
        }
        IpAddr::V6(v) => {
            if v.is_loopback() || v.is_unspecified() {
                return true;
            }
            let first = v.segments()[0];
            if first & 0xffc0 == 0xfe80 || first & 0xfe00 == 0xfc00 {
                return true;
            }
            v.to_ipv4_mapped()
                .is_some_and(|m| is_private(IpAddr::V4(m)))
        }
    }
}

async fn check_url(raw: &str) -> Res<Url> {
    let url = Url::parse(raw.trim()).map_err(|_| {
        "That isn't a web address. Paste the whole link, starting with https://".to_string()
    })?;
    if url.scheme() != "http" && url.scheme() != "https" {
        return Err("Only http and https links can be fetched.".into());
    }
    let host = url
        .host_str()
        .unwrap_or("")
        .trim_matches(['[', ']'])
        .to_string();
    let addrs: Vec<IpAddr> = match host.parse::<IpAddr>() {
        Ok(ip) => vec![ip],
        Err(_) => {
            tokio::net::lookup_host((host.as_str(), url.port_or_known_default().unwrap_or(443)))
                .await
                .map_err(|_| "That site couldn't be found.".to_string())?
                .map(|a| a.ip())
                .collect()
        }
    };
    if addrs.is_empty() || addrs.iter().any(|ip| is_private(*ip)) {
        return Err("That address is on a private network.".into());
    }
    Ok(url)
}

async fn get(url: Url, accept: &str) -> Res<reqwest::Response> {
    let mut current = url;
    for _ in 0..5 {
        let r = CLIENT
            .get(current.clone())
            .header("User-Agent", UA)
            .header("Accept", accept)
            .send()
            .await
            .map_err(|e| {
                if e.is_timeout() {
                    "The site took too long to answer.".to_string()
                } else {
                    err(e)
                }
            })?;
        if r.status().is_redirection() {
            if let Some(loc) = r.headers().get("location").and_then(|l| l.to_str().ok()) {
                let next = current.join(loc).map_err(err)?;
                current = check_url(next.as_str()).await?;
                continue;
            }
        }
        return Ok(r);
    }
    Err("Too many redirects.".into())
}

/// The page's text, in the charset its Content-Type names (UTF-8 otherwise). Reading stops at
/// MAX_BYTES, so a link to something huge isn't downloaded whole first.
async fn read_text(mut r: reqwest::Response) -> Res<String> {
    const TOO_LARGE: &str = "That page is too large.";
    if r.content_length().is_some_and(|n| n > MAX_BYTES as u64) {
        return Err(TOO_LARGE.into());
    }
    let charset = r
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.split(';').find_map(|p| p.trim().strip_prefix("charset=")))
        .and_then(|c| encoding_rs::Encoding::for_label(c.trim_matches('"').as_bytes()))
        .unwrap_or(encoding_rs::UTF_8);
    let mut bytes = Vec::new();
    while let Some(chunk) = r.chunk().await.map_err(err)? {
        bytes.extend_from_slice(&chunk);
        if bytes.len() > MAX_BYTES {
            return Err(TOO_LARGE.into());
        }
    }
    Ok(charset.decode(&bytes).0.into_owned())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FetchedPage {
    url: String,
    content_type: String,
    body: String,
}

/// The page at a link the user pasted: http or https only, and nothing on a private network.
#[tauri::command]
pub async fn fetch_page(url: String) -> Res<FetchedPage> {
    let url = check_url(&url).await?;
    let r = get(url, "text/html,application/json;q=0.9,*/*;q=0.8").await?;
    if !r.status().is_success() {
        return Err(format!("The site answered {}.", r.status().as_u16()));
    }
    let content_type = r
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    Ok(FetchedPage {
        // Where it ended up after any redirects: the page's own links are relative to that.
        url: r.url().to_string(),
        content_type,
        body: read_text(r).await?,
    })
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LrcLib {
    id: u64,
    track_name: String,
    artist_name: String,
    album_name: Option<String>,
    duration: Option<f64>,
    plain_lyrics: Option<String>,
}

#[derive(Serialize)]
pub struct LyricsHit {
    id: u64,
    title: String,
    artist: String,
    album: String,
    duration: f64,
    lyrics: String,
}

/// Plain lyrics from LRCLIB.
#[tauri::command]
pub async fn search_lyrics(q: String) -> Res<Vec<LyricsHit>> {
    let term = q.trim();
    if term.is_empty() {
        return Err("Type a song title to search for.".into());
    }
    let mut url = Url::parse("https://lrclib.net/api/search").unwrap();
    url.query_pairs_mut().append_pair("q", term);
    let r = get(url, "application/json").await?;
    if !r.status().is_success() {
        return Err(format!("LRCLIB answered {}.", r.status().as_u16()));
    }
    let items: Vec<LrcLib> = r.json().await.map_err(err)?;
    Ok(items
        .into_iter()
        .filter_map(|i| {
            let lyrics = i.plain_lyrics.filter(|l| !l.is_empty())?;
            Some(LyricsHit {
                id: i.id,
                title: i.track_name,
                artist: i.artist_name,
                album: i.album_name.unwrap_or_default(),
                duration: i.duration.unwrap_or(0.0),
                lyrics,
            })
        })
        .take(12)
        .collect())
}

static BRACKETS: LazyLock<Regex> = LazyLock::new(|| re(r"\(.*?\)|\[.*?\]"));
static NOT_WORD: LazyLock<Regex> = LazyLock::new(|| re(r"[^a-z0-9]+"));

fn norm(s: &str) -> String {
    let lower = s.to_lowercase();
    let s = BRACKETS.replace_all(&lower, " ");
    NOT_WORD.replace_all(&s, " ").trim().to_string()
}

/// Whether `theirs` is the artist `given` names: the same, one within the other ("Hillsong United" in
/// "Hillsong UNITED, Chris Davenport & Joel Houston"), or the same but for a slip of the typing
/// ("Leeldand" for Leeland). No artist given matches any.
pub fn same_artist(given: &str, theirs: &str) -> bool {
    let squash = |s: &str| norm(s).replace(' ', "");
    let (by, a) = (squash(given), squash(theirs));
    if by.is_empty() {
        return true;
    }
    if a.is_empty() {
        return false;
    }
    if a.contains(&by) || by.contains(&a) {
        return true;
    }
    let slips = (by.chars().count() / 6).max(1);
    let head: String = a.chars().take(by.chars().count()).collect();
    distance(&by, &a) <= slips || distance(&by, &head) <= slips
}

/// Edit distance: the letters added, dropped or changed to make one word the other.
fn distance(a: &str, b: &str) -> usize {
    let b: Vec<char> = b.chars().collect();
    let mut row: Vec<usize> = (0..=b.len()).collect();
    for (i, ca) in a.chars().enumerate() {
        let mut prev = row[0];
        row[0] = i + 1;
        for j in 0..b.len() {
            let cur = row[j + 1];
            row[j + 1] = if ca == b[j] {
                prev
            } else {
                1 + prev.min(row[j]).min(row[j + 1])
            };
            prev = cur;
        }
    }
    row[b.len()]
}

fn slug(s: &str) -> String {
    norm(s).replace(' ', "-")
}

static TAGS: LazyLock<Regex> = LazyLock::new(|| re(r"<[^>]+>"));
static SPACES: LazyLock<Regex> = LazyLock::new(|| re(r"\s+"));

/// SongBPM's own search answers slowly (it looks the song up as it goes), so it's given longer.
const SONGBPM_SEARCH: Duration = Duration::from_secs(45);
static SONGBPM_REFUSED: Refused = Refused(std::sync::Mutex::new(None));
const SONGBPM_RESTING: &str =
    "SongBPM is resting after turning Songloft away; try again in half an hour.";
static SB_ARTIST: LazyLock<Regex> = LazyLock::new(|| {
    re(r#"(?s)uppercase sm:text-base">\s*(.*?)\s*</p>\s*<p[^>]*>\s*(.*?)\s*</p>"#)
});
static SB_BPM: LazyLock<Regex> =
    LazyLock::new(|| re(r#"(?s)>BPM</span>\s*<span[^>]*>\s*(\d{2,3})\s*</span>"#));
static NOT_STUDIO: LazyLock<Regex> =
    LazyLock::new(|| re(r"(?i)\blive\b|acoustic|remix|instrumental|karaoke|spontaneous"));

/// A SongBPM search result: the artist, the title and the tempo.
#[derive(Debug, PartialEq)]
struct SbHit {
    artist: String,
    title: String,
    bpm: u32,
}

/// The results on a SongBPM search page.
fn songbpm_hits(html: &str) -> Vec<SbHit> {
    html.split(r#"href="/@"#)
        .skip(1)
        .filter_map(|block| {
            let names = SB_ARTIST.captures(block)?;
            let bpm = SB_BPM.captures(block)?[1]
                .parse()
                .ok()
                .filter(|b| *b > 30)?;
            Some(SbHit {
                artist: decode(&names[1]),
                title: decode(&names[2]),
                bpm,
            })
        })
        .collect()
}

/// The result that is this song: its title (or either half of a title like "Light of the World -
/// Here I Am to Worship"), by the artist given, the studio recording before a live or acoustic one.
/// With no artist given, any with the title.
fn pick_songbpm(hits: &[SbHit], title: &str, artist: &str) -> Option<u32> {
    let names: Vec<String> = std::iter::once(title)
        .chain(title.split(" - "))
        .map(norm)
        .filter(|t| !t.is_empty())
        .collect();
    let titled = |h: &&SbHit| {
        let t = norm(&h.title);
        !t.is_empty()
            && names
                .iter()
                .any(|n| t.starts_with(n.as_str()) || n.starts_with(t.as_str()))
    };
    let ours: Vec<&SbHit> = hits
        .iter()
        .filter(titled)
        .filter(|h| same_artist(artist, &h.artist))
        .collect();
    ours.iter()
        .find(|h| !NOT_STUDIO.is_match(&h.title))
        .or(ours.first())
        .map(|h| h.bpm)
}

/// SongBPM's own search: a form posted to /searches, which sends the browser on to the results. Not a
/// web search, so Brave and DuckDuckGo aren't asked (they turn away a computer that searches often).
async fn songbpm_search(title: &str, artist: &str) -> Res<Option<u32>> {
    if SONGBPM_REFUSED.resting() {
        return Err(SONGBPM_RESTING.into());
    }
    let query = format!("{title} {artist}");
    let r = CLIENT
        .post("https://songbpm.com/searches")
        .header("User-Agent", BROWSER_UA)
        .form(&[("query", query.trim())])
        .timeout(SONGBPM_SEARCH)
        .send()
        .await
        .map_err(search_error)?;
    let status = r.status().as_u16();
    if status == 429 || status == 403 {
        SONGBPM_REFUSED.note(status);
        return Err(SONGBPM_RESTING.into());
    }
    let Some(results) = r
        .headers()
        .get("location")
        .and_then(|l| l.to_str().ok())
        .and_then(|l| Url::parse("https://songbpm.com").ok()?.join(l).ok())
        .filter(|u| u.host_str() == Some("songbpm.com"))
    else {
        return Ok(None);
    };
    let r = CLIENT
        .get(results)
        .header("User-Agent", BROWSER_UA)
        .timeout(SONGBPM_SEARCH)
        .send()
        .await
        .map_err(search_error)?;
    let status = r.status().as_u16();
    if status == 429 || status == 403 {
        SONGBPM_REFUSED.note(status);
        return Err(SONGBPM_RESTING.into());
    }
    if !r.status().is_success() {
        return Ok(None);
    }
    let html = r.text().await.map_err(err)?;
    Ok(pick_songbpm(&songbpm_hits(&html), title, artist))
}

/// The tempo from SongBPM: its page for the song (at /@artist/title), which states "Tempo (BPM) 128",
/// or else its own search. Ok(None) when it has none; an error when it's turned Songloft away.
async fn song_bpm(title: &str, artist: &str) -> Res<Option<u32>> {
    async fn read(url: &str) -> Option<u32> {
        let r = CLIENT
            .get(url)
            .header("User-Agent", BROWSER_UA)
            .send()
            .await
            .ok()?;
        SONGBPM_REFUSED.note(r.status().as_u16());
        if !r.status().is_success() {
            return None;
        }
        let html = r.text().await.ok()?;
        let text = SPACES
            .replace_all(&TAGS.replace_all(&html, " "), " ")
            .into_owned();
        let found = re(r"Tempo \(BPM\)\s*(\d{2,3})")
            .captures(&text)
            .or_else(|| re(r"with a tempo of\s*(\d{2,3})\s*BPM").captures(&text))?;
        found[1].parse().ok().filter(|b| *b > 30)
    }
    if SONGBPM_REFUSED.resting() {
        return Err(SONGBPM_RESTING.into());
    }
    if !artist.is_empty() {
        if let Some(b) = read(&format!(
            "https://songbpm.com/@{}/{}",
            slug(artist),
            slug(title)
        ))
        .await
        {
            return Ok(Some(b));
        }
    }
    songbpm_search(title, artist).await
}

#[derive(Serialize)]
pub struct Tempo {
    bpm: Option<u32>,
    source: Option<&'static str>,
}

/// A song in Apple Music: its song link (an album's link plays the album from its start), and its name
/// as Music shows it.
#[derive(Serialize)]
pub struct AppleSong {
    url: String,
    name: String,
}
#[derive(Deserialize)]
struct ItunesHit {
    #[serde(rename = "trackId")]
    track_id: Option<u64>,
    #[serde(rename = "trackName")]
    track_name: Option<String>,
    #[serde(rename = "artistName")]
    artist_name: Option<String>,
}
#[derive(Deserialize)]
struct ItunesSearch {
    results: Vec<ItunesHit>,
}

/// The song's page in Apple Music, found with the iTunes search: the Mac's Music app opens a song's
/// link, but drops a search link's term. Looked for in the listener's store (`country`, from the Mac's
/// region: a song's id differs from store to store, and Music can't open another store's). The best
/// match by title, else the first. None when nothing is found.
#[tauri::command]
pub async fn apple_music_song(
    title: String,
    artist: String,
    country: String,
) -> Res<Option<AppleSong>> {
    let country = country.to_ascii_lowercase();
    let country = if country.len() == 2 && country.bytes().all(|b| b.is_ascii_lowercase()) {
        country
    } else {
        "us".into()
    };
    let (title, artist) = (title.trim(), artist.trim());
    if title.is_empty() {
        return Ok(None);
    }
    let mut url = Url::parse("https://itunes.apple.com/search").unwrap();
    url.query_pairs_mut()
        .append_pair("term", format!("{title} {artist}").trim())
        .append_pair("media", "music")
        .append_pair("entity", "song")
        .append_pair("limit", "25")
        .append_pair("country", &country);
    let found: ItunesSearch = get(url, "application/json")
        .await?
        .json()
        .await
        .map_err(err)?;
    // The song by the artist named, in the search's order; with no artist, the first by its title. None
    // rather than another artist's version.
    let want = norm(title);
    let best = found.results.iter().find(|h| {
        let t = norm(h.track_name.as_deref().unwrap_or(""));
        h.track_id.is_some()
            && !t.is_empty()
            && (t.starts_with(&want) || want.starts_with(&t))
            && same_artist(artist, h.artist_name.as_deref().unwrap_or(""))
    });
    Ok(best.and_then(|h| {
        Some(AppleSong {
            url: format!("https://music.apple.com/{country}/song/{}", h.track_id?),
            name: h.track_name.clone().unwrap_or_default(),
        })
    }))
}

#[derive(Deserialize)]
struct DeezerHit {
    id: u64,
    title: String,
    title_short: Option<String>,
}
#[derive(Deserialize)]
struct DeezerSearch {
    data: Option<Vec<DeezerHit>>,
}
#[derive(Deserialize)]
struct DeezerTrack {
    bpm: Option<f64>,
}

/// The song's tempo: SongBPM first (an error when it has turned Songloft away, so a long run can
/// stop), then Deezer (which leaves it at 0 for most recent songs): the median of the tracks whose
/// title matches. Both often count ballads at double time, which the import screen lets the user
/// halve.
#[tauri::command]
pub async fn look_up_tempo(title: String, artist: String) -> Res<Tempo> {
    let (title, artist) = (title.trim(), artist.trim());
    if title.is_empty() {
        return Err("A title is needed to look up the tempo.".into());
    }
    if let Some(bpm) = song_bpm(title, artist).await? {
        return Ok(Tempo {
            bpm: Some(bpm),
            source: Some("SongBPM"),
        });
    }
    let mut url = Url::parse("https://api.deezer.com/search").unwrap();
    url.query_pairs_mut()
        .append_pair("q", format!("{title} {artist}").trim())
        .append_pair("limit", "10");
    let found: DeezerSearch = get(url, "application/json")
        .await?
        .json()
        .await
        .map_err(err)?;
    let want = norm(title);
    let matching: Vec<u64> = found
        .data
        .unwrap_or_default()
        .into_iter()
        .filter(|h| {
            let t = norm(h.title_short.as_deref().unwrap_or(&h.title));
            !t.is_empty() && (t.starts_with(&want) || want.starts_with(&t))
        })
        .take(6)
        .map(|h| h.id)
        .collect();
    let tracks = join_all(matching.into_iter().map(|id| async move {
        let r = get(
            Url::parse(&format!("https://api.deezer.com/track/{id}")).ok()?,
            "application/json",
        )
        .await
        .ok()?;
        r.json::<DeezerTrack>()
            .await
            .ok()?
            .bpm
            .filter(|b| *b > 30.0)
    }))
    .await;
    let mut bpms: Vec<f64> = tracks.into_iter().flatten().collect();
    if bpms.is_empty() {
        return Ok(Tempo {
            bpm: None,
            source: None,
        });
    }
    bpms.sort_by(|a, b| a.total_cmp(b));
    Ok(Tempo {
        bpm: Some(bpms[bpms.len() / 2].round() as u32),
        source: Some("Deezer"),
    })
}

// Finding chord pages: a web search (Brave, or DuckDuckGo's plain HTML page), keeping results from chord sites,
// best first. The user picks one; the page is then fetched like a pasted link.

/// Sites whose pages hold a chord sheet as text, roughly best first. Others still show, after these.
const CHORD_SITES: &[&str] = &[
    "ultimate-guitar.com",
    "worshipchords.com",
    "worshipchords.net",
    "pnwchords.com",
    "e-chords.com",
    "psalmnote.com",
    "free-chords.com",
    "chordsequence.com",
    "worshiptogether.com",
    "chordie.com",
    "azchords.com",
    "guitartabsexplorer.com",
    "songsterr.com",
    "lacuerda.net",
    "cifraclub.com",
];
/// Pages that never hold a sheet as text: videos, streams, chord detection from audio, sellers.
const SKIP: &[&str] = &[
    "youtube.com",
    "youtu.be",
    "spotify.com",
    "apple.com",
    "chordify.net",
    "chordu.com",
    "praisecharts.com",
    "songselect.ccli.com",
    "musicnotes.com",
    "facebook.com",
    "pinterest.",
];

#[derive(Serialize, Clone)]
pub struct SongHit {
    title: String,
    url: String,
    site: String,
    snippet: String,
    kind: &'static str,
}

fn decode(s: &str) -> String {
    let s = TAGS.replace_all(s, "");
    // &amp; last, so "&amp;lt;" stays the text "&lt;".
    let s = s
        .replace("&quot;", "\"")
        .replace("&#x27;", "'")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&");
    SPACES.replace_all(&s, " ").trim().to_string()
}

/// Whether a host is this site or a subdomain of it: "notexample.com" isn't "example.com".
fn on_site(host: &str, site: &str) -> bool {
    host.strip_suffix(site)
        .is_some_and(|rest| rest.is_empty() || rest.ends_with('.'))
}

/// Results link through duckduckgo.com/l/?uddg=<the real address>.
fn real_url(href: &str) -> Option<String> {
    let base = Url::parse("https://duckduckgo.com").unwrap();
    let u = base.join(href).ok()?;
    if let Some((_, target)) = u.query_pairs().find(|(k, _)| k == "uddg") {
        return Some(target.into_owned());
    }
    if on_site(u.host_str().unwrap_or(""), "duckduckgo.com") {
        None
    } else {
        Some(u.to_string())
    }
}

static SITE_WORDS: LazyLock<Regex> = LazyLock::new(|| {
    re(
        r"(?i)ultimate[- ]?guitar(\.com)?|worship ?chords|worship together|pnwchords|e-chords|psalmnote|chordie|cifra club|chords easy|guitaretab|reawaken hymns|essential worship",
    )
});
static SEPARATOR: LazyLock<Regex> = LazyLock::new(|| re(r"\s+[-|–—·@]\s+"));
static VERSION: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)^ver(sion)? ?\d+$"));
static LABEL: LazyLock<Regex> =
    LazyLock::new(|| re(r"(?i)\s*\((chords?|acordes|tabs?|ver(sion)? ?\d+)\)"));
static WORDS: LazyLock<Regex> =
    LazyLock::new(|| re(r"(?i)\s+(chords?(\s*(&|and)\s*lyrics)?|lyrics and chords|tabs?)\b"));
static TRAILING_VERSION: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)\s+-\s+ver(sion)? ?\d+$"));

/// A result's title as a song name: the site name and "(Chords)" taken off.
pub fn clean_title(raw: &str) -> String {
    let mut parts: Vec<&str> = SEPARATOR.split(raw).collect();
    while parts.len() > 1 {
        let last = parts[parts.len() - 1];
        if SITE_WORDS.is_match(last) || VERSION.is_match(last) {
            parts.pop();
        } else {
            break;
        }
    }
    let t = parts.join(" - ");
    let t = LABEL.replace_all(&t, "");
    let t = WORDS.replace_all(&t, "");
    let t = TRAILING_VERSION.replace_all(&t, "");
    let t = t.trim();
    if t.is_empty() {
        raw.to_string()
    } else {
        t.to_string()
    }
}

fn rank(site: &str) -> usize {
    CHORD_SITES
        .iter()
        .position(|s| site == *s || site.ends_with(&format!(".{s}")))
        .unwrap_or(CHORD_SITES.len())
}

/// A search result: its address (for Brave, its redirect page until resolved), site, title and snippet.
struct Found {
    url: String,
    host: String,
    title: String,
    snippet: String,
    cloaked: bool,
}

fn search_error(e: reqwest::Error) -> String {
    if e.is_timeout() {
        "The search took too long.".to_string()
    } else {
        err(e)
    }
}

static BRAVE_LINK: LazyLock<Regex> = LazyLock::new(|| re(r#"<a href="([^"]+)""#));
static BRAVE_TITLE: LazyLock<Regex> =
    LazyLock::new(|| re(r#"(?s)class="title search-snippet-title[^"]*"[^>]*>(.*?)</div>"#));
static BRAVE_SNIPPET: LazyLock<Regex> =
    LazyLock::new(|| re(r#"(?s)class="content [^"]*"[^>]*>(.*?)</div>"#));
static BRAVE_CITE: LazyLock<Regex> =
    LazyLock::new(|| re(r#"(?s)<cite class="snippet-url[^"]*"[^>]*>(.*?)</cite>"#));
static COMMENT: LazyLock<Regex> = LazyLock::new(|| re(r"(?s)<!--.*?-->"));

/// A search engine that refused (429 too many, 403 a bot check) is left alone for half an hour: asking
/// again while refused only keeps the block on, and could make it last.
struct Refused(std::sync::Mutex<Option<std::time::Instant>>);
impl Refused {
    const REST: Duration = Duration::from_secs(30 * 60);
    fn resting(&self) -> bool {
        let at = self.0.lock().unwrap_or_else(|e| e.into_inner());
        at.is_some_and(|t| t.elapsed() < Self::REST)
    }
    fn note(&self, status: u16) {
        if status == 429 || status == 403 {
            *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(std::time::Instant::now());
        }
    }
}
static BRAVE_REFUSED: Refused = Refused(std::sync::Mutex::new(None));
static DDG_REFUSED: Refused = Refused(std::sync::Mutex::new(None));
static UG_REFUSED: Refused = Refused(std::sync::Mutex::new(None));
const RESTING: &str = "The search is resting after being refused; try again in half an hour.";

/// What to say when a search answers anything but its results: a refusal starts the half hour's rest.
fn search_answered(status: u16) -> String {
    if status == 429 || status == 403 {
        format!("The search refused ({status}); try again in half an hour.")
    } else {
        format!("The search answered {status}; try again in a minute.")
    }
}

/// Brave Search's results page. Its links go through a redirect page (resolved by `resolve`); the
/// site is the one it shows under each title.
async fn brave(query: &str) -> Res<Vec<Found>> {
    if BRAVE_REFUSED.resting() {
        return Err(RESTING.into());
    }
    let mut url = Url::parse("https://search.brave.com/search").unwrap();
    url.query_pairs_mut()
        .append_pair("q", query)
        .append_pair("source", "web");
    let r = CLIENT
        .get(url)
        .header("User-Agent", BROWSER_UA)
        .header("Accept", "text/html")
        .send()
        .await
        .map_err(search_error)?;
    if !r.status().is_success() {
        BRAVE_REFUSED.note(r.status().as_u16());
        return Err(search_answered(r.status().as_u16()));
    }
    let html = r.text().await.map_err(err)?;
    let mut out = Vec::new();
    for block in html.split(r#"data-type="web""#).skip(1) {
        let (Some(link), Some(title), Some(cite)) = (
            BRAVE_LINK.captures(block),
            BRAVE_TITLE.captures(block),
            BRAVE_CITE.captures(block),
        ) else {
            continue;
        };
        let href = link[1].replace("&amp;", "&");
        let shown = decode(&COMMENT.replace_all(&cite[1], ""));
        let host = shown
            .trim_start_matches("https://")
            .trim_start_matches("http://")
            .split([' ', '›', '/'])
            .next()
            .unwrap_or("")
            .trim_start_matches("www.")
            .to_string();
        if host.is_empty() {
            continue;
        }
        let (url, cloaked) = if href.starts_with("http") {
            (href, false)
        } else if href.starts_with("/go/") {
            (format!("https://search.brave.com{href}"), true)
        } else {
            continue;
        };
        let snippet = BRAVE_SNIPPET
            .captures(block)
            .map(|m| decode(&COMMENT.replace_all(&m[1], "")))
            .unwrap_or_default();
        out.push(Found {
            url,
            host,
            title: decode(&COMMENT.replace_all(&title[1], "")),
            snippet,
            cloaked,
        });
    }
    Ok(out)
}

static ANY_URL: LazyLock<Regex> = LazyLock::new(|| re(r#"https?://[^"'<>\s\\]+"#));

/// A Brave result's real address: the first one on its redirect page on the site it showed.
async fn resolve(f: &Found) -> Option<String> {
    if !f.cloaked {
        return Some(f.url.clone());
    }
    let r = CLIENT
        .get(&f.url)
        .header("User-Agent", BROWSER_UA)
        .send()
        .await
        .ok()?;
    let html = r.text().await.ok()?;
    ANY_URL
        .find_iter(&html)
        .map(|m| m.as_str().replace("&amp;", "&"))
        .find(|u| host_of(u).as_deref() == Some(f.host.as_str()))
}

/// A plain form POST to DuckDuckGo's HTML search, with a browser's user agent and few headers (more
/// draw its bot check).
async fn ddg(query: &str) -> Res<Vec<Found>> {
    if DDG_REFUSED.resting() {
        return Err(RESTING.into());
    }
    let body = url::form_urlencoded::Serializer::new(String::new())
        .append_pair("q", query)
        .finish();
    let r = CLIENT
        .post("https://html.duckduckgo.com/html/")
        .header("User-Agent", BROWSER_UA)
        .header("Content-Type", "application/x-www-form-urlencoded")
        .header("Accept", "*/*")
        .body(body)
        .send()
        .await
        .map_err(search_error)?;
    if r.status().as_u16() != 200 {
        DDG_REFUSED.note(r.status().as_u16());
        return Err(search_answered(r.status().as_u16()));
    }
    let html = r.text().await.map_err(err)?;
    let mut out = Vec::new();
    for block in html.split(r#"<div class="result results_links"#).skip(1) {
        let Some(a) = RESULT.captures(block) else {
            continue;
        };
        let Some(url) = real_url(&a[1].replace("&amp;", "&")) else {
            continue;
        };
        let Some(host) = host_of(&url) else { continue };
        let snippet = SNIPPET
            .captures(block)
            .map(|m| decode(&m[1]))
            .unwrap_or_default();
        out.push(Found {
            url,
            host,
            title: decode(&a[2]),
            snippet,
            cloaked: false,
        });
    }
    Ok(out)
}

static UG_STORE: LazyLock<Regex> =
    LazyLock::new(|| re(r#"class="js-store" data-content="([^"]+)""#));

/// Ultimate Guitar's own search, for when the web search is refused: its chord sheets and tabs for the
/// words (title, and artist if given), the most voted first, chords before tabs. Its paid Pro and Official
/// versions, bass, ukulele and video lessons are left out.
async fn ultimate_guitar(term: &str) -> Res<Vec<SongHit>> {
    if UG_REFUSED.resting() {
        return Err(RESTING.into());
    }
    let mut url = Url::parse("https://www.ultimate-guitar.com/search.php").unwrap();
    url.query_pairs_mut()
        .append_pair("search_type", "title")
        .append_pair("value", term);
    let r = CLIENT
        .get(url)
        .header("User-Agent", BROWSER_UA)
        .header("Accept", "text/html")
        .send()
        .await
        .map_err(search_error)?;
    if !r.status().is_success() {
        UG_REFUSED.note(r.status().as_u16());
        return Err(search_answered(r.status().as_u16()));
    }
    let html = r.text().await.map_err(err)?;
    let Some(store) = UG_STORE.captures(&html) else {
        return Ok(Vec::new());
    };
    let json = store[1]
        .replace("&quot;", "\"")
        .replace("&#039;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&");
    let data: serde_json::Value = serde_json::from_str(&json).map_err(err)?;
    let empty = Vec::new();
    let results = data
        .pointer("/store/page/data/results")
        .and_then(|v| v.as_array())
        .unwrap_or(&empty);
    let mut hits: Vec<(bool, i64, SongHit)> = results
        .iter()
        .filter_map(|r| {
            let kind = match r.get("type")?.as_str()? {
                "Chords" => "chords",
                "Tabs" => "tab",
                _ => return None,
            };
            let url = r.get("tab_url")?.as_str()?.to_string();
            if !url.contains("/tab/") {
                return None;
            }
            let song = r.get("song_name")?.as_str()?;
            let artist = r.get("artist_name").and_then(|a| a.as_str()).unwrap_or("");
            let votes = r.get("votes").and_then(|v| v.as_i64()).unwrap_or(0);
            let rating = r.get("rating").and_then(|v| v.as_f64()).unwrap_or(0.0);
            let snippet = if votes > 0 {
                format!("Rated {rating:.1} by {votes} people")
            } else {
                String::new()
            };
            Some((
                kind == "tab",
                -votes,
                SongHit {
                    title: if artist.is_empty() {
                        song.to_string()
                    } else {
                        format!("{song} by {artist}")
                    },
                    url,
                    site: "ultimate-guitar.com".into(),
                    snippet,
                    kind,
                },
            ))
        })
        .collect();
    hits.sort_by_key(|(tab, votes, _)| (*tab, *votes));
    Ok(hits.into_iter().map(|(_, _, h)| h).take(15).collect())
}

/// The web's results for a search: Brave's, or DuckDuckGo's when Brave fails or finds nothing (some
/// networks can't reach DuckDuckGo at all).
async fn web_search(query: &str) -> Res<Vec<Found>> {
    match brave(query).await {
        Ok(found) if !found.is_empty() => Ok(found),
        first => ddg(query).await.map_err(|e| first.err().unwrap_or(e)),
    }
}

fn host_of(url: &str) -> Option<String> {
    Url::parse(url)
        .ok()?
        .host_str()
        .map(|h| h.trim_start_matches("www.").to_string())
}

static RESULT: LazyLock<Regex> =
    LazyLock::new(|| re(r#"(?s)class="result__a" href="([^"]+)"[^>]*>(.*?)</a>"#));
static SNIPPET: LazyLock<Regex> =
    LazyLock::new(|| re(r#"(?s)class="result__snippet"[^>]*>(.*?)</a>"#));
static TRANSLATED: LazyLock<Regex> = LazyLock::new(|| re(r"^(es|de|fr|pt|it|ru|pl|ja|ko|zh)\."));
static PDF: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)\.pdf($|\?)"));
static CHORDS_URL: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)-chords-\d+|/chords?\b|chords"));
static TAB_URL: LazyLock<Regex> = LazyLock::new(|| re(r"(?i)-tabs?-\d+|/tabs?/"));

/// Chord pages for a song.
#[tauri::command]
pub async fn search_songs(q: String) -> Res<Vec<SongHit>> {
    let term = q.trim();
    if term.is_empty() {
        return Err("Type a song title to search for.".into());
    }
    // The web search, or Ultimate Guitar's own when it's refused or finds nothing: the search engines
    // turn away a computer that searches often (Brave's 429, DuckDuckGo's 403).
    let found = match web_search(&format!("{term} chords")).await {
        Ok(found) if !found.is_empty() => found,
        web => {
            return match ultimate_guitar(term).await {
                Ok(hits) if !hits.is_empty() => Ok(hits),
                ug => Err(web
                    .err()
                    .or(ug.err())
                    .unwrap_or_else(|| format!("Nothing was found for “{term}”."))),
            };
        }
    };
    // Sites that never hold a sheet, and translated copies, are left out before any is resolved.
    let found: Vec<Found> = found
        .into_iter()
        .filter(|f| !SKIP.iter().any(|s| f.host.contains(s)) && !TRANSLATED.is_match(&f.host))
        .take(20)
        .collect();
    let urls = join_all(found.iter().map(resolve)).await;
    let mut hits: Vec<SongHit> = Vec::new();
    for (f, url) in found.into_iter().zip(urls) {
        let Some(url) = url else { continue };
        let Some(host) = host_of(&url) else { continue };
        if hits.iter().any(|h| h.url == url)
            || PDF.is_match(&url)
            || SKIP.iter().any(|s| host.contains(s))
        {
            continue;
        }
        // Ultimate Guitar's paid "Pro" and "Official" versions aren't readable.
        if on_site(&host, "ultimate-guitar.com") && !url.contains("/tab/") {
            continue;
        }
        let kind = if CHORDS_URL.is_match(&url) {
            "chords"
        } else if TAB_URL.is_match(&url) {
            "tab"
        } else {
            "page"
        };
        hits.push(SongHit {
            title: clean_title(&f.title),
            url,
            site: host,
            snippet: f.snippet,
            kind,
        });
    }
    // Chord sheets before tabs, and known chord sites before the rest; otherwise the search's order.
    let mut ranked: Vec<(usize, SongHit)> = hits.into_iter().enumerate().collect();
    ranked.sort_by_key(|(i, h)| (h.kind == "tab", rank(&h.site), *i));
    // Everything the web search found was left out: Ultimate Guitar's own search may still have it.
    if ranked.is_empty() {
        if let Ok(hits) = ultimate_guitar(term).await {
            return Ok(hits);
        }
    }
    Ok(ranked.into_iter().map(|(_, h)| h).take(15).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_site_is_itself_and_its_subdomains() {
        assert!(on_site("duckduckgo.com", "duckduckgo.com"));
        assert!(on_site("html.duckduckgo.com", "duckduckgo.com"));
        assert!(!on_site("notduckduckgo.com", "duckduckgo.com"));
        assert!(!on_site("duckduckgo.com.example.org", "duckduckgo.com"));
    }

    #[test]
    fn songbpm_results() {
        let row = |a: &str, t: &str, b: u32| {
            format!(
                r#"<a class="x" href="/@{a}/x"> <div><p class="text-sm font-light uppercase sm:text-base"> {a} </p> <p class="pr-2 text-lg"> {t} </p></div> <span class="text-xs uppercase">BPM</span> <span class="text-nowrap text-2xl"> {b} </span> </a>"#
            )
        };
        let html = [
            row("Leeland", "Way Maker - Live", 136),
            row("Leeland", "Way Maker", 144),
            row("Esther Osaji", "Way Maker", 168),
            row("All Sons &amp; Daughters", "My God My King", 140),
        ]
        .concat();
        let hits = songbpm_hits(&html);
        assert_eq!(hits.len(), 4);
        assert_eq!(hits[3].artist, "All Sons & Daughters");
        // the studio recording before the live one, and only the artist given
        assert_eq!(pick_songbpm(&hits, "Way Maker", "Leeland"), Some(144));
        assert_eq!(pick_songbpm(&hits, "Way Maker", "Esther Osaji"), Some(168));
        assert_eq!(pick_songbpm(&hits, "Way Maker", "Sinach"), None);
        // no artist: any with the title, studio first; either half of a two-part title
        assert_eq!(pick_songbpm(&hits, "Way Maker", ""), Some(144));
        assert_eq!(
            pick_songbpm(&hits, "Revelation - My God My King", "All Sons & Daughters"),
            Some(140)
        );
    }

    #[test]
    fn private_addresses() {
        for ip in [
            "127.0.0.1",
            "10.1.2.3",
            "192.168.1.1",
            "172.20.0.1",
            "169.254.1.1",
            "::1",
            "fe80::1",
            "::ffff:10.0.0.1",
        ] {
            assert!(is_private(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["8.8.8.8", "2606:4700::1111"] {
            assert!(!is_private(ip.parse().unwrap()), "{ip}");
        }
    }

    #[test]
    fn titles() {
        assert_eq!(
            clean_title("Amazing Grace Chords - Chris Tomlin | Ultimate-Guitar.Com"),
            "Amazing Grace - Chris Tomlin"
        );
        assert_eq!(
            clean_title("Amazing Grace (Chords) - ver 2"),
            "Amazing Grace"
        );
        assert_eq!(norm("Amazing Grace (Live)"), "amazing grace");
    }
}

#[cfg(test)]
mod artist_tests {
    use super::same_artist;

    #[test]
    fn names_the_same_artist_despite_a_slip() {
        assert!(same_artist("Leeland", "Leeland"));
        assert!(same_artist("Leeldand", "Leeland"));
        assert!(same_artist(
            "Hillsong United",
            "Hillsong UNITED, Chris Davenport & Joel Houston"
        ));
        assert!(same_artist("", "Anyone"));
        assert!(!same_artist("Leeland", "Michael W. Smith"));
        assert!(!same_artist("Hillsong United", "Hillsong Worship"));
        assert!(!same_artist("Leeland", ""));
    }
}

#[cfg(test)]
mod ug_tests {
    /// Reaches Ultimate Guitar: run by hand (cargo test -- --ignored).
    #[test]
    #[ignore]
    fn finds_chord_sheets_on_ultimate_guitar() {
        let hits = tauri::async_runtime::block_on(super::ultimate_guitar("way maker")).unwrap();
        assert!(!hits.is_empty());
        assert!(hits[0].url.contains("/tab/"));
        assert_eq!(hits[0].kind, "chords");
        for h in hits.iter().take(5) {
            println!("{} | {} | {} | {}", h.kind, h.title, h.snippet, h.url);
        }
    }
}
