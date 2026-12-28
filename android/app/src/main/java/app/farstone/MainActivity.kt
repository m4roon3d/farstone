package app.farstone

import android.Manifest
import android.annotation.SuppressLint
import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.location.Location
import android.net.Uri
import android.os.Build
import android.os.BatteryManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.VibrationEffect
import android.os.Vibrator
import android.provider.CalendarContract
import android.provider.Settings
import android.speech.RecognizerIntent
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    private val app get() = application as Farstone
    private var files: ValueCallback<Array<Uri>>? = null
    private var wants = false; private var loaded = false; private var insets = ""; @Volatile private var edges = "0,0"

    private val askPlace = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { if (!app.places.start()) js("farstoneNoPlace()") }
    private val askNote = registerForActivityResult(ActivityResultContracts.RequestPermission()) { }
    private val pick = registerForActivityResult(ActivityResultContracts.GetMultipleContents()) { files?.onReceiveValue(it.toTypedArray()); files = null }

    /* the phone's own speech prompt does the listening, so farstone never needs the microphone itself */
    private var talking = 0
    private val talk = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> val l = r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS); js("farstoneReply($talking,${if (l.isNullOrEmpty()) "null" else JSONObject.quote(JSONArray(l).toString())})") }
    private fun speech(lang: String, ask: String) = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang).putExtra(RecognizerIntent.EXTRA_PROMPT, ask).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
    /* Spotify's sign-in, in its own window (SpotifyIn.kt) */
    private var spotting = 0
    private val spotify = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r -> val u = r.data?.getStringExtra(SpotifyIn.BACK); js("farstoneReply($spotting,${if (u == null) "null" else JSONObject.quote(JSONObject.quote(u))})") }
    /** This screen, while it is in front: only then may music start by opening its app. */
    private val front get() = if (lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) this else null
    private var update: Pair<String, String>? = null
    private val mayInstall = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { val u = update; update = null; if (u != null && packageManager.canRequestPackageInstalls()) app.updater.start(u.first, u.second) else app.updater.step = "allow" }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(s: Bundle?) {
        super.onCreate(s); enableEdgeToEdge(); now = this
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        val box = FrameLayout(this); web = WebView(this); box.addView(web, ViewGroup.LayoutParams(-1, -1)); setContentView(box)
        ViewCompat.setOnApplyWindowInsetsListener(box) { v, i -> val b = i.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()); val k = i.getInsets(WindowInsetsCompat.Type.ime()).bottom; v.setPadding(b.left, 0, b.right, k); val d = resources.displayMetrics.density
            insets = "document.documentElement&&(document.documentElement.style.setProperty('--sat','${b.top / d}px'),document.documentElement.style.setProperty('--sab','${if (k > 0) 0f else b.bottom / d}px'))"; edges = "${b.top / d},${b.bottom / d}"; js(insets); WindowInsetsCompat.CONSUMED }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        web.settings.apply { javaScriptEnabled = true; domStorageEnabled = true; mediaPlaybackRequiresUserGesture = false; allowFileAccess = false; allowContentAccess = false; setSupportZoom(false); textZoom = 100; userAgentString = "$userAgentString farstone/${BuildConfig.VERSION_NAME}" }
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false); web.overScrollMode = WebView.OVER_SCROLL_NEVER; web.setBackgroundColor(getColor(R.color.start))
        web.addJavascriptInterface(Bridge(), "FS")
        val files0 = Web(this) { app.packs }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest) = files0.answer(r)
            // only farstone itself opens in here, so nothing else can reach the bridge
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest): Boolean { if (r.url.host == Web.HOME.host && r.url.path.orEmpty().startsWith("/farstone")) return false; out(r.url); return true }
            override fun onPageFinished(v: WebView, u: String) { loaded = true; js(insets) }
            override fun onRenderProcessGone(v: WebView, d: RenderProcessGoneDetail): Boolean { DriveService.stop(this@MainActivity); recreate(); return true }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(v: WebView, cb: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean { files?.onReceiveValue(null); files = cb; return runCatching { pick.launch("image/*") }.isSuccess }
        }
        app.places.hear = ::place
        onBackPressedDispatcher.addCallback(this) { if (locked) return@addCallback; if (web.canGoBack()) web.goBack() else moveTaskToBack(true) }
        web.loadUrl(Web.HOME.toString() + part(intent)); web.requestFocus()
    }
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); val p = part(i); if (p.isNotEmpty()) web.loadUrl(Web.HOME.toString() + p) }
    /** What a link or another app asked for, as the part after the #. */
    private fun part(i: Intent?): String {
        val u = i?.data ?: return ""
        if (u.scheme == "https") return u.fragment?.let { "#$it" } ?: ""
        val s = Uri.decode(u.schemeSpecificPart); val at = s.substringBefore('?'); val q = s.substringAfter("q=", "").substringBefore('&').replace('+', ' ')
        val m = Regex("^(-?\\d+(?:\\.\\d+)?),(-?\\d+(?:\\.\\d+)?)(?:\\((.*)\\))?$").find(q.trim()) ?: if (q.isBlank()) Regex("^(-?\\d+(?:\\.\\d+)?),(-?\\d+(?:\\.\\d+)?)").find(at) else null
        return if (m != null) "#p=${m.groupValues[1]},${m.groupValues[2]},${Uri.encode(m.groupValues.getOrNull(3).orEmpty())}" else if (q.isNotBlank()) "#q=${Uri.encode(q)}" else ""
    }
    private fun out(u: Uri) { runCatching { startActivity(Intent(Intent.ACTION_VIEW, u)) } }
    fun js(s: String) { if (s.isEmpty() || !::web.isInitialized) return; runOnUiThread { if (!isDestroyed) web.evaluateJavascript(s, null) } }
    private fun place(l: Location) { app.drive.fix(l); if (locked) guard(); tell(l) }
    private fun tell(l: Location) = js((if (DriveService.on) app.feel.take()?.let { "window.farstoneBump&&farstoneBump($it);" } else null).orEmpty() + "window.farstonePlace&&farstonePlace(${l.latitude},${l.longitude},${if (l.hasAccuracy()) l.accuracy else 30f},${if (l.hasSpeed()) l.speed.toString() else "null"},${if (l.hasBearing() && l.speed > .6f) l.bearing.toString() else "null"})")

    /* with the app out of sight and no drive on, the page stops completely. It gets a few seconds first, to finish what it was saving */
    private val main = Handler(Looper.getMainLooper()); private var resting = false
    private val rest = Runnable { if (!DriveService.on && !resting) { resting = true; web.onPause(); web.pauseTimers() } }
    private fun wake() { main.removeCallbacks(rest); if (resting) { resting = false; web.resumeTimers(); web.onResume() } }
    /* on a drive the map may show over the lock screen. The page then hides everything but the drive, and ordinary screen timeout applies again */
    private var over = true; private var stay = false; private var locked = false; private var tied = false
    private val unlocked = object : BroadcastReceiver() { override fun onReceive(c: Context, i: Intent) = guard() }
    private fun guard() { val k = getSystemService(KeyguardManager::class.java).isKeyguardLocked; if (k != locked) { locked = k; js("window.farstoneLocked&&farstoneLocked($k)") }; hold() }
    private fun hold() { if (stay && !locked) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    private var up = false
    private fun above(on: Boolean) { if (on == up) return; up = on; if (Build.VERSION.SDK_INT >= 27) setShowWhenLocked(on) else @Suppress("DEPRECATION") if (on) window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED) else window.clearFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED) }
    override fun onWindowFocusChanged(on: Boolean) { super.onWindowFocusChanged(on); guard() }
    override fun onResume() { super.onResume(); guard(); if (!tied) { tied = true; ContextCompat.registerReceiver(this, unlocked, IntentFilter(Intent.ACTION_USER_PRESENT), ContextCompat.RECEIVER_NOT_EXPORTED) } }
    override fun onStart() { super.onStart(); wake(); app.places.hear = ::place; if (wants) app.places.start() }
    override fun onStop() { super.onStop(); if (!DriveService.on && Pages.car == null) app.places.stop(); main.postDelayed(rest, 10_000) }
    override fun onDestroy() { super.onDestroy(); if (tied) { tied = false; unregisterReceiver(unlocked) }; wake(); if (now === this) { now = null; app.places.hear = null; if (Pages.car == null) app.places.stop(); if (!Pages.carOwns) { app.drive.end(); DriveService.stop(this); app.voice.hush() } }; web.destroy() }

    /** Battery saver is on, or a fifth or less is left and it isn't charging. */
    private fun low(p: PowerManager): Boolean { val b = getSystemService(BatteryManager::class.java); return !b.isCharging && (p.isPowerSaveMode || b.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) in 1..20) }

    /** What the page can ask the phone to do. Calls arrive on a background thread. */
    inner class Bridge {
        @JavascriptInterface fun edges() = edges
        @JavascriptInterface fun sky() = app.places.heard().toString()
        /** free: may run without battery limits. gps: false when battery saver cuts GPS with the screen off. */
        @JavascriptInterface fun power(): String { val p = getSystemService(PowerManager::class.java); return JSONObject().put("free", p.isIgnoringBatteryOptimizations(packageName)).put("low", low(p)).put("gps", !(p.isPowerSaveMode && Build.VERSION.SDK_INT >= 28 && p.locationPowerSaveMode in setOf(PowerManager.LOCATION_MODE_GPS_DISABLED_WHEN_SCREEN_OFF, PowerManager.LOCATION_MODE_ALL_DISABLED_WHEN_SCREEN_OFF, PowerManager.LOCATION_MODE_THROTTLE_REQUESTS_WHEN_SCREEN_OFF))).toString() }
        @SuppressLint("BatteryLife") @JavascriptInterface fun unleash() = runOnUiThread { runCatching { startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName"))) } }
        @JavascriptInterface fun hears() = speech("en-IN", "").resolveActivity(packageManager) != null
        @JavascriptInterface fun hear(id: Int, lang: String, ask: String) = runOnUiThread { talking = id; if (runCatching { talk.launch(speech(lang, ask)) }.isFailure) reply(id, null) }
        /** [[key, label], …]: what a long press on the app's icon offers. */
        @JavascriptInterface fun shortcuts(list: String) { runCatching { val a = JSONArray(list); val m = getSystemService(ShortcutManager::class.java); val icon = mapOf("mic" to R.drawable.s_mic, "home" to R.drawable.s_home, "work" to R.drawable.s_work, "last" to R.drawable.s_last)
            m.dynamicShortcuts = (0 until minOf(a.length(), m.maxShortcutCountPerActivity)).map { i -> val k = a.getJSONArray(i).getString(0); val t = a.getJSONArray(i).getString(1).ifBlank { "farstone" }
                ShortcutInfo.Builder(this@MainActivity, k).setShortLabel(t.take(25)).setLongLabel(t.take(60)).setRank(i).setIcon(Icon.createWithResource(this@MainActivity, icon[k] ?: R.drawable.s_last)).setIntent(Intent(Intent.ACTION_VIEW, Uri.parse("${Web.HOME}#g=$k"), this@MainActivity, MainActivity::class.java)).build() } }.onFailure { android.util.Log.w("farstone", "shortcuts", it) } }
        @JavascriptInterface fun updateState() = app.updater.state()
        @JavascriptInterface fun update(url: String, sha: String) = runOnUiThread { if (packageManager.canRequestPackageInstalls()) app.updater.start(url, sha) else { update = url to sha; if (runCatching { mayInstall.launch(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName"))) }.isFailure) app.updater.step = "allow" } }
        @JavascriptInterface fun version() = BuildConfig.VERSION_NAME
        @JavascriptInterface fun locate(on: Boolean) = runOnUiThread { wants = on; if (!on) { if (!DriveService.on && Pages.car == null) app.places.stop() } else if (!app.places.start()) askPlace.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) }
        @JavascriptInterface fun feels() = app.feel.has
        /** Whether to feel the road during a drive. It stops with the drive either way. */
        @JavascriptInterface fun feel(on: Boolean) { app.feel.want = on; if (!on) app.feel.stop() else if (DriveService.on) app.feel.start() }
        @JavascriptInterface fun placeAllowed() = app.places.allowed()
        @JavascriptInterface fun say(t: String, lang: String, turn: Boolean) = app.voice.say(t, lang, turn)
        @JavascriptInterface fun voiceList() = app.voice.list()
        @JavascriptInterface fun tune(json: String) = app.voice.tune(json)
        @JavascriptInterface fun voice(lang: String) = app.voice.has(lang)
        @JavascriptInterface fun hush() = app.voice.hush()
        @JavascriptInterface fun voices() = runOnUiThread { runCatching { startActivity(Intent("com.android.settings.TTS_SETTINGS")) } }
        @JavascriptInterface fun drive(t: String, s: String, end: String, turn: String, dist: String) = runOnUiThread { DriveService.show(this@MainActivity, t, s, end, turn, dist); above(over) }
        /** Whether a drive's map may show over the lock screen. */
        @JavascriptInterface fun overLock(on: Boolean) = runOnUiThread { over = on; if (DriveService.on) above(on) }
        /** Hands a route to the phone's own follower; see Drive.kt. */
        @JavascriptInterface fun way(json: String) { runOnUiThread { above(over) }; if (Pages.carOwns) Pages.car?.invoke("window.farstoneCarEnd&&farstoneCarEnd()"); Pages.carOwns = false; app.drive.set(json) }
        @JavascriptInterface fun wayMore(id: Int, json: String) = app.drive.more(id, json)
        @JavascriptInterface fun wayWords(json: String) = app.drive.words(json)
        @JavascriptInterface fun lastSaid() = app.voice.last
        @JavascriptInterface fun light() = runOnUiThread { DriveService.light(this@MainActivity) }
        @JavascriptInterface fun locked() = locked
        /** Asks for the PIN or fingerprint, with the drive still running behind it. */
        @JavascriptInterface fun unlock() = runOnUiThread { getSystemService(KeyguardManager::class.java).requestDismissKeyguard(this@MainActivity, object : KeyguardManager.KeyguardDismissCallback() { override fun onDismissSucceeded() = guard() }) }
        @JavascriptInterface fun appSettings() = runOnUiThread { runCatching { startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) } }
        @JavascriptInterface fun driveEnd() = runOnUiThread { if (Pages.carOwns) return@runOnUiThread; app.drive.end(); DriveService.stop(this@MainActivity); above(false); if (!lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) { app.places.stop(); main.removeCallbacks(rest); main.postDelayed(rest, 10_000) } }
        @JavascriptInterface fun mayNotify() = runOnUiThread { if (Build.VERSION.SDK_INT >= 33) askNote.launch(Manifest.permission.POST_NOTIFICATIONS) }
        @JavascriptInterface fun awake(on: Boolean) = runOnUiThread { stay = on; hold(); /* a drive doesn't need a 120 Hz screen */ window.attributes = window.attributes.apply { preferredRefreshRate = if (on) 60f else 0f } }
        @JavascriptInterface fun bars(dark: Boolean) = runOnUiThread { WindowCompat.getInsetsController(window, web).apply { isAppearanceLightStatusBars = !dark; isAppearanceLightNavigationBars = !dark } }
        @JavascriptInterface fun share(title: String, url: String) = runOnUiThread { runCatching { startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_SUBJECT, title).putExtra(Intent.EXTRA_TEXT, url), title)) } }
        @JavascriptInterface fun copy(t: String) = runOnUiThread { getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("farstone", t)) }
        @JavascriptInterface fun buzz(ms: Int) { getSystemService(Vibrator::class.java)?.vibrate(VibrationEffect.createOneShot(ms.coerceIn(1, 80).toLong(), VibrationEffect.DEFAULT_AMPLITUDE)) }
        @JavascriptInterface fun remind(title: String, from: Double, to: Double, note: String): Boolean = runCatching { startActivity(Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI).putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, from.toLong()).putExtra(CalendarContract.EXTRA_EVENT_END_TIME, to.toLong()).putExtra(CalendarContract.Events.TITLE, title).putExtra(CalendarContract.Events.DESCRIPTION, note)) }.isSuccess
        @JavascriptInterface fun packs() = app.packs.glance()
        @JavascriptInterface fun packGet(info: String, wifi: Boolean) = runCatching { app.packs.start(JSONObject(info), wifi) }.isSuccess
        @JavascriptInterface fun packStop(id: String) = app.packs.cancel(id)
        @JavascriptInterface fun packDrop(id: String) = Farstone.roads.execute { app.packs.delete(id) }
        @JavascriptInterface fun packList(id: Int) = Farstone.work.execute { reply(id, runCatching { String(Web.get(Packs.FROM + "packs.json", 12000)) }.getOrNull()) }
        @JavascriptInterface fun route(id: Int, path: String, body: String) = Farstone.roads.execute { reply(id, runCatching { Router.ask(app.packs, path, body) }.getOrNull()) }
        @JavascriptInterface fun watch(on: Boolean) { DriveService.watch = on }
        /* music on drives; see Tunes.kt */
        @JavascriptInterface fun tunes(json: String) = app.tunes.set(json)
        @JavascriptInterface fun tuneAllowed() = app.tunes.allowed()
        @JavascriptInterface fun tuneAllow() = runOnUiThread { app.tunes.ask(this@MainActivity) }
        @JavascriptInterface fun tuneApps() = app.tunes.apps()
        @JavascriptInterface fun tuneWatch(on: Boolean) = app.tunes.watch(on)
        @JavascriptInterface fun tuneNow() = app.tunes.now()
        @JavascriptInterface fun tunePress(k: String) = app.tunes.press(k)
        @JavascriptInterface fun tuneGo(pkg: String, q: String) = app.tunes.go(pkg, q, front)
        @JavascriptInterface fun tuneWake(pkg: String) = app.tunes.wake(pkg)
        @JavascriptInterface fun tuneOpen(uri: String) = app.tunes.open(uri, front)
        @JavascriptInterface fun tuneEnd(arrived: Boolean) = app.tunes.end(arrived)
        @JavascriptInterface fun spotifyIn(id: Int, go: String, back: String) = runOnUiThread { spotting = id; if (runCatching { spotify.launch(Intent(this@MainActivity, SpotifyIn::class.java).putExtra(SpotifyIn.GO, go).putExtra(SpotifyIn.BACK, back)) }.isFailure) reply(id, null) }
        /** Opens a ride app with the drop filled in: "geo" when it took the place itself, "copied" when it only opened and the drop is on the clipboard, "store" when it isn't installed. */
        @JavascriptInterface fun ride(pkg: String, lat: Double, lon: Double, name: String): String {
            if (pkg !in setOf("in.juspay.nammayatri", "com.rapido.passenger")) return ""
            val geo = Intent(Intent.ACTION_VIEW, Uri.parse("geo:$lat,$lon?q=$lat,$lon(${Uri.encode(name)})")).setPackage(pkg)
            if (geo.resolveActivity(packageManager) != null) { runOnUiThread { runCatching { startActivity(geo) } }; return "geo" }
            val open = packageManager.getLaunchIntentForPackage(pkg)
            if (open != null) { runOnUiThread { getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("farstone", name.ifBlank { "$lat, $lon" })); runCatching { startActivity(open) } }; return "copied" }
            runOnUiThread { if (runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$pkg"))) }.isFailure) out(Uri.parse("https://play.google.com/store/apps/details?id=$pkg")) }; return "store"
        }
        private fun reply(id: Int, s: String?) = js("farstoneReply($id,${if (s == null) "null" else JSONObject.quote(s)})")
    }
    companion object { @Volatile var now: MainActivity? = null }
}
