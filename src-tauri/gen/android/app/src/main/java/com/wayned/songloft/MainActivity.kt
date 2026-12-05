package com.wayned.songloft

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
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
          // songloftBack (src/android.ts) closes the drawer, a menu, a dialog or full screen, and says
          // whether it did; with nothing open, Back leaves the app as usual.
          webView.evaluateJavascript("window.songloftBack ? window.songloftBack() : false") { done ->
            if (done != "true") moveTaskToBack(true)
          }
        }
      },
    )
  }

  // What the page asks of Android (src/android.ts, src/links.ts).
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

    // The screen stays on while a song plays or is full screen.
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
    @JavascriptInterface
    fun discover(id: String) {
      val nsd = getSystemService(Context.NSD_SERVICE) as NsdManager
      val seen = mutableListOf<NsdServiceInfo>()
      val out = JSONArray()
      val done = {
        val js = "window.songloftFound && window.songloftFound(${JSONObject.quote(id)}, $out)"
        runOnUiThread { web?.evaluateJavascript(js, null) }
      }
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