package com.wayned.songloft

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ActivityInfo
import android.os.Bundle
import android.provider.MediaStore
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.view.WindowInsetsControllerCompat

class MainActivity : TauriActivity() {
  // Back is the app's (below): it closes what's open, as Esc does, rather than going back in the web
  // view's history or leaving the app.
  override val handleBackNavigation: Boolean = false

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