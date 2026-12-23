package app.farstone

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Looper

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
        on = any; use.mapNotNull { runCatching { m.getLastKnownLocation(it) }.getOrNull() }.maxByOrNull { it.time }?.let { if (System.currentTimeMillis() - it.time < 120_000) hear?.invoke(it) }
        return any
    }
    fun stop() { if (on) { m.removeUpdates(this); on = false } }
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
