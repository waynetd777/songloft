//! Songloft's app shell: the front end in `src/` in a native window on the Mac, and full screen on an
//! Android tablet. The prototype's dev-server routes (`server/`) move here as commands next.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Links out (Listen's Apple Music and YouTube) open in their own app or the browser, never in the
        // app's web view: on Android a link there replaced Songloft with no way back.
        .plugin(tauri_plugin_opener::init())
        .run(tauri::generate_context!())
        .expect("Songloft couldn't start");
}
