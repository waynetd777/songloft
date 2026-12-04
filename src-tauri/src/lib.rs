//! Songloft's app shell: the front end in `src/` in a native window on the Mac, and full screen on an
//! Android tablet. The prototype's dev-server routes (`server/`) are commands here: `src/api.ts` calls
//! them in the app and the dev server in the browser.

mod onsong;
mod tidy;
mod web;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Links out (Listen's Apple Music and YouTube) open in their own app or the browser, never in the
        // app's web view: on Android a link there replaced Songloft with no way back.
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![
            web::fetch_page,
            web::search_lyrics,
            web::look_up_tempo,
            web::search_songs,
            tidy::tidy_song,
            onsong::read_onsong_backup,
        ])
        .run(tauri::generate_context!())
        .expect("Songloft couldn't start");
}
