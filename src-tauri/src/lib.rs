// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

//! Songloft's app shell: the front end in `src/` in a native window on a Mac or a Windows PC, and full screen on an
//! Android or iOS tablet or phone. The prototype's dev-server routes (`server/`) are commands here: `src/api.ts` calls
//! them in the app and the dev server in the browser.

mod onsong;
#[cfg(windows)]
mod single_instance_win;
#[cfg(windows)]
mod snap_win;
mod store;
// Sync between the Mac and the tablets: the Mac's server (sync.rs), a tablet's requests (sync_client.rs).
#[cfg(desktop)]
mod sync;
mod sync_client;
mod sync_crypto;
mod tidy;
mod web;

#[cfg(desktop)]
mod desktop {
    use super::sync;
    use std::sync::Arc;
    use tauri::{AppHandle, Manager};
    use tauri_plugin_window_state::{AppHandleExt, StateFlags};

    /// Everything but VISIBLE: the window starts hidden and is shown once it's painted, which restoring
    /// visibility would undo.
    pub const STATE_FLAGS: StateFlags = StateFlags::all().difference(StateFlags::VISIBLE);

    /// The window's first size (tauri.conf.json).
    const FIRST: (f64, f64) = (1440.0, 900.0);

    /// A window bigger than its screen (saved on a larger display that's gone) goes back to its first
    /// size, or the screen's if that is smaller, in the middle of the screen.
    pub fn fit_on_screen(w: &tauri::WebviewWindow) {
        if w.is_maximized().unwrap_or(false) || w.is_fullscreen().unwrap_or(false) {
            return;
        }
        let Some(m) = w
            .current_monitor()
            .ok()
            .flatten()
            .or_else(|| w.primary_monitor().ok().flatten())
        else {
            return;
        };
        let scale = m.scale_factor();
        let screen = m.size().to_logical::<f64>(scale);
        let Ok(size) = w.outer_size() else { return };
        let size = size.to_logical::<f64>(w.scale_factor().unwrap_or(scale));
        // Windows counts the invisible resize border in a window's size, so one that fills the screen
        // measures a little more than it.
        let slack = if cfg!(windows) { 32.0 } else { 1.0 };
        if size.width <= screen.width + slack && size.height <= screen.height + slack {
            return;
        }
        let fit = tauri::LogicalSize::new(FIRST.0.min(screen.width), FIRST.1.min(screen.height));
        let _ = w.set_size(fit);
        let at = m.position().to_logical::<f64>(scale);
        let _ = w.set_position(tauri::LogicalPosition::new(
            at.x + (screen.width - fit.width) / 2.0,
            at.y + (screen.height - fit.height) / 2.0,
        ));
    }

    pub fn show_main(app: &AppHandle) {
        if let Some(w) = app.get_webview_window("main") {
            let _ = w.show();
            let _ = w.unminimize();
            let _ = w.set_focus();
        }
    }

    /// caffeinate, while the screen is kept on: it ends with this app (-w), so a crash can't leave the
    /// Mac awake.
    #[cfg(not(windows))]
    static AWAKE: std::sync::Mutex<Option<std::process::Child>> = std::sync::Mutex::new(None);

    /// Keep the display and the PC awake while a song plays or is full screen, or let them sleep. The
    /// request is the calling thread's and ends with it: commands that aren't async run on the main one.
    #[cfg(windows)]
    #[tauri::command]
    pub fn keep_awake(on: bool) {
        use windows_sys::Win32::System::Power::{
            SetThreadExecutionState, ES_CONTINUOUS, ES_DISPLAY_REQUIRED, ES_SYSTEM_REQUIRED,
        };
        let state = if on {
            ES_CONTINUOUS | ES_DISPLAY_REQUIRED | ES_SYSTEM_REQUIRED
        } else {
            ES_CONTINUOUS
        };
        unsafe { SetThreadExecutionState(state) };
    }

    /// Keep the display and the Mac awake while a song plays or is full screen, or let them sleep.
    #[cfg(not(windows))]
    #[tauri::command]
    pub fn keep_awake(on: bool) {
        let mut held = AWAKE.lock().unwrap_or_else(|e| e.into_inner());
        if on && held.is_none() {
            *held = std::process::Command::new("/usr/bin/caffeinate")
                .args(["-d", "-i", "-w", &std::process::id().to_string()])
                .spawn()
                .ok();
        } else if !on {
            if let Some(mut c) = held.take() {
                let _ = c.kill();
                let _ = c.wait();
            }
        }
    }

    /// A song played in Music (Listen, on the Mac), by the artist named. From the library if it's there, as two-edged-sword
    /// plays songs: Music plays a library track straight away, in the background. Otherwise from Apple
    /// Music, if `url` (a song link) was found: Music won't play a catalog song by id, so its link is
    /// opened and played. The link only shows the song, and Music plays from the start of its album, so
    /// Music is stopped first (play would carry on with what it had) and skipped, muted, to the song by
    /// `name`; it's left paused on the album if the song isn't found. Says where it played from: "library",
    /// "catalog" or "none". macOS asks once whether Songloft may control Music.
    #[tauri::command]
    pub async fn music_play(
        title: String,
        artist: String,
        url: String,
        name: String,
    ) -> Result<String, String> {
        // The library's songs of this title, then the first by the artist named (web.rs's same_artist,
        // which forgives a slip in its spelling) played: another artist's version isn't.
        const LIST: &str = r#"function run(argv) {
  const ts = Application("Music").libraryPlaylists[0].tracks.whose({ name: { _beginsWith: argv[0] } })();
  return JSON.stringify(ts.map((t) => [t.name(), t.artist(), t.persistentID()]));
}"#;
        const PLAY: &str = r#"function run(argv) {
  Application("Music").libraryPlaylists[0].tracks.whose({ persistentID: argv[0] })()[0].play();
}"#;
        let jxa = |script: &'static str, arg: String| {
            tauri::async_runtime::spawn_blocking(move || {
                std::process::Command::new("/usr/bin/osascript")
                    .args(["-l", "JavaScript", "-e", script, &arg])
                    .output()
            })
        };
        // Off the main thread: the first time, it waits on macOS's prompt.
        let out = jxa(LIST, title.trim().to_string())
            .await
            .map_err(|e| e.to_string())?
            .map_err(|e| e.to_string())?;
        let songs: Vec<(String, String, String)> =
            serde_json::from_slice(&out.stdout).unwrap_or_default();
        if let Some((_, _, id)) = songs
            .iter()
            .find(|(_, a, _)| crate::web::same_artist(&artist, a))
        {
            jxa(PLAY, id.clone())
                .await
                .map_err(|e| e.to_string())?
                .map_err(|e| e.to_string())?;
            return Ok("library".into());
        }
        let Some(rest) = url.strip_prefix("https://music.apple.com/") else {
            return Ok("none".into());
        };
        let link = format!("music://music.apple.com/{rest}");
        const SCRIPT: &str = r#"on run argv
  set want to item 1 of argv
  set link to item 2 of argv
  tell application "Music" to stop
  open location link
  delay 3
  tell application "Music"
    set vol to sound volume
    set found to false
    try
      set sound volume to 0
      play
      set now to ""
      repeat 20 times
        try
          set now to name of current track
          exit repeat
        end try
        delay 0.25
      end repeat
      repeat 40 times
        if now is want then
          set found to true
          exit repeat
        end if
        set was to now
        next track
        repeat 12 times
          delay 0.15
          try
            set now to name of current track
          end try
          if now is not was then exit repeat
        end repeat
        if now is was then exit repeat
      end repeat
      if found then
        set player position to 0
      else
        pause
      end if
    end try
    set sound volume to vol
  end tell
end run"#;
        // One at a time: a second run would read the first's muted volume and restore that.
        static FINDING: std::sync::Mutex<()> = std::sync::Mutex::new(());
        std::thread::spawn(move || {
            let _one = FINDING.lock().unwrap_or_else(|e| e.into_inner());
            let _ = std::process::Command::new("/usr/bin/osascript")
                .args(["-e", SCRIPT, &name, &link])
                .output();
        });
        Ok("catalog".into())
    }

    /// A JXA script run off the main thread, and what it printed.
    async fn jxa(script: &'static str) -> String {
        tauri::async_runtime::spawn_blocking(move || {
            std::process::Command::new("/usr/bin/osascript")
                .args(["-l", "JavaScript", "-e", script])
                .output()
                .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
                .unwrap_or_default()
        })
        .await
        .unwrap_or_default()
    }

    /// Music's player, for the song screen's play/pause button: "playing", "paused", "stopped", or "off"
    /// when Music isn't open (it isn't opened to ask).
    #[tauri::command]
    pub async fn music_state() -> String {
        jxa(r#"const m = Application("Music"); m.running() ? m.playerState() : "off""#).await
    }

    /// Music played or paused, if it's open.
    #[tauri::command]
    pub async fn music_toggle() {
        jxa(r#"const m = Application("Music"); if (m.running()) m.playpause(); """#).await;
    }

    /// Music paused, if it's open (another song opened in Songloft).
    #[tauri::command]
    pub async fn music_pause() {
        jxa(r#"const m = Application("Music"); if (m.running()) m.pause(); """#).await;
    }

    /// Sync, from the Tablets dialog (src/SyncDialog.tsx): a pairing code with this Mac's name, the
    /// port and its address (for a tablet that doesn't find it); the devices paired; forgetting one.
    #[tauri::command]
    pub fn sync_pair_code(
        s: tauri::State<Arc<sync::Sync>>,
    ) -> Result<(String, String, u16, String), String> {
        let code = s.inner().new_code()?;
        Ok((code, sync::computer_name(), s.port(), sync::local_ip()))
    }

    /// The pairing code no longer shown: it stops working at once.
    #[tauri::command]
    pub fn sync_cancel_code(s: tauri::State<Arc<sync::Sync>>) {
        s.inner().cancel_code();
    }

    #[tauri::command]
    pub fn sync_devices(s: tauri::State<Arc<sync::Sync>>) -> serde_json::Value {
        serde_json::to_value(s.infos()).unwrap_or_default()
    }

    #[tauri::command]
    pub fn sync_forget(s: tauri::State<Arc<sync::Sync>>, id: String) {
        s.inner().forget(&id);
    }

    /// The page's merge of a tablet's sync (src/syncHost.ts), sent back to it.
    #[tauri::command]
    pub fn sync_reply(s: tauri::State<Arc<sync::Sync>>, rid: u64, merged: serde_json::Value) {
        s.reply(rid, merged);
    }

    /// The day's backup, if there isn't one yet (sync.rs `daily_backup`): `text` is a `.songloft` file.
    #[tauri::command(async)]
    pub fn daily_backup(app: AppHandle, text: String) -> Result<(), String> {
        sync::daily_backup(&app, &text)
    }

    /// Back up and Save as ChordPro: the Mac's save dialog, then the file written where it says. The
    /// file's path, or None when the dialog was cancelled.
    #[tauri::command(async)]
    pub fn save_file(
        app: AppHandle,
        name: String,
        text: String,
        kind: String,
    ) -> Result<Option<String>, String> {
        use tauri_plugin_dialog::DialogExt;
        let ext = std::path::Path::new(&name)
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("txt")
            .to_string();
        let mut dialog = app
            .dialog()
            .file()
            .set_file_name(&name)
            .add_filter(&kind, &[ext.as_str()]);
        if let Ok(downloads) = app.path().download_dir() {
            dialog = dialog.set_directory(downloads);
        }
        let Some(chosen) = dialog.blocking_save_file() else {
            return Ok(None);
        };
        let path = chosen.into_path().map_err(|e| e.to_string())?;
        std::fs::write(&path, text).map_err(|e| e.to_string())?;
        Ok(Some(path.display().to_string()))
    }

    pub fn save(app: &AppHandle) {
        let _ = app.save_window_state(STATE_FLAGS);
    }

    /// Where the page's maximise button is (x, y, width, height in physical pixels of the window's
    /// client area), so Windows 11 offers its snap layouts over it (snap_win.rs); `None` when it
    /// isn't shown (src/WindowControls.tsx).
    #[cfg(windows)]
    #[tauri::command]
    pub fn window_max_button(window: tauri::WebviewWindow, rect: Option<(i32, i32, i32, i32)>) {
        crate::snap_win::set_max_button(&window, rect);
    }

    /// Before an update installs (src/Update.tsx): on Windows the installer ends the app without
    /// the usual goodbye, so the window's place is kept now.
    #[tauri::command]
    pub fn before_update(app: AppHandle) {
        save(&app);
    }

    /// On Windows the updater downloads each update's installer to a folder in Temp
    /// ("Songloft-1.0.1-updater-Zu7DmM") and leaves it there. By the time the app starts again that
    /// installer has done its work, so the folders go.
    #[cfg(windows)]
    fn remove_old_installers(name: &str) {
        let Ok(dir) = std::fs::read_dir(std::env::temp_dir()) else {
            return;
        };
        let prefix = format!("{name}-");
        for e in dir.flatten() {
            let n = e.file_name().to_string_lossy().into_owned();
            if n.starts_with(&prefix) && n.contains("-updater-") && e.path().is_dir() {
                let _ = std::fs::remove_dir_all(e.path());
            }
        }
    }

    /// The Mac menu bar's own items, added to the default menu: Check for Updates… under About in the
    /// app menu, and Songloft Help in the Help menu. Windows has no menu bar: both are in the help tray.
    #[cfg(target_os = "macos")]
    pub const MENU_UPDATES: &str = "check-updates";
    #[cfg(target_os = "macos")]
    pub const MENU_HELP: &str = "help";

    #[cfg(target_os = "macos")]
    fn add_to_menu(app: &AppHandle) -> tauri::Result<()> {
        use tauri::menu::{MenuItem, MenuItemKind, HELP_SUBMENU_ID};
        let Some(menu) = app.menu() else {
            return Ok(());
        };
        if let Some(MenuItemKind::Submenu(app_menu)) = menu.items()?.into_iter().next() {
            let item =
                MenuItem::with_id(app, MENU_UPDATES, "Check for Updates…", true, None::<&str>)?;
            app_menu.insert(&item, 1)?;
        }
        if let Some(help) = menu
            .get(HELP_SUBMENU_ID)
            .and_then(|i| i.as_submenu().cloned())
        {
            help.append(&MenuItem::with_id(
                app,
                MENU_HELP,
                "Songloft Help",
                true,
                None::<&str>,
            )?)?;
            help_shortcut();
        }
        Ok(())
    }

    /// ⌘? on Songloft Help. The menu's accelerators can't spell it (they'd give ⇧⌘/), so it's set on
    /// the AppKit item itself. Main thread, as setup is.
    #[cfg(target_os = "macos")]
    fn help_shortcut() {
        use objc2::runtime::{AnyClass, AnyObject};
        use objc2_foundation::NSString;
        let Some(cls) = AnyClass::get(c"NSApplication") else {
            return;
        };
        unsafe {
            let nsapp: *mut AnyObject = objc2::msg_send![cls, sharedApplication];
            if nsapp.is_null() {
                return;
            }
            let menu: *mut AnyObject = objc2::msg_send![nsapp, helpMenu];
            if menu.is_null() {
                return;
            }
            let title = NSString::from_str("Songloft Help");
            let item: *mut AnyObject = objc2::msg_send![menu, itemWithTitle: &*title];
            if item.is_null() {
                return;
            }
            let key = NSString::from_str("?");
            let _: () = objc2::msg_send![item, setKeyEquivalent: &*key];
            // NSEventModifierFlagCommand
            let _: () = objc2::msg_send![item, setKeyEquivalentModifierMask: 1usize << 20];
        }
    }

    /// A menu bar item chosen: the window comes forward and the front end does the rest (src/App.tsx
    /// opens the help, src/Update.tsx checks for updates).
    #[cfg(target_os = "macos")]
    pub fn menu_event(app: &AppHandle, id: &str) {
        use tauri::Emitter;
        if id == MENU_UPDATES || id == MENU_HELP {
            show_main(app);
            let _ = app.emit_to("main", &format!("menu-{id}"), ());
        }
    }

    pub fn setup(app: &tauri::App) {
        app.manage(Arc::new(sync::Sync::default()));
        sync::start(app.handle());
        #[cfg(target_os = "macos")]
        let _ = add_to_menu(app.handle());
        #[cfg(windows)]
        {
            let name = app.package_info().name.clone();
            std::thread::spawn(move || remove_old_installers(&name));
        }
        let Some(w) = app.get_webview_window("main") else {
            return;
        };
        // No native title bar on Windows either: src/WindowControls.tsx draws the window's buttons
        // and the headers drag it. Tao keeps the resize borders and snapping.
        #[cfg(windows)]
        {
            let _ = w.set_decorations(false);
            let _ = w.set_shadow(true);
        }
        // The window-state plugin puts the saved size back after this, so it's checked on resizes too.
        fit_on_screen(&w);
        let w_fit = w.clone();
        w.on_window_event(move |ev| match ev {
            tauri::WindowEvent::Resized(_) => fit_on_screen(&w_fit),
            // Kept as it closes, as well as on quitting (RunEvent::Exit, for ⌘Q).
            tauri::WindowEvent::CloseRequested { .. } => save(w_fit.app_handle()),
            _ => {}
        });
        // Painted in the stage's Graphite before it shows, so no white frame comes first. Keep in step
        // with --ground in src/styles.css.
        let _ = w.set_background_color(Some(tauri::window::Color(0x12, 0x14, 0x17, 255)));
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let context = tauri::generate_context!();
    #[cfg(windows)]
    {
        // One copy per session, settled before anything else: a second copy hands over to the first
        // and exits here (single_instance_win.rs). The single-instance plugin below is the channel
        // it hands over through. Release builds only, as the plugin is.
        if !cfg!(debug_assertions) {
            single_instance_win::claim(&context.config().identifier);
        }
        // The app has no console for a panic's message: it goes to crash.log in the data folder.
        if let Some(data) = std::env::var_os("APPDATA") {
            let log = std::path::PathBuf::from(data)
                .join(&context.config().identifier)
                .join("crash.log");
            std::panic::set_hook(Box::new(move |p| {
                use std::io::Write;
                let bt = std::backtrace::Backtrace::force_capture();
                if let Some(dir) = log.parent() {
                    let _ = std::fs::create_dir_all(dir);
                }
                let _ = std::fs::OpenOptions::new()
                    .create(true)
                    .append(true)
                    .open(&log)
                    .and_then(|mut f| {
                        writeln!(
                            f,
                            "{}: {p}\n{bt}\n",
                            chrono::Local::now().format("%Y-%m-%d %H:%M:%S")
                        )
                    });
            }));
        }
    }
    #[cfg_attr(mobile, allow(unused_mut))]
    let mut builder = tauri::Builder::default();
    #[cfg(desktop)]
    {
        // Opened again (open -n, or from a second place), the app brings its window forward rather than
        // running twice. Not in a debug build, so make app-dev runs beside the installed app. First, as
        // the plugin must be.
        if !cfg!(debug_assertions) {
            builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
                desktop::show_main(app)
            }));
        }
        builder = builder.plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(desktop::STATE_FLAGS)
                .build(),
        );
        builder = builder.plugin(tauri_plugin_dialog::init());
        // Updates (src/update.ts): the endpoint and the key every package is signed with are in
        // tauri.conf.json; tools/update_files.py and tools/update_windows.py write a release's files.
        builder = builder.plugin(tauri_plugin_updater::Builder::new().build());
        builder = builder.plugin(tauri_plugin_process::init());
    }
    // The Mac's menu bar (desktop.rs); phones and tablets have no menus, nor this method.
    #[cfg(target_os = "macos")]
    {
        builder = builder.on_menu_event(|app, ev| desktop::menu_event(app, ev.id().as_ref()));
    }
    builder
        // Links out (Listen's Apple Music and YouTube) open in their own app or the browser, never in the
        // app's web view: on Android a link there replaced Songloft with no way back.
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_songloft_native::init())
        .invoke_handler(tauri::generate_handler![
            web::fetch_page,
            web::search_lyrics,
            web::look_up_tempo,
            web::apple_music_song,
            web::search_songs,
            tidy::tidy_song,
            onsong::read_onsong_backup,
            store::store_load,
            store::store_set,
            store::store_remove,
            sync_client::sync_pair,
            sync_client::sync_call,
            #[cfg(desktop)]
            desktop::save_file,
            #[cfg(desktop)]
            desktop::keep_awake,
            #[cfg(desktop)]
            desktop::music_play,
            #[cfg(desktop)]
            desktop::music_state,
            #[cfg(desktop)]
            desktop::music_toggle,
            #[cfg(desktop)]
            desktop::music_pause,
            #[cfg(desktop)]
            desktop::sync_pair_code,
            #[cfg(desktop)]
            desktop::sync_cancel_code,
            #[cfg(desktop)]
            desktop::sync_devices,
            #[cfg(desktop)]
            desktop::sync_forget,
            #[cfg(desktop)]
            desktop::sync_reply,
            #[cfg(desktop)]
            desktop::daily_backup,
            #[cfg(desktop)]
            desktop::before_update,
            #[cfg(windows)]
            desktop::window_max_button,
        ])
        .setup(|_app| {
            #[cfg(desktop)]
            desktop::setup(_app);
            Ok(())
        })
        .build(context)
        .expect("Songloft couldn't start")
        .run(|_app, _ev| {
            #[cfg(desktop)]
            match _ev {
                tauri::RunEvent::Exit => {
                    desktop::save(_app);
                    desktop::keep_awake(false);
                }
                // The Dock icon clicked with the window closed or hidden.
                #[cfg(target_os = "macos")]
                tauri::RunEvent::Reopen { .. } => desktop::show_main(_app),
                _ => {}
            }
        });
}
