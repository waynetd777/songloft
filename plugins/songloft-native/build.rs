const COMMANDS: &[&str] = &["discover", "keep_awake"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).ios_path("ios").build();
}
