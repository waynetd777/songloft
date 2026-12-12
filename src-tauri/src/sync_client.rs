// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

//! Sync on a tablet (src/syncClient.ts; the Mac's sync.rs answers): pairing with the code the Mac
//! shows, and each request after that, encrypted with the key pairing agreed (sync_crypto.rs).
//! Two-edged-sword's phone side, with reqwest in place of ureq.

use crate::sync_crypto as crypto;
use std::time::Duration;

fn client(read: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(4))
        .timeout(Duration::from_secs(read))
        .no_proxy()
        .build()
        .map_err(|e| e.to_string())
}

/// Sends `body` and answers the reply's text; a failure in words (the Mac's own, or the network's).
/// One that needs the user starts with "!", for syncClient.ts to show as such.
async fn send(req: reqwest::RequestBuilder, body: String) -> Result<String, String> {
    let r = req
        .header("Content-Type", "application/json")
        .body(body)
        .send()
        .await
        .map_err(|e| e.to_string())?;
    let status = r.status().as_u16();
    let text = r.text().await.map_err(|e| e.to_string())?;
    match status {
        200 => Ok(text),
        401 => Err("not paired".into()),
        404 => Err(
            "Songloft on the computer needs updating before this device can sync with it.".into(),
        ),
        _ => Err(serde_json::from_str::<serde_json::Value>(&text)
            .ok()
            .and_then(|v| {
                v["error"].as_str().map(|e| {
                    if v["red"] == true {
                        format!("!{e}")
                    } else {
                        e.to_string()
                    }
                })
            })
            .unwrap_or_else(|| "The Mac couldn't sync.".into())),
    }
}

fn json(text: &str) -> Result<serde_json::Value, String> {
    serde_json::from_str(text).map_err(|e| e.to_string())
}

/// Pairs with the Mac at `url` using the code it shows: agrees a key with it, and checks the Mac has
/// the same one before answering. Answers {id, key, name}.
#[tauri::command]
pub async fn sync_pair(
    url: String,
    code: String,
    name: String,
) -> Result<serde_json::Value, String> {
    let (state, msg) = crypto::phone_start(&code);
    let c = client(15)?;
    let r = json(
        &send(
            c.post(format!("{url}/pair/start")),
            serde_json::json!({ "msg": msg }).to_string(),
        )
        .await?,
    )?;
    let (Some(session), Some(theirs)) = (r["session"].as_str(), r["msg"].as_str()) else {
        return Err("That isn't Songloft, or it's an older version. Update it on the Mac.".into());
    };
    // A message that isn't SPAKE2's is the same to the user as a wrong code.
    let shared = crypto::phone_finish(state, &msg, theirs)
        .map_err(|_| "That code isn't the one shown on the Mac, or it has expired.".to_string())?;
    let body =
        serde_json::json!({ "session": session, "proof": shared.phone_proof(), "name": name });
    let r = json(&send(c.post(format!("{url}/pair/finish")), body.to_string()).await?)?;
    // The Mac proves it has the key too: otherwise something else answered.
    if !r["proof"]
        .as_str()
        .is_some_and(|p| shared.check_computer(p))
    {
        return Err("The Mac couldn't be checked, so it wasn't paired. Try again.".into());
    }
    let id = r["id"].as_str().ok_or("The Mac couldn't pair.")?;
    Ok(serde_json::json!({ "id": id, "key": crypto::hex(&shared.key), "name": r["name"] }))
}

/// One encrypted request to the paired Mac (/hello, which only proves it's the one paired with, or
/// /sync); answers what it sent back, checked and decrypted. `ctr` is higher on every call.
#[tauri::command]
pub async fn sync_call(
    url: String,
    id: String,
    key: String,
    ctr: u64,
    path: String,
    body: serde_json::Value,
) -> Result<serde_json::Value, String> {
    if path != "/hello" && path != "/sync" {
        return Err("bad path".into());
    }
    let key = crypto::unhex(&key)
        .filter(|k| k.len() == 32)
        .ok_or("not paired")?;
    let sealed = crypto::seal(
        &key,
        &crypto::request_aad(&id, &path),
        serde_json::json!({ "ctr": ctr, "body": body })
            .to_string()
            .as_bytes(),
    )?;
    let read = if path == "/sync" { 40 } else { 6 };
    let text = send(
        client(read)?
            .post(format!("{url}{path}"))
            .header("X-Songloft-Device", &id),
        sealed,
    )
    .await?;
    let plain = crypto::open(&key, &crypto::reply_aad(&id, &path, ctr), &text).map_err(|_| {
        "The answer didn't come from the computer this device is paired with.".to_string()
    })?;
    serde_json::from_slice(&plain).map_err(|e| e.to_string())
}
