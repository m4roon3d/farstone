package app.farstone

import android.annotation.SuppressLint
import android.app.Presentation
import android.content.Intent
import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.location.Location
import android.net.Uri
import android.os.BatteryManager
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.car.app.AppManager
import androidx.car.app.CarAppService
import androidx.car.app.CarContext
import androidx.car.app.CarToast
import androidx.car.app.Screen
import androidx.car.app.Session
import androidx.car.app.SurfaceCallback
import androidx.car.app.SurfaceContainer
import androidx.car.app.model.Action
import androidx.car.app.model.ActionStrip
import androidx.car.app.model.CarIcon
import androidx.car.app.model.DateTimeWithZone
import androidx.car.app.model.Distance
import androidx.car.app.model.ItemList
import androidx.car.app.model.Row
import androidx.car.app.model.Template
import androidx.car.app.navigation.NavigationManager
import androidx.car.app.navigation.NavigationManagerCallback
import androidx.car.app.navigation.model.Maneuver
import androidx.car.app.navigation.model.MessageInfo
import androidx.car.app.navigation.model.NavigationTemplate
import androidx.car.app.navigation.model.PlaceListNavigationTemplate
import androidx.car.app.navigation.model.RoutingInfo
import androidx.car.app.navigation.model.Step
import androidx.car.app.navigation.model.TravelEstimate
import androidx.car.app.validation.HostValidator
import androidx.core.graphics.drawable.IconCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import org.json.JSONArray
import org.json.JSONObject
import java.util.TimeZone
import kotlin.math.max
import kotlin.math.roundToInt

/** Android Auto. The car's own lists and turn card are drawn by the car from the templates here; the map is farstone's page again,
 *  running in a second web view on the car's screen (3za-auto.js). Drives started there run on the phone exactly like any other. */
class CarService : CarAppService() {
    /* only Android Auto and Android Automotive may connect, except in the test app */
    override fun createHostValidator(): HostValidator = if (BuildConfig.DEBUG) HostValidator.ALLOW_ALL_HOSTS_VALIDATOR else HostValidator.Builder(applicationContext).addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample).build()
    override fun onCreateSession(): Session = CarSession()
}

class CarSession : Session() {
    private val main = Handler(Looper.getMainLooper())
    private val app get() = carContext.applicationContext as Farstone
    private var map: CarMap? = null
    /** Whether the car has been told that a drive is on, which its turn card needs. */
    var going = false; private set
    /** Where to go, from the car's page: [k, name, sub, lat, lon]. null until it has loaded. */
    var places: List<Array<Any>>? = null; private set

    override fun onCreateScreen(i: Intent): Screen {
        val m = CarMap(carContext, app, this); map = m; carContext.getCarService(AppManager::class.java).setSurfaceCallback(m)
        carContext.getCarService(NavigationManager::class.java).setNavigationManagerCallback(object : NavigationManagerCallback { override fun onStopNavigation() { end() } })
        DriveService.heard = { main.post { changed() } }
        lifecycle.addObserver(object : DefaultLifecycleObserver { override fun onDestroy(o: LifecycleOwner) {
            DriveService.heard = null; if (going) runCatching { carContext.getCarService(NavigationManager::class.java).navigationEnded() }
            /* a drive started from the car ends with it; one started on the phone carries on there */
            if (Pages.carOwns) { app.drive.end(); DriveService.stop(carContext); Pages.carOwns = false }
            map?.close(); map = null } })
        geo(i)?.let { main.postDelayed({ go(it.first, it.second, "") }, 6000) }
        main.post { if (DriveService.on) changed() }
        return Where(carContext, this)
    }
    override fun onNewIntent(i: Intent) { geo(i)?.let { go(it.first, it.second, "") } }
    /** "Navigate to" from the car's assistant: geo:lat,lon. A place by name would need a search, which isn't here yet. */
    private fun geo(i: Intent): Pair<Double, Double>? { if (i.action != CarContext.ACTION_NAVIGATE) return null; val s = i.data?.schemeSpecificPart ?: return null; val m = Regex("^(-?\\d+(?:\\.\\d+)?),(-?\\d+(?:\\.\\d+)?)").find(s) ?: Regex("q=(-?\\d+(?:\\.\\d+)?),(-?\\d+(?:\\.\\d+)?)").find(s) ?: return null; val a = m.groupValues[1].toDouble(); val b = m.groupValues[2].toDouble(); return if (a == 0.0 && b == 0.0) null else a to b }

    fun take(json: String) = main.post { places = runCatching { val a = JSONArray(json); (0 until a.length()).map { val o = a.getJSONObject(it); arrayOf<Any>(o.optString("k"), o.optString("name"), o.optString("sub"), o.getDouble("lat"), o.getDouble("lon")) } }.getOrNull() ?: places; top()?.invalidate() }
    fun note(s: String) = main.post { CarToast.makeText(carContext, s, CarToast.LENGTH_LONG).show() }
    fun go(lat: Double, lon: Double, name: String) { map?.js("window.farstoneGo&&farstoneGo($lat,$lon,${JSONObject.quote(name)})"); if (top() !is Going) carContext.getCarService(androidx.car.app.ScreenManager::class.java).push(Going(carContext, this)) }
    fun end() { if (Pages.carOwns) map?.js("window.farstoneCarEnd&&farstoneCarEnd()") else if (MainActivity.now != null) MainActivity.now?.js("window.farstoneEnd&&farstoneEnd()") else { app.drive.end(); DriveService.stop(carContext) } }
    fun zoom(k: Double) = map?.js("window.farstoneZoom&&farstoneZoom($k)")
    fun centre() = map?.js("window.farstoneCentre&&farstoneCentre()")
    private fun top() = runCatching { carContext.getCarService(androidx.car.app.ScreenManager::class.java).top }.getOrNull()
    private fun started() { if (!going) { going = true; runCatching { carContext.getCarService(NavigationManager::class.java).navigationStarted() } } }
    /* the drive began, moved on or ended */
    private fun changed() {
        val sm = carContext.getCarService(androidx.car.app.ScreenManager::class.java)
        if (DriveService.on) { started(); if (sm.top !is Going) sm.push(Going(carContext, this)) else sm.top.invalidate() }
        else { if (going) { going = false; runCatching { carContext.getCarService(NavigationManager::class.java).navigationEnded() } }; if (sm.top is Going && sm.stackSize > 1) sm.pop() else sm.top.invalidate() }
    }
    fun icon(r: Int): CarIcon = CarIcon.Builder(IconCompat.createWithResource(carContext, r)).build()
    fun mapStrip(): ActionStrip = ActionStrip.Builder().addAction(Action.PAN)
        .addAction(Action.Builder().setIcon(icon(R.drawable.c_in)).setOnClickListener { zoom(2.0) }.build())
        .addAction(Action.Builder().setIcon(icon(R.drawable.c_out)).setOnClickListener { zoom(.5) }.build())
        .addAction(Action.Builder().setIcon(icon(R.drawable.c_me)).setOnClickListener { centre() }.build()).build()
}

/** Home, work, recent and starred places: one press starts the drive. */
class Where(c: CarContext, private val s: CarSession) : Screen(c) {
    @Suppress("DEPRECATION") override fun onGetTemplate(): Template {
        val b = PlaceListNavigationTemplate.Builder().setTitle("farstone").setHeaderAction(Action.APP_ICON); if (carContext.carAppApiLevel >= 4) b.setMapActionStrip(s.mapStrip()).setPanModeListener { }
        val L = s.places; if (L == null) return b.setLoading(true).build()
        val most = runCatching { carContext.getCarService(androidx.car.app.constraints.ConstraintManager::class.java).getContentLimit(androidx.car.app.constraints.ConstraintManager.CONTENT_LIMIT_TYPE_PLACE_LIST) }.getOrDefault(6)
        val l = ItemList.Builder(); if (L.isEmpty()) l.setNoItemsMessage("Save home, work or a place in farstone on your phone, and it shows here.")
        for (p in L.take(most)) { val k = p[0] as String; val r = Row.Builder().setTitle(p[1] as String).setImage(s.icon(when (k) { "home" -> R.drawable.s_home; "work" -> R.drawable.s_work; else -> R.drawable.s_last }))
            (p[2] as String).takeIf { it.isNotBlank() }?.let { r.addText(it) }; l.addItem(r.setOnClickListener { s.go(p[3] as Double, p[4] as Double, p[1] as String) }.build()) }
        return b.setItemList(l.build()).build()
    }
}

/** The drive: the next turn and the arrival time on the car's own card, the map behind it. */
class Going(c: CarContext, private val s: CarSession) : Screen(c) {
    override fun onGetTemplate(): Template {
        val n = DriveService.now?.takeIf { s.going }; val b = NavigationTemplate.Builder(); if (carContext.carAppApiLevel >= 2) b.setMapActionStrip(s.mapStrip()).setPanModeListener { }
        b.setActionStrip(ActionStrip.Builder().addAction(Action.Builder().setTitle(n?.end ?: "End").setOnClickListener { s.end() }.build()).build())
        when {
            n != null -> { b.setNavigationInfo(RoutingInfo.Builder().setCurrentStep(step(n), far(n.turnM)).build())
                b.setDestinationTravelEstimate(TravelEstimate.Builder(far(n.leftM), DateTimeWithZone.create(n.at, TimeZone.getDefault())).setRemainingTimeSeconds(max(0L, n.leftS.roundToInt().toLong())).build()) }
            DriveService.on -> b.setNavigationInfo(MessageInfo.Builder(DriveService.title.ifBlank { "farstone" }).setText(DriveService.text).build())
            else -> b.setNavigationInfo(MessageInfo.Builder("farstone").setText("Finding the way").build())
        }
        return b.build()
    }
    private fun far(m: Double): Distance = when { m >= 9950 -> Distance.create((m / 1000).roundToInt().toDouble(), Distance.UNIT_KILOMETERS); m >= 950 -> Distance.create((m / 100).roundToInt() / 10.0, Distance.UNIT_KILOMETERS_P1); m < 100 -> Distance.create(max(0, (m / 10).roundToInt() * 10).toDouble(), Distance.UNIT_METERS); m < 500 -> Distance.create(((m / 10).roundToInt() * 10).toDouble(), Distance.UNIT_METERS); else -> Distance.create(((m / 50).roundToInt() * 50).toDouble(), Distance.UNIT_METERS) }
    /* Valhalla's turn types as the car's; roundabouts go clockwise where traffic keeps left, as in India */
    private fun step(n: DriveService.Now): Step {
        val t = when (n.type) { 1, 2, 3 -> Maneuver.TYPE_DEPART; 4 -> Maneuver.TYPE_DESTINATION; 5 -> Maneuver.TYPE_DESTINATION_RIGHT; 6 -> Maneuver.TYPE_DESTINATION_LEFT; 7, 8, 17, 22, 29 -> Maneuver.TYPE_STRAIGHT
            9 -> Maneuver.TYPE_TURN_SLIGHT_RIGHT; 10 -> Maneuver.TYPE_TURN_NORMAL_RIGHT; 11 -> Maneuver.TYPE_TURN_SHARP_RIGHT; 12 -> Maneuver.TYPE_U_TURN_RIGHT; 13 -> Maneuver.TYPE_U_TURN_LEFT
            14 -> Maneuver.TYPE_TURN_SHARP_LEFT; 15 -> Maneuver.TYPE_TURN_NORMAL_LEFT; 16 -> Maneuver.TYPE_TURN_SLIGHT_LEFT; 18 -> Maneuver.TYPE_ON_RAMP_NORMAL_RIGHT; 19 -> Maneuver.TYPE_ON_RAMP_NORMAL_LEFT
            20 -> Maneuver.TYPE_OFF_RAMP_NORMAL_RIGHT; 21 -> Maneuver.TYPE_OFF_RAMP_NORMAL_LEFT; 23 -> Maneuver.TYPE_KEEP_RIGHT; 24 -> Maneuver.TYPE_KEEP_LEFT; 25 -> Maneuver.TYPE_MERGE_SIDE_UNSPECIFIED; 37 -> Maneuver.TYPE_MERGE_RIGHT; 38 -> Maneuver.TYPE_MERGE_LEFT
            26, 27 -> if (n.exit > 0) Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CW else Maneuver.TYPE_ROUNDABOUT_ENTER_CW; 28 -> Maneuver.TYPE_FERRY_BOAT; else -> Maneuver.TYPE_UNKNOWN }
        val m = Maneuver.Builder(t).setIcon(CarIcon.Builder(IconCompat.createWithBitmap(Arrow.bare(n.arrow))).build()); if (t == Maneuver.TYPE_ROUNDABOUT_ENTER_AND_EXIT_CW) m.setRoundaboutExitNumber(n.exit)
        return Step.Builder(n.cue.ifBlank { " " }).setManeuver(m.build()).build()
    }
}

/** The car's screen: a display of its own, with farstone's page on it. Moving and zooming with the car's controls goes to the page. */
class CarMap(private val cc: CarContext, private val app: Farstone, private val s: CarSession) : SurfaceCallback {
    private val main = Handler(Looper.getMainLooper())
    private var vd: VirtualDisplay? = null; private var shown: Presentation? = null; private var web: WebView? = null; private var dens = 1f; private var ready = false

    override fun onSurfaceAvailable(c: SurfaceContainer) { main.post { val f = c.surface ?: return@post; dens = c.dpi / 160f
        vd?.let { it.resize(c.width, c.height, c.dpi); it.surface = f; return@post }
        val d = cc.getSystemService(DisplayManager::class.java).createVirtualDisplay("farstone car", c.width, c.height, c.dpi, f, DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY); vd = d
        val p = Presentation(cc, d.display); val w = page(p.context); web = w; p.setContentView(w); runCatching { p.show() }; shown = p } }
    override fun onSurfaceDestroyed(c: SurfaceContainer) { main.post { vd?.surface = null } }
    override fun onVisibleAreaChanged(r: Rect) { val w = vd?.display?.let { val m = android.util.DisplayMetrics(); @Suppress("DEPRECATION") it.getRealMetrics(m); m } ?: return
        js("window.farstoneArea&&farstoneArea(${r.left / dens},${r.top / dens},${(w.widthPixels - r.right) / dens},${(w.heightPixels - r.bottom) / dens})") }
    override fun onScroll(x: Float, y: Float) = js("window.farstonePan&&farstonePan(${x / dens},${y / dens})")
    override fun onScale(x: Float, y: Float, k: Float) = js("window.farstoneZoom&&farstoneZoom($k${if (x < 0 || y < 0) "" else ",${x / dens},${y / dens}"})")

    fun js(s: String) { main.post { web?.evaluateJavascript(s, null) } }
    fun close() { main.post { Pages.car = null; app.places.also = null; if (MainActivity.now == null && !DriveService.on) app.places.stop(); runCatching { shown?.dismiss() }; web?.destroy(); web = null; vd?.release(); vd = null } }

    @SuppressLint("SetJavaScriptEnabled")
    private fun page(c: android.content.Context): WebView {
        val w = WebView(c); val files = Web(cc) { app.packs }
        w.settings.apply { javaScriptEnabled = true; domStorageEnabled = true; mediaPlaybackRequiresUserGesture = false; allowFileAccess = false; allowContentAccess = false; setSupportZoom(false); textZoom = 100; userAgentString = "$userAgentString farstone/${BuildConfig.VERSION_NAME} car" }
        w.setBackgroundColor(0xFF1D1B6E.toInt()); w.addJavascriptInterface(Bridge(), "FS")
        w.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest) = files.answer(r)
            // nothing but farstone opens here, and nothing opens outside the car
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = !(r.url.host == Web.HOME.host && r.url.path.orEmpty().startsWith("/farstone"))
            override fun onPageFinished(v: WebView, u: String) { if (ready) return; ready = true; main.postDelayed({ if (!Pages.carOwns) Pages.mirror(app.drive.track()) }, 3000) }
        }
        Pages.car = ::js
        app.places.also = { l -> if (MainActivity.now == null) app.drive.fix(l); js("window.farstonePlace&&farstonePlace(${l.latitude},${l.longitude},${if (l.hasAccuracy()) l.accuracy else 30f},${if (l.hasSpeed()) l.speed.toString() else "null"},${if (l.hasBearing() && l.speed > .6f) l.bearing.toString() else "null"})") }
        w.loadUrl(Web.HOME.toString()); return w
    }
    private fun reply(id: Int, s: String?) = js("farstoneReply($id,${if (s == null) "null" else JSONObject.quote(s)})")

    /** What the car's page may ask of the phone: the drive and the map. Anything on the phone's own screen stays with the phone's page. */
    @Suppress("unused") inner class Bridge {
        @JavascriptInterface fun car() = true
        @JavascriptInterface fun places(json: String) = s.take(json)
        @JavascriptInterface fun note(t: String) = s.note(t)
        @JavascriptInterface fun edges() = "0,0"
        @JavascriptInterface fun sky() = app.places.heard().toString()
        @JavascriptInterface fun power(): String { val p = cc.getSystemService(PowerManager::class.java); val b = cc.getSystemService(BatteryManager::class.java); return JSONObject().put("free", p.isIgnoringBatteryOptimizations(cc.packageName)).put("low", !b.isCharging && p.isPowerSaveMode).put("gps", true).toString() }
        @JavascriptInterface fun unleash() {}
        @JavascriptInterface fun hears() = false
        @JavascriptInterface fun hear(id: Int, lang: String, ask: String) = reply(id, null)
        @JavascriptInterface fun shortcuts(list: String) {}
        @JavascriptInterface fun updateState() = app.updater.state()
        @JavascriptInterface fun update(url: String, sha: String) {}
        @JavascriptInterface fun version() = BuildConfig.VERSION_NAME
        @JavascriptInterface fun locate(on: Boolean) { if (on) main.post { app.places.start() } }
        @JavascriptInterface fun feels() = app.feel.has
        @JavascriptInterface fun feel(on: Boolean) { app.feel.want = on; if (!on) app.feel.stop() else if (DriveService.on) app.feel.start() }
        @JavascriptInterface fun placeAllowed() = app.places.allowed()
        @JavascriptInterface fun say(t: String, lang: String, turn: Boolean) = app.voice.say(t, lang, turn)
        @JavascriptInterface fun voiceList() = app.voice.list()
        @JavascriptInterface fun tune(json: String) = app.voice.tune(json)
        @JavascriptInterface fun voice(lang: String) = app.voice.has(lang)
        @JavascriptInterface fun hush() = app.voice.hush()
        @JavascriptInterface fun voices() {}
        @JavascriptInterface fun drive(t: String, st: String, end: String, turn: String, dist: String) { if (Pages.carOwns) main.post { DriveService.show(cc, t, st, end, turn, dist) } }
        @JavascriptInterface fun overLock(on: Boolean) {}
        /* the car's page takes over the drive; the phone's page lets its own go */
        @JavascriptInterface fun way(json: String) { if (!Pages.carOwns && DriveService.on) MainActivity.now?.js("window.farstoneEnd&&farstoneEnd()"); Pages.carOwns = true; app.drive.set(json) }
        @JavascriptInterface fun wayMore(id: Int, json: String) { if (Pages.carOwns) app.drive.more(id, json) }
        @JavascriptInterface fun wayWords(json: String) { if (Pages.carOwns) app.drive.words(json) }
        @JavascriptInterface fun lastSaid() = app.voice.last
        @JavascriptInterface fun light() {}
        @JavascriptInterface fun locked() = false
        @JavascriptInterface fun unlock() {}
        @JavascriptInterface fun appSettings() {}
        @JavascriptInterface fun driveEnd() = main.post { if (Pages.carOwns) { app.drive.end(); DriveService.stop(cc); Pages.carOwns = false } }
        @JavascriptInterface fun mayNotify() {}
        @JavascriptInterface fun awake(on: Boolean) {}
        @JavascriptInterface fun bars(dark: Boolean) {}
        @JavascriptInterface fun share(title: String, url: String) {}
        @JavascriptInterface fun copy(t: String) {}
        @JavascriptInterface fun buzz(ms: Int) {}
        @JavascriptInterface fun remind(title: String, from: Double, to: Double, note: String) = false
        @JavascriptInterface fun watch(on: Boolean) { DriveService.watch = on }
        /* music on a drive the car started: the car shows the music app's own card, so only the start and the end are here */
        @JavascriptInterface fun tunes(json: String) = app.tunes.set(json)
        @JavascriptInterface fun tuneAllowed() = app.tunes.allowed()
        @JavascriptInterface fun tuneGo(pkg: String, q: String) = app.tunes.go(pkg, q, null)
        @JavascriptInterface fun tuneWake(pkg: String) = app.tunes.wake(pkg)
        @JavascriptInterface fun tuneEnd(arrived: Boolean) = app.tunes.end(arrived)
        @JavascriptInterface fun packs() = app.packs.glance()
        @JavascriptInterface fun packGet(info: String, wifi: Boolean) = false
        @JavascriptInterface fun packStop(id: String) {}
        @JavascriptInterface fun packDrop(id: String) {}
        @JavascriptInterface fun packList(id: Int) = Farstone.work.execute { reply(id, runCatching { String(Web.get(Packs.FROM + "packs.json", 12000)) }.getOrNull()) }
        @JavascriptInterface fun route(id: Int, path: String, body: String) = Farstone.roads.execute { reply(id, runCatching { Router.ask(app.packs, path, body) }.getOrNull()) }
    }
}
