package app.farstone

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Keeps a drive going when the screen is off, and shows the next turn on the lock screen. */
class DriveService : Service() {
    private var awake: PowerManager.WakeLock? = null
    /** Ends a drive someone forgot about, such as in a car park, so it doesn't use the battery all day. */
    private val main = Handler(Looper.getMainLooper())
    private val look = object : Runnable { override fun run() { if ((application as Farstone).places.parked() > BuildConfig.PARKED_MIN * 60_000L) { MainActivity.now?.js("farstoneEnd(1)"); stop(this@DriveService) } else main.postDelayed(this, 20_000) } }
    override fun onBind(i: Intent?): IBinder? = null
    override fun onStartCommand(i: Intent?, flags: Int, id: Int): Int {
        if (i?.action == END) { MainActivity.now?.js("farstoneEnd()"); stopSelf(); return START_NOT_STICKY }
        try { ServiceCompat.startForeground(this, ID, note(this), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) } catch (e: Exception) { stopSelf(); return START_NOT_STICKY }
        main.removeCallbacks(look); main.postDelayed(look, 20_000); (application as Farstone).feel.start()
        if (awake == null) awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "farstone:drive").apply { setReferenceCounted(false); acquire(10 * 3600_000L) }
        return START_NOT_STICKY
    }
    override fun onTaskRemoved(i: Intent?) { stopSelf() }
    override fun onDestroy() { main.removeCallbacks(look); (application as Farstone).feel.stop(); (application as Farstone).places.driving = false; awake?.release(); awake = null; on = false; super.onDestroy() }

    companion object {
        private const val ID = 7; private const val CH = "turns"; private const val END = "end"
        @Volatile var on = false; private set
        private var title = ""; private var text = ""; private var arrow = "0"; private var near = ""
        private fun note(c: Context): Notification { val t = title; val s = text
            val nm = c.getSystemService(NotificationManager::class.java)
            // phones may keep quiet notifications off the lock screen, so this one has ordinary importance and simply has no sound of its own
            if (nm.getNotificationChannel(CH) == null) { nm.deleteNotificationChannel("drive"); nm.createNotificationChannel(NotificationChannel(CH, "Directions", NotificationManager.IMPORTANCE_DEFAULT).apply { setSound(null, null); enableVibration(false); setShowBadge(false); lockscreenVisibility = Notification.VISIBILITY_PUBLIC }) }
            val open = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
            val end = PendingIntent.getService(c, 1, Intent(c, DriveService::class.java).setAction(END), PendingIntent.FLAG_IMMUTABLE)
            return NotificationCompat.Builder(c, CH).setSmallIcon(R.drawable.ic_note).setColor(0xFF1D1B6E.toInt()).setContentTitle(t).setContentText(s).setStyle(NotificationCompat.BigTextStyle().bigText(s)).setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false).setLargeIcon(Arrow.of(arrow)).setRequestPromotedOngoing(true).setShortCriticalText(near)
                .setCategory(NotificationCompat.CATEGORY_NAVIGATION).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).addAction(0, endWord, end).build()
        }
        private var endWord = "End"
        fun show(c: Context, t: String, s: String, end: String, turn: String, dist: String) {
            title = t; text = s; endWord = end; arrow = turn; near = dist
            if (!on) { on = true; (c.applicationContext as Farstone).places.driving = true; try { ContextCompat.startForegroundService(c, Intent(c, DriveService::class.java)) } catch (e: Exception) { on = false; (c.applicationContext as Farstone).places.driving = false } }
            else runCatching { c.getSystemService(NotificationManager::class.java).notify(ID, note(c)) }
        }
        /** Lights up a locked screen for a few seconds before a turn, unless something covers it, as in a pocket. */
        fun light(c: Context) {
            val p = c.getSystemService(PowerManager::class.java); if (!on || p.isInteractive) return
            @Suppress("DEPRECATION") fun go() { runCatching { p.newWakeLock(PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP, "farstone:turn").acquire(12_000) } }
            val m = c.getSystemService(SensorManager::class.java); val s = m.getDefaultSensor(Sensor.TYPE_PROXIMITY) ?: return go()
            val h = Handler(Looper.getMainLooper()); m.registerListener(object : SensorEventListener { override fun onSensorChanged(e: SensorEvent) { m.unregisterListener(this); if (e.values[0] >= minOf(s.maximumRange, 4f)) go() }; override fun onAccuracyChanged(s: Sensor?, a: Int) {}; init { h.postDelayed({ m.unregisterListener(this) }, 1500) } }, s, SensorManager.SENSOR_DELAY_NORMAL, h)
        }
        fun stop(c: Context) { on = false; c.stopService(Intent(c, DriveService::class.java)) }
    }
}
