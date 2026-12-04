//! Songloft's app shell: the front end in `src/` in a native window on the Mac, and full screen on an
//! Android tablet. The prototype's dev-server routes (`server/`) move here as commands next.

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("Songloft couldn't start");
}
