package app.farstone

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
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
        try { ServiceCompat.startForeground(this, ID, note(this, title, text), ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) } catch (e: Exception) { stopSelf(); return START_NOT_STICKY }
        main.removeCallbacks(look); main.postDelayed(look, 20_000); (application as Farstone).feel.start()
        if (awake == null) awake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "farstone:drive").apply { setReferenceCounted(false); acquire(10 * 3600_000L) }
        return START_NOT_STICKY
    }
    override fun onTaskRemoved(i: Intent?) { stopSelf() }
    override fun onDestroy() { main.removeCallbacks(look); (application as Farstone).feel.stop(); (application as Farstone).places.driving = false; awake?.release(); awake = null; on = false; super.onDestroy() }

    companion object {
        private const val ID = 7; private const val CH = "drive"; private const val END = "end"
        @Volatile var on = false; private set
        private var title = ""; private var text = ""
        private fun note(c: Context, t: String, s: String): Notification {
            val nm = c.getSystemService(NotificationManager::class.java)
            if (nm.getNotificationChannel(CH) == null) nm.createNotificationChannel(NotificationChannel(CH, "Directions", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false); lockscreenVisibility = Notification.VISIBILITY_PUBLIC })
            val open = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE)
            val end = PendingIntent.getService(c, 1, Intent(c, DriveService::class.java).setAction(END), PendingIntent.FLAG_IMMUTABLE)
            return NotificationCompat.Builder(c, CH).setSmallIcon(R.drawable.ic_note).setColor(0xFF1D1B6E.toInt()).setContentTitle(t).setContentText(s).setStyle(NotificationCompat.BigTextStyle().bigText(s)).setContentIntent(open).setOngoing(true).setOnlyAlertOnce(true).setSilent(true).setShowWhen(false)
                .setCategory(NotificationCompat.CATEGORY_NAVIGATION).setVisibility(NotificationCompat.VISIBILITY_PUBLIC).setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE).addAction(0, endWord, end).build()
        }
        private var endWord = "End"
        fun show(c: Context, t: String, s: String, end: String) {
            title = t; text = s; endWord = end
            if (!on) { on = true; (c.applicationContext as Farstone).places.driving = true; try { ContextCompat.startForegroundService(c, Intent(c, DriveService::class.java)) } catch (e: Exception) { on = false; (c.applicationContext as Farstone).places.driving = false } }
            else runCatching { c.getSystemService(NotificationManager::class.java).notify(ID, note(c, t, s)) }
        }
        fun stop(c: Context) { on = false; c.stopService(Intent(c, DriveService::class.java)) }
    }
}
