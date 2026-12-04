// The Mac app: the same library the tablet app builds as its entry point (lib.rs).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    songloft_lib::run()
}
