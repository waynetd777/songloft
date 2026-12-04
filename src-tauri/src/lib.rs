//! Songloft's app shell: the front end in `src/` in a native window on the Mac, and full screen on an
//! Android tablet. The prototype's dev-server routes (`server/`) are commands here: `src/api.ts` calls
//! them in the app and the dev server in the browser.

mod onsong;
mod tidy;
mod web;

#[cfg(desktop)]
mod desktop {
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
        if size.width <= screen.width + 1.0 && size.height <= screen.height + 1.0 {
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
    static AWAKE: std::sync::Mutex<Option<std::process::Child>> = std::sync::Mutex::new(None);

    /// Keep the display and the Mac awake while a song plays or is full screen, or let them sleep.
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

    pub fn save(app: &AppHandle) {
        let _ = app.save_window_state(STATE_FLAGS);
    }

    pub fn setup(app: &tauri::App) {
        let Some(w) = app.get_webview_window("main") else {
            return;
        };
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
    }
    builder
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
            #[cfg(desktop)]
            desktop::keep_awake,
        ])
        .setup(|_app| {
            #[cfg(desktop)]
            desktop::setup(_app);
            Ok(())
        })
        .build(tauri::generate_context!())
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
