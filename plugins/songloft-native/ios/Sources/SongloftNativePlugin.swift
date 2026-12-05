// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

// Songloft's native side on an iPhone or iPad: finding the Mac over Bonjour for sync (as
// two-edged-sword's tes-native does), and keeping the screen on.

import Network
import SwiftRs
import Tauri
import UIKit
import WebKit

class AwakeArgs: Decodable {
  let on: Bool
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

  public override func load(webview: WKWebView) {
    super.load(webview: webview)
    // No rubber-banding of the whole page, and no pinch zoom: the sheet scrolls, the app doesn't.
    DispatchQueue.main.async {
      webview.scrollView.bounces = false
      webview.scrollView.pinchGestureRecognizer?.isEnabled = false
    }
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

  /// The screen stays on while Songloft is in front (iOS lets it sleep again when another app is).
  @objc public func keepAwake(_ invoke: Invoke) throws {
    let args = try invoke.parseArgs(AwakeArgs.self)
    DispatchQueue.main.async {
      UIApplication.shared.isIdleTimerDisabled = args.on
      invoke.resolve()
    }
  }
}

@_cdecl("init_plugin_songloft_native")
public func initPlugin() -> Plugin {
  return SongloftNativePlugin()
}
