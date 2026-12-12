// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

const COMMANDS: &[&str] = &["discover", "keep_awake", "play_song", "music", "bars"];

fn main() {
    tauri_plugin::Builder::new(COMMANDS).ios_path("ios").build();
}
