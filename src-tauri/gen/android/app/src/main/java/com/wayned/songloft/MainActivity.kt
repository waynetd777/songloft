// Copyright © 2026 Wayne Davies. Free software under the GNU General Public License, version 3 or later.
// SPDX-License-Identifier: GPL-3.0-or-later. See LICENSE in the project root.

package com.wayned.songloft

import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ComponentName
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.media.AudioManager
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.content.FileProvider
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : TauriActivity() {
  // Back is the app's (below): it closes what's open, as Esc does, rather than going back in the web
  // view's history or leaving the app.
  override val handleBackNavigation: Boolean = false
  private var web: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    // A phone stays upright (the manifest starts every device so, with no turn at launch); a tablet
    // (600dp across its narrow side) turns with the device.
    if (resources.configuration.smallestScreenWidthDp >= 600) {
      requestedOrientation = ActivityInfo.SCREEN_ORIENTATION_FULL_USER
    }
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    // The app sets its own text size (A− and A+); Android's font size setting would scale it again.
    webView.settings.textZoom = 100
    // No pinch or double-tap zoom: the page is laid out for the screen, and a pinch mid-song lost it.
    webView.settings.setSupportZoom(false)
    webView.settings.builtInZoomControls = false
    webView.settings.displayZoomControls = false
    web = webView
    webView.addJavascriptInterface(Bridge(), "SongloftAndroid")
    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          // songloftBack (src/device.ts) closes the drawer, a menu, a dialog or full screen, and says
          // whether it did; with nothing open, Back leaves the app as usual.
          webView.evaluateJavascript("window.songloftBack ? window.songloftBack() : false") { done ->
            if (done != "true") moveTaskToBack(true)
          }
        }
      },
    )
  }

  // What the page asks of Android (src/device.ts, src/links.ts).
  inner class Bridge {
    // Apple Music's app ignores the term in a music.apple.com search link, but takes a media search
    // and opens its best match. Returns false when no app takes it, so the page opens the link instead.
    @JavascriptInterface
    fun mediaSearch(
      pkg: String,
      query: String,
    ): Boolean {
      val intent =
        Intent(MediaStore.INTENT_ACTION_MEDIA_SEARCH)
          .setPackage(pkg)
          .putExtra("query", query)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      // started, not looked up first: Android hides other apps from a lookup unless the manifest names them
      return try {
        startActivity(intent)
        true
      } catch (e: ActivityNotFoundException) {
        false
      }
    }

    // A link opened in a given app (Listen: Apple Music's song, found by the artist named), not the
    // browser. False when the app isn't there.
    @JavascriptInterface
    fun openIn(
      pkg: String,
      url: String,
    ): Boolean =
      try {
        startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).setPackage(pkg).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
      } catch (e: ActivityNotFoundException) {
        false
      }

    // Apple Music started on the song (Listen), through notification access (MediaListener.kt): its
    // player is asked to play the song's catalogue id, the one request of another app's it obeys. Open, it
    // plays in the background; not, the song's page opens first so its player starts, then it plays. False
    // without notification access: the page alone opens then (openIn).
    @JavascriptInterface
    fun playIn(
      pkg: String,
      url: String,
    ): Boolean {
      if (!playAccess()) return false
      val sessions = getSystemService(Context.MEDIA_SESSION_SERVICE) as MediaSessionManager
      val me = ComponentName(this@MainActivity, MediaListener::class.java)
      val id =
        android.net.Uri
          .parse(url)
          .lastPathSegment ?: return false

      fun player(): MediaController? =
        try {
          sessions.getActiveSessions(me).firstOrNull { it.packageName == pkg }
        } catch (e: SecurityException) {
          null
        }
      val now = player()
      if (now != null) {
        now.transportControls.playFromMediaId(id, Bundle())
        return true
      }
      if (!openIn(pkg, url)) return false
      // Its player appears once it has started: looked for every half second, for ten.
      val main = Handler(Looper.getMainLooper())

      fun wait(left: Int) {
        val p = player()
        if (p != null) {
          main.postDelayed({ p.transportControls.playFromMediaId(id, Bundle()) }, 800)
        } else if (left > 0) {
          main.postDelayed({ wait(left - 1) }, 500)
        }
      }
      main.post { wait(20) }
      return true
    }

    // Whether Songloft has notification access, so Listen can start songs (playIn).
    @JavascriptInterface
    fun playAccess(): Boolean =
      try {
        (getSystemService(Context.MEDIA_SESSION_SERVICE) as MediaSessionManager)
          .getActiveSessions(ComponentName(this@MainActivity, MediaListener::class.java))
        true
      } catch (e: SecurityException) {
        false
      }

    // Android's notification access settings, to give it.
    @JavascriptInterface
    fun askPlayAccess() {
      startActivity(Intent(android.provider.Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    // The song screen's play/pause button: whether music is playing (in any app, Apple Music most likely,
    // after Listen), and the play or pause key sent to whichever app plays it.
    @JavascriptInterface
    fun musicActive(): Boolean = (getSystemService(Context.AUDIO_SERVICE) as AudioManager).isMusicActive

    // Play or pause, not a toggle: a key that reaches the app twice, or late, can't turn it the wrong way.
    @JavascriptInterface
    fun mediaKey(play: Boolean) {
      val audio = getSystemService(Context.AUDIO_SERVICE) as AudioManager
      val code = if (play) KeyEvent.KEYCODE_MEDIA_PLAY else KeyEvent.KEYCODE_MEDIA_PAUSE
      audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, code))
      audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, code))
    }

    // Back up and Save as ChordPro (src/share.ts): the file written to the device's Downloads, since the
    // web view drops a page's downloads. Through MediaStore, which needs no permission (Android 10 on);
    // false on older Androids or when it can't be written.
    @JavascriptInterface
    fun saveDownload(
      name: String,
      mime: String,
      text: String,
    ): Boolean {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return false
      return try {
        val values =
          ContentValues().apply {
            put(MediaStore.Downloads.DISPLAY_NAME, name)
            put(MediaStore.Downloads.MIME_TYPE, mime)
          }
        val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: return false
        // A file that couldn't be written isn't left empty in Downloads.
        val written =
          try {
            contentResolver.openOutputStream(uri)?.use { it.write(text.toByteArray()) } != null
          } catch (e: Exception) {
            false
          }
        if (!written) contentResolver.delete(uri, null, null)
        written
      } catch (e: Exception) {
        false
      }
    }

    // Share… (src/share.ts): the file handed to Android's share sheet (Messages, Mail, Drive, Nearby), as
    // an iPhone's web view does by itself. Written to the app's cache, where the last one shared is all
    // that's kept, and lent to the app chosen through the FileProvider the manifest declares. False when
    // it couldn't be written or no share sheet opened.
    @JavascriptInterface
    fun shareFile(
      name: String,
      mime: String,
      text: String,
      title: String,
    ): Boolean =
      try {
        val dir = java.io.File(cacheDir, "shared")
        dir.mkdirs()
        dir.listFiles()?.forEach { it.delete() }
        val file = java.io.File(dir, name.replace(Regex("[/\\\\]"), "-"))
        file.writeText(text)
        val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.fileprovider", file)
        val send =
          Intent(Intent.ACTION_SEND)
            .setType(mime)
            .putExtra(Intent.EXTRA_STREAM, uri)
            .putExtra(Intent.EXTRA_SUBJECT, title)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        // The share sheet's own preview reads the file too.
        send.clipData = ClipData.newRawUri(name, uri)
        startActivity(Intent.createChooser(send, null))
        true
      } catch (e: Exception) {
        false
      }

    // The screen stays on while the page asks (src/device.ts: whenever the app is open).
    @JavascriptInterface
    fun keepAwake(on: Boolean) {
      runOnUiThread {
        if (on) {
          window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } else {
          window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
      }
    }

    // Sync (src/syncClient.ts): Songloft on a Mac on this Wi-Fi, found over Bonjour for three seconds,
    // then each resolved in turn (older Androids resolve one at a time). The list goes to the page's
    // window.songloftFound(id, list) as [{name, host, port}]. Two-edged-sword's discover, as a bridge call.
    // From Android 17 the search needs the local network permission: without it Android shows its own
    // device picker for each search, which took the app to the background and, coming back, started
    // another. It's asked for only when ask is set (pairing, or Sync pressed); an automatic sync without
    // it finds nothing, quietly.
    @JavascriptInterface
    fun discover(
      id: String,
      ask: Boolean,
    ) {
      val perm = "android.permission.ACCESS_LOCAL_NETWORK"
      if (Build.VERSION.SDK_INT < 37 || checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) {
        search(id)
      } else if (!ask) {
        found(id, JSONArray())
      } else {
        runOnUiThread { requestPermissions(arrayOf(perm)) { ok -> if (ok == true) search(id) else found(id, JSONArray()) } }
      }
    }

    private fun found(
      id: String,
      out: JSONArray,
    ) {
      val js = "window.songloftFound && window.songloftFound(${JSONObject.quote(id)}, $out)"
      runOnUiThread { web?.evaluateJavascript(js, null) }
    }

    private fun search(id: String) {
      val nsd = getSystemService(Context.NSD_SERVICE) as NsdManager
      val seen = mutableListOf<NsdServiceInfo>()
      val out = JSONArray()
      val done = { found(id, out) }
      val listener =
        object : NsdManager.DiscoveryListener {
          override fun onDiscoveryStarted(t: String) {}

          override fun onDiscoveryStopped(t: String) {}

          override fun onStartDiscoveryFailed(
            t: String,
            code: Int,
          ) {}

          override fun onStopDiscoveryFailed(
            t: String,
            code: Int,
          ) {}

          override fun onServiceFound(s: NsdServiceInfo) {
            synchronized(seen) { if (seen.none { it.serviceName == s.serviceName }) seen.add(s) }
          }

          override fun onServiceLost(s: NsdServiceInfo) {}
        }
      try {
        nsd.discoverServices("_songloft._tcp", NsdManager.PROTOCOL_DNS_SD, listener)
      } catch (_: Exception) {
        done()
        return
      }
      Handler(Looper.getMainLooper()).postDelayed({
        try {
          nsd.stopServiceDiscovery(listener)
        } catch (_: Exception) {
        }
        val todo = synchronized(seen) { seen.toMutableList() }

        fun next() {
          val s = todo.removeFirstOrNull()
          if (s == null) {
            done()
            return
          }
          @Suppress("DEPRECATION")
          nsd.resolveService(
            s,
            object : NsdManager.ResolveListener {
              override fun onResolveFailed(
                i: NsdServiceInfo,
                code: Int,
              ) {
                next()
              }

              override fun onServiceResolved(i: NsdServiceInfo) {
                // A home-network IPv4 address: an IPv6 link-local one (fe80::) can't be connected to
                // without its interface, and the Mac's loopback would be this tablet. Else the address
                // the Mac put in its announcement (sync.rs), as Android may resolve only fe80::.
                @Suppress("DEPRECATION")
                val all: List<java.net.InetAddress> =
                  if (android.os.Build.VERSION.SDK_INT >= 34) i.hostAddresses else listOfNotNull(i.host)
                val usable = all.filter { !it.isLoopbackAddress && !it.isLinkLocalAddress && !it.isAnyLocalAddress }
                val v4 = usable.firstOrNull { it is java.net.Inet4Address && it.isSiteLocalAddress }?.hostAddress
                val told = i.attributes["ip"]?.let { String(it) }?.takeIf { it.isNotBlank() }
                val host = v4 ?: told ?: usable.firstOrNull { it is java.net.Inet4Address }?.hostAddress
                if (host != null) {
                  out.put(
                    JSONObject()
                      .put("name", i.serviceName)
                      .put("host", host.substringBefore('%'))
                      .put("port", i.port),
                  )
                }
                next()
              }
            },
          )
        }
        next()
      }, 3000)
    }

    // Dark icons in the status and navigation bars over Porcelain, light ones over Graphite.
    @JavascriptInterface
    fun lightBars(light: Boolean) {
      runOnUiThread {
        val c = WindowInsetsControllerCompat(window, window.decorView)
        c.isAppearanceLightStatusBars = light
        c.isAppearanceLightNavigationBars = light
      }
    }
  }
}