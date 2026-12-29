// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Songloft's native side on an iPhone or iPad: finding the Mac over Bonjour for sync (as
// two-edged-sword's tes-native does), keeping the screen on, and playing a song's recording in Music.

import MediaPlayer
import Network
import SwiftRs
import Tauri
import UIKit
import WebKit

class AwakeArgs: Decodable {
  let on: Bool
}

class BarsArgs: Decodable {
  let light: Bool
}

class PlaySongArgs: Decodable {
  let title: String
  let artist: String
  /// The song's Apple Music id, looked up by the page (web.rs's apple_music_song); none if not found.
  let storeId: String?
}

class MusicArgs: Decodable {
  /// "state", "pause" or "toggle".
  let action: String
}

/// Letters and digits only, lower case: "Amazing Grace (My Chains Are Gone)" and "amazing grace" compare.
private func norm(_ s: String) -> String {
  String(s.lowercased().unicodeScalars.filter { CharacterSet.alphanumerics.contains($0) })
}

/// The song in the device's own library: its title, by the artist named (any artist when none is).
private func inLibrary(_ title: String, _ artist: String) -> MPMediaItem? {
  let want = norm(title)
  let by = norm(artist)
  if want.isEmpty { return nil }
  let q = MPMediaQuery.songs()
  q.addFilterPredicate(MPMediaPropertyPredicate(value: title, forProperty: MPMediaItemPropertyTitle, comparisonType: .contains))
  let items = (q.items ?? []).filter { item in
    let t = norm(item.title ?? "")
    let a = norm(item.artist ?? "")
    return (t.hasPrefix(want) || want.hasPrefix(t)) && !t.isEmpty && (by.isEmpty || a.contains(by) || (!a.isEmpty && by.contains(a)))
  }
  // The exact title first, and one that plays here rather than in the cloud.
  return items.first { norm($0.title ?? "") == want && !$0.isCloudItem } ?? items.first { norm($0.title ?? "") == want } ?? items.first
}

struct FoundMac: Encodable {
  let name: String
  let host: String
  let port: Int
}

/// One search for Macs running Songloft on this Wi-Fi.
class MacFinder {
  private var browser: NWBrowser?
  private var conns: [NWConnection] = []
  private var found: [FoundMac] = []
  private let q = DispatchQueue(label: "songloft.macfinder")
  /// Called when the first Mac's address is known.
  private var done: (() -> Void)?

  func find(_ cb: @escaping ([FoundMac]) -> Void) {
    q.async {
      self.found = []
      self.conns = []
      let b = NWBrowser(for: .bonjour(type: "_songloft._tcp", domain: "local."), using: .tcp)
      self.browser = b
      b.stateUpdateHandler = { st in
        if case .failed(let e) = st { NSLog("songloft-native: Bonjour browse failed: %@", "\(e)") }
        if case .waiting(let e) = st { NSLog("songloft-native: Bonjour browse waiting: %@", "\(e)") }
      }
      b.browseResultsChangedHandler = { results, _ in
        for r in results {
          guard case .service(let name, _, _, _) = r.endpoint else { continue }
          if self.conns.contains(where: { $0.endpoint == r.endpoint }) { continue }
          // Connected to once, to learn the address it resolves to; then closed.
          let c = NWConnection(to: r.endpoint, using: .tcp)
          self.conns.append(c)
          c.stateUpdateHandler = { cs in
            if case .ready = cs {
              if case .hostPort(let host, let port)? = c.currentPath?.remoteEndpoint {
                var h = "\(host)"
                if let pct = h.firstIndex(of: "%") { h = String(h[..<pct]) }
                self.found.removeAll { $0.name == name }
                self.found.append(FoundMac(name: name, host: h, port: Int(port.rawValue)))
                self.done?()
                self.done = nil
              }
              c.cancel()
            } else if case .failed = cs {
              c.cancel()
            }
          }
          c.start(queue: self.q)
        }
      }
      b.start(queue: self.q)
      // Answered a moment after the first Mac is found (others on the network have time to show), or
      // after six seconds: the first search can wait on the "local network" permission prompt.
      var answered = false
      let answer = {
        if answered { return }
        answered = true
        b.cancel()
        self.conns.forEach { $0.cancel() }
        cb(self.found)
      }
      self.done = { self.q.asyncAfter(deadline: .now() + 1) { answer() } }
      self.q.asyncAfter(deadline: .now() + 6) { answer() }
    }
  }
}

class SongloftNativePlugin: Plugin {
  /// Each search its own finder, kept until it answers, so two at once don't share one.
  private var finders: [ObjectIdentifier: MacFinder] = [:]
  private weak var web: WKWebView?
  private var settled = false

  public override func load(webview: WKWebView) {
    super.load(webview: webview)
    web = webview
    NotificationCenter.default.addObserver(
      self, selector: #selector(settle), name: UIApplication.didBecomeActiveNotification, object: nil)
    // No rubber-banding of the whole page, and no pinch zoom: the sheet scrolls, the app doesn't.
    DispatchQueue.main.async {
      webview.scrollView.bounces = false
      webview.scrollView.pinchGestureRecognizer?.isEnabled = false
      self.settle()
    }
  }

  /// Tauri's window starts out taking an iPhone to be on its side, and iOS then opens the share sheet as a narrow strip.
  /// Putting its contents back in, once it's showing, sets it right (found in Scrubstime, measured on iOS 27.2).
  @objc private func settle() {
    guard !settled, let window = web?.window, window.windowScene?.activationState == .foregroundActive else { return }
    settled = true
    let root = window.rootViewController
    window.rootViewController = nil
    window.rootViewController = root
    window.makeKeyAndVisible()
  }

  @objc public func discover(_ invoke: Invoke) {
    DispatchQueue.main.async {
      let f = MacFinder()
      let key = ObjectIdentifier(f)
      self.finders[key] = f
      f.find { found in
        invoke.resolve(["list": found])
        DispatchQueue.main.async { self.finders[key] = nil }
      }
    }
  }

  /// Plays the song in Music, Songloft staying on screen: from the library if it's there, otherwise from
  /// Apple Music by its id (which needs a subscription). Asks for access to Music the first time.
  /// Answers how it played: "library", "store", or "none" (no access, not found, or no subscription).
  @objc public func playSong(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(PlaySongArgs.self)
    let go: (MPMediaLibraryAuthorizationStatus) -> Void = { st in
      DispatchQueue.main.async {
        guard st == .authorized else { return invoke.resolve(["how": "none"]) }
        let player = MPMusicPlayerController.systemMusicPlayer
        if let item = inLibrary(args.title, args.artist) {
          player.setQueue(with: MPMediaItemCollection(items: [item]))
          player.play()
          return invoke.resolve(["how": "library"])
        }
        guard let id = args.storeId, !id.isEmpty else { return invoke.resolve(["how": "none"]) }
        player.setQueue(with: [id])
        player.prepareToPlay { err in
          DispatchQueue.main.async {
            if let err = err {
              NSLog("songloft-native: Apple Music couldn't play %@: %@", id, "\(err)")
              return invoke.resolve(["how": "none"])
            }
            player.play()
            invoke.resolve(["how": "store"])
          }
        }
      }
    }
    let st = MPMediaLibrary.authorizationStatus()
    if st == .notDetermined { MPMediaLibrary.requestAuthorization(go) } else { go(st) }
  }

  /// The play/pause button (player.ts): whether Music is playing, paused or neither, and its press.
  @objc public func music(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(MusicArgs.self)
    DispatchQueue.main.async {
      guard MPMediaLibrary.authorizationStatus() == .authorized else { return invoke.resolve(["state": "off"]) }
      let player = MPMusicPlayerController.systemMusicPlayer
      if args.action == "pause" { player.pause() }
      if args.action == "toggle" {
        if player.playbackState == .playing { player.pause() } else { player.play() }
      }
      let state: String
      switch player.playbackState {
      case .playing, .seekingForward, .seekingBackward: state = "playing"
      case .paused, .interrupted: state = "paused"
      default: state = "off"
      }
      invoke.resolve(["state": state])
    }
  }

  /// The screen stays on while Songloft is in front (iOS lets it sleep again when another app is).
  @objc public func keepAwake(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(AwakeArgs.self)
    DispatchQueue.main.async {
      UIApplication.shared.isIdleTimerDisabled = args.on
      invoke.resolve()
    }
  }
}

extension SongloftNativePlugin {
  /// The app's theme, not the system's, for the status bar's clock and icons and for iOS's own keyboard,
  /// menus and sheets: dark ones over Porcelain, light ones over Graphite (Android's lightBars).
  @objc public func bars(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(BarsArgs.self)
    DispatchQueue.main.async {
      let style: UIUserInterfaceStyle = args.light ? .light : .dark
      for scene in UIApplication.shared.connectedScenes {
        (scene as? UIWindowScene)?.windows.forEach { $0.overrideUserInterfaceStyle = style }
      }
      self.settle()
      invoke.resolve()
    }
  }
}

@_cdecl("init_plugin_songloft_native")
public func initPlugin() -> Plugin {
  return SongloftNativePlugin()
}
