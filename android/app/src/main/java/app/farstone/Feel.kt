package app.farstone

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.HandlerThread
import java.util.Locale
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.sqrt

/**
 * How much the road shakes the phone up and down, whichever way round it sits in a pocket or on a mount.
 * Runs only during a drive. Nothing is stored here; the page asks for a summary with each GPS fix.
 */
class Feel(c: Context) : SensorEventListener {
    private val m = c.getSystemService(SensorManager::class.java); private val s: Sensor? = m?.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    val has get() = s != null
    @Volatile var want = false
    private var thread: HandlerThread? = null
    private val g = FloatArray(3); private val g0 = FloatArray(3); private var n = 0; private var sum = 0.0; private var peak = 0f; private var fresh = true
    @Synchronized fun start() { if (thread != null || s == null || !want) return; fresh = true; clear(); val t = HandlerThread("feel").also { it.start() }; thread = t; if (!m.registerListener(this, s, 20_000, 200_000, Handler(t.looper))) stop() }
    @Synchronized fun stop() { thread?.let { m.unregisterListener(this); it.quitSafely() }; thread = null }
    private fun clear() { n = 0; sum = 0.0; peak = 0f; g.copyInto(g0) }
    @Synchronized override fun onSensorChanged(e: SensorEvent) {
        val a = e.values; if (fresh) { for (i in 0..2) { g[i] = a[i]; g0[i] = a[i] }; fresh = false; return }
        for (i in 0..2) g[i] += (a[i] - g[i]) * .02f // which way is down, from the slow part of the signal
        val l = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]); if (l < 5f) return
        val v = abs((a[0] * g[0] + a[1] * g[1] + a[2] * g[2]) / l - l); n++; sum += (v * v).toDouble(); if (v > peak) peak = v
    }
    /** "usual shaking, hardest knock" since the last call, or null when there is too little to go on or the phone was being handled. */
    @Synchronized fun take(): String? {
        if (thread == null) return null
        val a = sqrt(g[0] * g[0] + g[1] * g[1] + g[2] * g[2]); val b = sqrt(g0[0] * g0[0] + g0[1] * g0[1] + g0[2] * g0[2])
        val turned = if (a > 0 && b > 0) Math.toDegrees(acos(((g[0] * g0[0] + g[1] * g0[1] + g[2] * g0[2]) / (a * b)).coerceIn(-1f, 1f).toDouble())) else 0.0
        val o = if (n >= 15 && turned < 18) String.format(Locale.US, "%.3f,%.2f", sqrt(sum / n), peak) else null
        clear(); return o
    }
    override fun onAccuracyChanged(s: Sensor?, a: Int) {}
}
