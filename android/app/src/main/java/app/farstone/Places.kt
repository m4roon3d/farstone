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
    private var gpsAt = 0L; private var on = false
    var hear: ((Location) -> Unit)? = null
    fun allowed() = c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED || c.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    @SuppressLint("MissingPermission")
    fun start(): Boolean {
        if (on) return true
        if (!allowed()) return false
        val have = m.allProviders; val use = buildList { if (Build.VERSION.SDK_INT >= 31 && LocationManager.FUSED_PROVIDER in have) add(LocationManager.FUSED_PROVIDER); if (LocationManager.GPS_PROVIDER in have) add(LocationManager.GPS_PROVIDER); if (isEmpty() || size == 1 && this[0] == LocationManager.GPS_PROVIDER) if (LocationManager.NETWORK_PROVIDER in have) add(LocationManager.NETWORK_PROVIDER) }
        var any = false
        for (p in use) runCatching { m.requestLocationUpdates(p, 1000L, 0f, this, Looper.getMainLooper()); any = true }
        if (any) runCatching { m.registerGnssStatusCallback(heard, Handler(Looper.getMainLooper())) }
        on = any; use.mapNotNull { runCatching { m.getLastKnownLocation(it) }.getOrNull() }.maxByOrNull { it.time }?.let { if (System.currentTimeMillis() - it.time < 120_000) hear?.invoke(it) }
        return any
    }
    fun stop() { if (on) { m.removeUpdates(this); m.unregisterGnssStatusCallback(heard); on = false } }
    /** Satellites by system, as [used, in view]. The phone's chip decides which to use; NavIC joins in by itself where the chip has it. */
    @Volatile private var sky: Map<Int, IntArray> = emptyMap(); @Volatile private var skyAt = 0L
    private val heard = object : GnssStatus.Callback() { override fun onSatelliteStatusChanged(s: GnssStatus) { val n = HashMap<Int, IntArray>(); for (i in 0 until s.satelliteCount) { if (s.getCn0DbHz(i) <= 0f) continue; val a = n.getOrPut(s.getConstellationType(i)) { IntArray(2) }; a[1]++; if (s.usedInFix(i)) a[0]++ }; sky = n; skyAt = System.currentTimeMillis() } }
    /* whether the phone says its chip can use NavIC: 1 yes, 0 no, null when it doesn't say */
    private var navic: Int? = null
    private fun chip(): Int? { if (navic == null && Build.VERSION.SDK_INT >= 34) navic = runCatching { m.gnssCapabilities.gnssSignalTypes.map { it.constellationType } }.getOrNull()?.takeIf { it.isNotEmpty() }?.let { if (GnssStatus.CONSTELLATION_IRNSS in it) 1 else 0 }; return navic }
    fun heard(): JSONObject { val o = JSONObject().put("at", if (System.currentTimeMillis() - skyAt < 30_000) 1 else -1); for ((k, t) in listOf("gps" to 1, "glonass" to 3, "qzss" to 4, "beidou" to 5, "galileo" to 6, "navic" to 7)) sky[t]?.let { o.put(k, JSONArray(it.toList())) }; chip()?.let { o.put("chip", it) }; return o }
    override fun onLocationChanged(l: Location) {
        // satellites are better than guesses from masts, for as long as they keep coming
        val now = System.currentTimeMillis(); val sat = l.provider == LocationManager.GPS_PROVIDER
        if (sat) gpsAt = now else if (now - gpsAt < 6000) return
        hear?.invoke(l)
    }
    @Deprecated("needed on old versions") override fun onStatusChanged(p: String?, s: Int, e: Bundle?) {}
    override fun onProviderEnabled(p: String) {}
    override fun onProviderDisabled(p: String) {}
}
