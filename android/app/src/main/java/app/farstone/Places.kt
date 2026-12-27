package app.farstone

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.GnssStatus
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject

/** Where the phone is. Runs while the app is open, and on through a drive when the screen is off. */
class Places(private val c: Context) : LocationListener {
    private val m = c.getSystemService(LocationManager::class.java)
    private var gpsAt = 0L; private var on = false; private var use = emptyList<String>()
    /** On a drive every second counts. Otherwise, once the phone has sat still for a minute, one look every ten seconds is enough. */
    var driving = false; set(v) { field = v; if (v) { stoodAt = System.currentTimeMillis(); spot = null; wideAt = stoodAt; wide = null }; pace() }
    private var slow = false; private var spot: Location? = null; private var stoodAt = 0L
    private var wide: Location? = null; @Volatile private var wideAt = 0L
    /** How long since the phone last moved more than 60 m, or since the drive began. */
    fun parked() = System.currentTimeMillis() - wideAt
    private fun pace() { val want = !driving && !watched && stoodAt > 0 && System.currentTimeMillis() - stoodAt > 60_000; if (on && want != slow) { slow = want; ask() } }
    @SuppressLint("MissingPermission") private fun ask(): Boolean { var any = false; for (p in use) runCatching { m.requestLocationUpdates(p, if (slow) 10_000L else 1000L, 0f, this, Looper.getMainLooper()); any = true }; return any }
    var hear: ((Location) -> Unit)? = null
    /** The car's screen, while Android Auto is connected (Car.kt). */
    var also: ((Location) -> Unit)? = null
    fun allowed() = c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED || c.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission")
    fun start(): Boolean {
        if (on) return true
        if (!allowed()) return false
        val have = m.allProviders; use = buildList { if (Build.VERSION.SDK_INT >= 31 && LocationManager.FUSED_PROVIDER in have) add(LocationManager.FUSED_PROVIDER); if (LocationManager.GPS_PROVIDER in have) add(LocationManager.GPS_PROVIDER); if (isEmpty() || size == 1 && this[0] == LocationManager.GPS_PROVIDER) if (LocationManager.NETWORK_PROVIDER in have) add(LocationManager.NETWORK_PROVIDER) }
        slow = false; spot = null; stoodAt = System.currentTimeMillis(); val any = ask()
        on = any; use.mapNotNull { runCatching { m.getLastKnownLocation(it) }.getOrNull() }.maxByOrNull { it.time }?.let { if (System.currentTimeMillis() - it.time < 120_000) { hear?.invoke(it); also?.invoke(it) } }
        return any
    }
    fun stop() { if (on) { m.removeUpdates(this); on = false } }
    /** Satellites by system, as [used, in view]. The phone's chip decides which to use; NavIC joins in by itself where the chip has it. */
    @Volatile private var sky: Map<Int, IntArray> = emptyMap(); @Volatile private var skyAt = 0L
    private val heard = object : GnssStatus.Callback() { override fun onSatelliteStatusChanged(s: GnssStatus) { val n = HashMap<Int, IntArray>(); for (i in 0 until s.satelliteCount) { if (s.getCn0DbHz(i) <= 0f) continue; val a = n.getOrPut(s.getConstellationType(i)) { IntArray(2) }; a[1]++; if (s.usedInFix(i)) a[0]++ }; sky = n; skyAt = System.currentTimeMillis() } }
    /* satellites are only counted while someone is looking at the count */
    private val main = Handler(Looper.getMainLooper()); @Volatile private var watched = false
    private val unwatch = Runnable { m.unregisterGnssStatusCallback(heard); watched = false; pace() }
    @SuppressLint("MissingPermission") private fun watch() = main.post { main.removeCallbacks(unwatch); main.postDelayed(unwatch, 12_000); if (!watched && allowed()) { watched = true; runCatching { m.registerGnssStatusCallback(heard, main) }; pace() } }
    /* whether the phone says its chip can use NavIC: 1 yes, 0 no, null when it doesn't say */
    private var navic: Int? = null
    private fun chip(): Int? { if (navic == null && Build.VERSION.SDK_INT >= 34) navic = runCatching { m.gnssCapabilities.gnssSignalTypes.map { it.constellationType } }.getOrNull()?.takeIf { it.isNotEmpty() }?.let { if (GnssStatus.CONSTELLATION_IRNSS in it) 1 else 0 }; return navic }
    fun heard(): JSONObject { watch(); val o = JSONObject().put("at", if (System.currentTimeMillis() - skyAt < 30_000) 1 else -1); for ((k, t) in listOf("gps" to 1, "glonass" to 3, "qzss" to 4, "beidou" to 5, "galileo" to 6, "navic" to 7)) sky[t]?.let { o.put(k, JSONArray(it.toList())) }; chip()?.let { o.put("chip", it) }; return o }
    override fun onLocationChanged(l: Location) {
        // satellites are better than guesses from masts, for as long as they keep coming
        val now = System.currentTimeMillis(); val sat = l.provider == LocationManager.GPS_PROVIDER
        if (sat) gpsAt = now else if (now - gpsAt < if (slow) 16_000 else 6000) return
        val s = spot; if (s == null || s.distanceTo(l) > maxOf(15f, l.accuracy) || l.speed > 1.2f) { spot = l; stoodAt = now }
        val w = wide; if (w == null || w.distanceTo(l) > maxOf(60f, l.accuracy * 1.5f)) { wide = l; wideAt = now }
        pace()
        hear?.invoke(l); also?.invoke(l)
    }
    @Deprecated("needed on old versions") override fun onStatusChanged(p: String?, s: Int, e: Bundle?) {}
    override fun onProviderEnabled(p: String) {}
    override fun onProviderDisabled(p: String) {}
}
