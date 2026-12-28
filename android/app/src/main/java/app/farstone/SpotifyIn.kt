package app.farstone

import android.annotation.SuppressLint
import android.content.Intent
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.addCallback

/** Spotify's own sign-in page, in a window of its own with no way into farstone's page. When Spotify sends the person back to farstone's
 *  address, the window closes and hands that address, with its one-time code, to the page (Tunes in 3zb-music.js). */
class SpotifyIn : ComponentActivity() {
    private lateinit var web: WebView
    private val back get() = intent.getStringExtra(BACK).orEmpty()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(s: Bundle?) {
        super.onCreate(s)
        val go = intent.getStringExtra(GO).orEmpty()
        if (!go.startsWith(AUTH) || !back.startsWith(Web.HOME.toString())) { finish(); return }
        web = WebView(this); setContentView(web)
        web.settings.apply { javaScriptEnabled = true; domStorageEnabled = true; allowFileAccess = false; allowContentAccess = false }
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean {
                if (done(r.url.toString())) return true
                return r.url.scheme != "https"
            }
            /* some redirects only show here */
            override fun onPageStarted(v: WebView, u: String, f: android.graphics.Bitmap?) { if (done(u)) v.stopLoading() }
        }
        onBackPressedDispatcher.addCallback(this) { if (web.canGoBack()) web.goBack() else { setResult(RESULT_CANCELED); finish() } }
        web.loadUrl(go)
    }
    private var over = false
    private fun done(u: String): Boolean { if (!u.startsWith(back)) return false; if (!over) { over = true; setResult(RESULT_OK, Intent().putExtra(BACK, u)); finish() }; return true }
    override fun onDestroy() { if (::web.isInitialized) web.destroy(); super.onDestroy() }

    companion object {
        const val GO = "go"; const val BACK = "back"
        const val AUTH = "https://accounts.spotify.com/authorize?"
    }
}
