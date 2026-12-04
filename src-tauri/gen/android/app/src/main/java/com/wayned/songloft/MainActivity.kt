package com.wayned.songloft

import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Bundle
import android.provider.MediaStore
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
  }

  override fun onWebViewCreate(webView: WebView) {
    webView.addJavascriptInterface(Links(), "SongloftAndroid")
  }

  // Apple Music's app ignores the term in a music.apple.com search link, but takes a media search
  // and opens its best match. Returns false when no app takes it, so the page opens the link instead.
  inner class Links {
    @JavascriptInterface
    fun mediaSearch(pkg: String, query: String): Boolean {
      val intent = Intent(MediaStore.INTENT_ACTION_MEDIA_SEARCH)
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
  }
}
