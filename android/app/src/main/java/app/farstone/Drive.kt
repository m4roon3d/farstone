package app.farstone

import android.location.Location
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.text.format.DateFormat
import org.json.JSONArray
import org.json.JSONObject
import java.net.URLEncoder
import java.util.Date
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

/** Follows a drive by itself: the turn card, the spoken turns and a new way after a missed turn. The page draws the map and adds traffic,
 *  but nothing here waits for it, because phones slow a page down once the screen is off. All of it runs on the main thread. */
class Drive(private val app: Farstone) {
    private class Way(val t: Track, val ends: DoubleArray, val json: JSONObject?)
    private val main = Handler(Looper.getMainLooper())
    private var way: Way? = null; private var id = 0; private var own = 0
    private var body = JSONObject(); private var stops = JSONArray(); private var w = HashMap<String, String>()
    private var last: Location? = null; private var lost = false; private var back = 0; private var asked = 0; private var waiting = false; private var again = 0L
    private var early: Way? = null; private var earlyAt = 0L; private var spare: Way? = null
    private var card = ""; private var cardAt = 0L; private var lit = -1; private var buzz = -1
    val on get() = way != null
    /** The route being followed, for the car's screen. */
    fun track(): Track? = way?.t

    /* ----- from the page ----- */
    /** A route the page chose, as { id, c: [lon, lat, …], man: [[metres, type, exit, road, stop, seconds]], stops, body, w, fresh, walk }. */
    fun set(s: String) = main.post { runCatching {
        val j = JSONObject(s); val c = j.getJSONArray("c"); val m = j.getJSONArray("man"); val n = m.length(); fun r(i: Int) = m.getJSONArray(i)
        val t = Track(DoubleArray(c.length() / 2) { c.getDouble(it * 2) }, DoubleArray(c.length() / 2) { c.getDouble(it * 2 + 1) }, DoubleArray(n) { r(it).getDouble(0) }, DoubleArray(n) { r(it).getDouble(5) }, IntArray(n) { r(it).getInt(1) }, IntArray(n) { r(it).optInt(2) }, Array(n) { r(it).optString(3) }, BooleanArray(n) { r(it).optInt(4) == 1 })
        body = j.getJSONObject("body"); stops = j.getJSONArray("stops"); words(j.getJSONObject("w")); t.walk = j.optBoolean("walk")
        val e = DoubleArray(stops.length()) { stops.getJSONObject(it).getDouble("d") }; id = j.getInt("id"); take(Way(t, e, null), if (j.optBoolean("fresh")) 1 else 0, false)
    }.onFailure { android.util.Log.w("farstone", "route", it) } }
    private fun words(j: JSONObject) { val h = HashMap<String, String>(); for (k in j.keys()) h[k] = j.getString(k); w = h }
    fun words(s: String) { main.post { runCatching { words(JSONObject(s)) } } }
    /** Better times for the route in use, and flyovers to name with a turn: { t: [seconds], fly: { turn: words } }. */
    fun more(n: Int, s: String) { main.post { val t = way?.t ?: return@post; if (n != id) return@post; runCatching { val j = JSONObject(s); j.optJSONArray("t")?.let { a -> if (a.length() == t.mt.size) t.mt = DoubleArray(a.length()) { a.getDouble(it) } }; j.optJSONObject("fly")?.let { f -> t.fly.fill(null); for (k in f.keys()) if (k.toInt() in t.fly.indices) t.fly[k.toInt()] = f.getString(k) } } } }
    fun end() { main.post { app.tunes.near(false); way = null; lost = false; waiting = false; early = null; spare = null; asked++; card = ""; buzz = -1; DriveService.now = null; Pages.mirror(null) } }

    /* ----- each position ----- */
    fun fix(l: Location) {
        last = l; val y = way ?: return; val t = y.t; val v = if (l.hasSpeed()) l.speed.toDouble() else 0.0; val h = if (l.hasBearing() && l.speed > .6f) l.bearing.toDouble() else Double.NaN
        val e = t.fix(l.longitude, l.latitude, if (l.hasAccuracy()) l.accuracy.toDouble() else 30.0, v, h, SystemClock.elapsedRealtime())
        if (lost) { // someone who turns round and comes back needs no new way
            if (e == Track.FINE && t.score == 0.0 && t.lastOff < 14) { if (++back >= 3) { lost = false; asked++; waiting = false; page("farstoneFound()") } } else back = 0
            if (lost && !waiting && SystemClock.elapsedRealtime() > again) ask(l); if (lost) return }
        else when (e) {
            Track.MAYBE -> if (!waiting) ask(l)
            Track.SPARE -> { val s = spare; if (s != null) return take(s, 1, true) }
            Track.LEFT -> { lost = true; log("left"); back = 0; page("farstoneLost()"); val r = early; if (r != null && SystemClock.elapsedRealtime() - earlyAt < 12_000 && fits(r, l)) return take(r, 1, true); if (!waiting) { again = 0; ask(l) } else rescue(asked); return }
            Track.DOUBT -> beside(l)
        }
        t.call(w, v)?.let(::say)
        app.tunes.near(!t.walk && t.len - t.d < NEAR)
        val i = t.next(t.k); if (i >= 0) { val to = t.md[i] - t.d; if (w["lit"] == "1" && lit != i && to < t.lead(v) * 1.25) { lit = i; DriveService.light(app) }; if (DriveService.watch && buzz != i && to < t.lead(v) * 1.25) { buzz = i; DriveService.nudge(app) }; if (t.spareFor != i && t.type[i] in setOf(9, 10, 11, 14, 15, 16, 20, 21) && to > 40 && to < max(300.0, v * 25)) ready(y, i) }
        show()
    }
    private fun log(s: String) = android.util.Log.i("farstone-drive", s)
    /** Metres before the end where music may get quieter (Tunes.kt). */
    private val NEAR = 350.0
    private fun say(t: String) { log("said $t"); app.voice.say(t, lang(), true) }
    private fun lang() = w["lang"] ?: "en"
    private fun page(s: String) { Pages.drive("window.${s.substringBefore('(')}&&$s") }

    /* ----- the turn card ----- */
    private fun far(x: Double) = if (x >= 950) (if (x < 9950) String.format(java.util.Locale.US, "%.1f", x / 1000) else (x / 1000).roundToInt().toString()) + " " + (w["kmS"] ?: "km") else (if (x < 100) max(0, (x / 10).roundToInt() * 10) else if (x < 500) (x / 10).roundToInt() * 10 else (x / 50).roundToInt() * 50).toString() + " " + (w["mS"] ?: "m")
    private fun show() {
        val t = way?.t ?: return; val now = SystemClock.elapsedRealtime(); val m = min(t.k, t.type.size - 1); val at = far(max(0.0, t.md[m] - t.d)); val left = t.left(); val mins = max(1, (left / 60).roundToInt())
        val name = if (t.type[m] in 4..6 && !t.stop[m]) w["dest"].orEmpty() else t.words(w, m, true); val s = "${if (mins >= 60) "${mins / 60} ${w["h"] ?: "h"} ${mins % 60} " else "$mins "}${w["min"] ?: "min"}, ${far(max(0.0, t.len - t.d))}, ${DateFormat.getTimeFormat(app).format(Date(System.currentTimeMillis() + (left * 1000).toLong()))}"
        val a = when (t.type[m]) { in 4..6 -> "end"; 26, 27 -> "r" + (if (t.exit[m] > 0) t.exit[m] else ""); 9, 18, 20 -> "45"; 10 -> "90"; 11 -> "135"; 12 -> "180"; 13 -> "-180"; 14 -> "-135"; 15 -> "-90"; 16, 19, 21 -> "-45"; 23 -> "30"; 24 -> "-30"; else -> "0" }
        DriveService.now = DriveService.Now(name, max(0.0, t.md[m] - t.d), t.type[m], t.exit[m], a, max(0.0, t.len - t.d), left, System.currentTimeMillis() + (left * 1000).toLong(), w["end"] ?: "End")
        val k = "$at$name$s"; if (k == card || now - cardAt < 900 && DriveService.on) return; card = k; cardAt = now; DriveService.show(app, "$at  $name", s, w["end"] ?: "End", a, at)
    }

    /* ----- a new way ----- */
    private fun fits(r: Way, l: Location): Boolean { val s = r.t.snap(l.longitude, l.latitude, 0.0, 400.0, Double.NaN); return s[0] < max(25f, l.accuracy * 1.5f) }
    /** says: 0 the page is setting off or knows already, 1 say that it's new. */
    private fun take(y: Way, says: Int, tell: Boolean) {
        val was = way; val s0 = spare; way = y; lost = false; waiting = false; early = null; spare = null; asked++; lit = -1; buzz = -1; card = ""; Pages.mirror(y.t)
        last?.let { l -> if (was != null || says == 1) { val s = y.t.snap(l.longitude, l.latitude, 0.0, 400.0, Double.NaN); if (s[0] < 40) { y.t.d = s[1]; while (y.t.k < y.t.md.size - 1 && y.t.md[y.t.k] <= y.t.d + 3) y.t.k++ } } }
        if (tell) { log(if (y === s0) "new, ready before the turn" else "new"); id = --own; val keep = JSONArray(); val n = y.ends.size; for (i in 0 until n) keep.put(JSONObject(stops.getJSONObject(stops.length() - n + i).toString()).put("d", y.ends[i])); stops = keep; page("farstoneWay($id,${JSONObject.quote(y.json.toString())},$n)") }
        if (says < 2) y.t.start(w, says == 1)?.let(::say)
        show()
    }
    private fun left(): JSONArray { val o = JSONArray(); val y = way ?: return o; for (i in 0 until stops.length()) if (i >= y.ends.size || y.ends[i] > y.t.d + 30 || i == stops.length() - 1) o.put(stops.getJSONObject(i)); return o }
    private fun question(lat: Double, lon: Double, h: Double?, width: Int): String { val a = JSONArray().put(JSONObject().put("lat", lat).put("lon", lon).put("type", "break").apply { if (h != null) put("heading", h.roundToInt().mod(360)).put("heading_tolerance", width) }); val r = left(); for (i in 0 until r.length()) { val s = r.getJSONObject(i); a.put(JSONObject().put("lat", s.getDouble("lat")).put("lon", s.getDouble("lon")).put("type", s.optString("type", "break"))) }; return JSONObject(body.toString()).put("locations", a).toString() }
    private fun trip(s: String?): Way? { val j = runCatching { JSONObject(s ?: return null) }.getOrNull() ?: return null; return if (j.has("trip")) runCatching { read(j) }.getOrNull() else null }

    private fun ask(l: Location) {
        waiting = true; val n = ++asked; val h = if (l.hasBearing() && l.speed > 2.2f) l.bearing.toDouble() else null; val q = question(l.latitude, l.longitude, h, 60); val plain = if (h != null) question(l.latitude, l.longitude, null, 0) else null
        Farstone.roads.execute { val a = trip(runCatching { Router.ask(app.packs, "route", q) }.getOrNull()) ?: plain?.let { trip(runCatching { Router.ask(app.packs, "route", it) }.getOrNull()) }
            if (a != null) main.post { got(n, a) } else Farstone.work.execute { val b = trip(net(q)) ?: plain?.let { trip(net(it)) }; main.post { got(n, b) } } }
        if (lost) rescue(n)
    }
    /* the page knows a second route service; it is asked when the first is slow */
    private fun rescue(n: Int) = main.postDelayed({ if (lost && asked == n) page("farstoneFind()") }, 2200)
    private fun net(q: String) = runCatching { String(Web.get("https://valhalla1.openstreetmap.de/route?json=" + URLEncoder.encode(q, "UTF-8"), 8000)) }.getOrNull()
    private fun got(n: Int, y: Way?) {
        if (n != asked || way == null) return; waiting = false; val l = last
        if (y == null) { again = SystemClock.elapsedRealtime() + 2000; return }
        early = y; earlyAt = SystemClock.elapsedRealtime(); if (lost) { if (l == null || fits(y, l)) take(y, 1, true) else again = 0 }
    }
    /** Works out, before a turn, the way on for someone who misses it. Only with an offline area, where asking costs nothing. */
    private fun ready(y: Way, i: Int) {
        val t = y.t; t.spare = null; t.spareFor = i; spare = null; val c = t.at(t.md[i]); val h = t.headAt(max(0.0, t.md[i] - 16)); val r = Math.toRadians(h); val lat = c[1] + cos(r) * 45 / 111195; val lon = c[0] + sin(r) * 45 / 111195 / cos(Math.toRadians(c[1]))
        val q = question(lat, lon, h, 40)
        Farstone.roads.execute { val a = trip(runCatching { Router.ask(app.packs, "route", q) }.getOrNull()) ?: return@execute; val b = a.t
            if (Track.far(b.lon[0], b.lat[0], lon, lat) > 28 || abs(Track.turn(h, b.headAt(4.0))) > 40) return@execute // no road goes straight on
            /* from the corner itself, so it can be recognised at once */
            val off = Track.far(c[0], c[1], b.lon[0], b.lat[0]); val s = Track(doubleArrayOf(c[0]) + b.lon, doubleArrayOf(c[1]) + b.lat, DoubleArray(b.md.size) { x -> if (x == 0) 0.0 else b.md[x] + off }, b.mt, b.type, b.exit, b.street, b.stop); s.walk = t.walk
            main.post { if (way === y && t.spareFor == i) { t.spare = s; spare = Way(s, DoubleArray(a.ends.size) { x -> a.ends[x] + off }, a.json) } } }
    }
    /** Steadily beside the route: the service road, perhaps. The map on the phone says whether there is one, and where it leads. */
    private fun beside(l: Location) {
        val y = way ?: return; val was = y.t.next(y.t.k).let { if (it < 0) "" else y.t.words(w, it, true) }; val q = question(l.latitude, l.longitude, if (l.hasBearing()) l.bearing.toDouble() else null, 40)
        Farstone.roads.execute { val a = trip(runCatching { Router.ask(app.packs, "route", q) }.getOrNull()) ?: return@execute
            main.post { val p = last; if (way !== y || lost || p == null) return@post; val s = a.t.snap(p.longitude, p.latitude, 0.0, 400.0, Double.NaN); var o = 0.0; for (x in 1..5) { val c = a.t.at(s[1] + x * 18); o += y.t.snap(c[0], c[1], y.t.d - 100, y.t.d + 400, Double.NaN)[0] }
                if (s[0] < 7 && o / 5 > 9) { val i = a.t.next(1); take(a, if (i >= 0 && a.t.words(w, i, true) == was) 2 else 1, true) } } }
    }

    /** A route service's answer, read as fromValhalla in 2-core.js does. */
    private fun read(j: JSONObject): Way {
        val legs = j.getJSONObject("trip").getJSONArray("legs"); val x = ArrayList<Double>(); val y = ArrayList<Double>(); val at = ArrayList<Int>(); val type = ArrayList<Int>(); val exit = ArrayList<Int>(); val road = ArrayList<String>(); val stop = ArrayList<Boolean>(); val time = ArrayList<Double>(); val fin = ArrayList<Int>()
        for (li in 0 until legs.length()) {
            val leg = legs.getJSONObject(li); val from = if (x.isEmpty()) 0 else x.size - 1; line(leg.getString("shape"), x, y, x.isNotEmpty()); val m = leg.getJSONArray("maneuvers")
            for (k in 0 until m.length()) { val o = m.getJSONObject(k); val t = o.getInt("type"); val first = li > 0 && k == 0 && t < 4; at.add(from + if (first) 0 else o.getInt("begin_shape_index")); type.add(if (first) 8 else t); exit.add(o.optInt("roundabout_exit_count")); time.add(o.optDouble("time", 0.0)); stop.add(t in 4..6 && li < legs.length() - 1)
                val s = (o.optJSONObject("sign")?.optJSONArray("exit_toward_elements")?.optJSONObject(0)?.optString("text")?.ifEmpty { null } ?: o.optJSONArray("street_names")?.optString(0).orEmpty()).split(Regex("\\s*[/,;]\\s*"))[0]; road.add(if (s.length <= 34 && !s.startsWith("unnamed", true)) s else "") }
            fin.add(x.size - 1)
        }
        val n = type.size; val md = DoubleArray(n); val t = Track(x.toDoubleArray(), y.toDoubleArray(), md, time.toDoubleArray(), type.toIntArray(), exit.toIntArray(), road.toTypedArray(), stop.toBooleanArray()); for (i in 0 until n) md[i] = t.cum[min(at[i], t.cum.size - 1)]; t.walk = way?.t?.walk == true
        return Way(t, DoubleArray(fin.size) { t.cum[fin[it]] }, j)
    }
    private fun line(s: String, x: ArrayList<Double>, y: ArrayList<Double>, skip: Boolean) { var i = 0; var a = 0; var o = 0; var first = true; fun g(): Int { var b: Int; var n = 0; var v = 0; do { b = s[i++].code - 63; v = v or ((b and 31) shl n); n += 5 } while (b >= 32); return if (v and 1 == 1) (v shr 1).inv() else v shr 1 }; while (i < s.length) { a += g(); o += g(); if (!(first && skip)) { x.add(o / 1e6); y.add(a / 1e6) }; first = false } }
}
