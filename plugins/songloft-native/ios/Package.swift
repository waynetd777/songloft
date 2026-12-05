// swift-tools-version:5.5

import PackageDescription

let package = Package(
    name: "tauri-plugin-songloft-native",
    platforms: [
        .iOS(.v15)
    ],
    products: [
        .library(
            name: "tauri-plugin-songloft-native",
            type: .static,
            targets: ["tauri-plugin-songloft-native"])
    ],
    dependencies: [
        .package(name: "Tauri", path: "../.tauri/tauri-api")
    ],
    targets: [
        .target(
            name: "tauri-plugin-songloft-native",
            dependencies: [
                .byName(name: "Tauri")
            ],
            path: "Sources")
    ]
)
