// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

//! Songloft's native side on an iPhone or iPad (Swift, in `ios/`), as two-edged-sword's tes-native:
//! finding the Mac over Bonjour for sync, keeping the screen on, and playing a song's recording in
//! Music. Android does the same in MainActivity.kt; elsewhere these commands do nothing.

use tauri::plugin::{Builder, TauriPlugin};
use tauri::{command, AppHandle, Runtime};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_songloft_native);

#[cfg(target_os = "ios")]
struct Native<R: Runtime>(tauri::plugin::PluginHandle<R>);

/// Macs with Songloft open on this Wi-Fi, found over Bonjour (`_songloft._tcp`) for a few seconds:
/// each one's name, address and port.
#[command]
async fn discover<R: Runtime>(app: AppHandle<R>) -> Result<serde_json::Value, String> {
    #[cfg(target_os = "ios")]
    {
        use tauri::Manager;
        return app
            .state::<Native<R>>()
            .0
            .run_mobile_plugin::<serde_json::Value>("discover", ())
            .map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = app;
        Ok(serde_json::json!([]))
    }
}

#[derive(serde::Serialize)]
struct Awake {
    on: bool,
}

/// The screen kept on while Songloft is in front, or left to sleep again.
#[command]
async fn keep_awake<R: Runtime>(app: AppHandle<R>, on: bool) -> Result<(), String> {
    #[cfg(target_os = "ios")]
    {
        use tauri::Manager;
        return app
            .state::<Native<R>>()
            .0
            .run_mobile_plugin::<()>("keepAwake", Awake { on })
            .map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = (app, Awake { on });
        Ok(())
    }
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct PlaySong {
    title: String,
    artist: String,
    store_id: Option<String>,
}

/// Plays the song in Music: from the library, or from Apple Music by its id. Answers `{ how }`:
/// "library", "store" or "none".
#[command]
async fn play_song<R: Runtime>(
    app: AppHandle<R>,
    title: String,
    artist: String,
    store_id: Option<String>,
) -> Result<serde_json::Value, String> {
    let args = PlaySong {
        title,
        artist,
        store_id,
    };
    #[cfg(target_os = "ios")]
    {
        use tauri::Manager;
        return app
            .state::<Native<R>>()
            .0
            .run_mobile_plugin::<serde_json::Value>("playSong", args)
            .map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = (app, args);
        Ok(serde_json::json!({ "how": "none" }))
    }
}

#[derive(serde::Serialize)]
struct Music {
    action: String,
}

/// Music's state for the play/pause button, after `action`: "state", "pause" or "toggle".
/// Answers `{ state }`: "playing", "paused" or "off".
#[command]
async fn music<R: Runtime>(app: AppHandle<R>, action: String) -> Result<serde_json::Value, String> {
    let args = Music { action };
    #[cfg(target_os = "ios")]
    {
        use tauri::Manager;
        return app
            .state::<Native<R>>()
            .0
            .run_mobile_plugin::<serde_json::Value>("music", args)
            .map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = (app, args);
        Ok(serde_json::json!({ "state": "off" }))
    }
}

#[derive(serde::Serialize)]
struct Bars {
    light: bool,
}

/// The status bar's clock and icons, and iOS's own keyboard and sheets, in the app's theme rather than
/// the system's (device.ts barsFor): dark over Porcelain, light over Graphite.
#[command]
async fn bars<R: Runtime>(app: AppHandle<R>, light: bool) -> Result<(), String> {
    #[cfg(target_os = "ios")]
    {
        use tauri::Manager;
        return app
            .state::<Native<R>>()
            .0
            .run_mobile_plugin::<()>("bars", Bars { light })
            .map_err(|e| e.to_string());
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = (app, Bars { light });
        Ok(())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("songloft-native")
        .invoke_handler(tauri::generate_handler![
            discover, keep_awake, play_song, music, bars
        ])
        .setup(|_app, _api| {
            #[cfg(target_os = "ios")]
            {
                use tauri::Manager;
                let handle = _api.register_ios_plugin(init_plugin_songloft_native)?;
                _app.manage(Native(handle));
            }
            Ok(())
        })
        .build()
}
