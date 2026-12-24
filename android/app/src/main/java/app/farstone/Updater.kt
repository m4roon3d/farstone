package app.farstone

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/** Fetches a new version of the app, checks it, and hands it to Android, which asks before installing. */
class Updater(private val c: Context) {
    @Volatile var step = ""; @Volatile private var done = 0L
    fun state(): String = JSONObject().put("step", step).put("done", done).toString()

    /** Only this project's own releases, and only a file that matches the fingerprint GitHub gives for it. */
    fun start(url: String, sha: String) {
        val local = BuildConfig.DEBUG && url.startsWith("http://10.0.2.2:")
        if (step == "get" || step == "check" || !(url.startsWith(FROM) || local) || !sha.matches(Regex("[0-9a-f]{64}"))) return
        step = "get"; done = 0
        Farstone.work.execute {
            val f = File(c.cacheDir, "update.apk")
            try {
                val sum = MessageDigest.getInstance("SHA-256"); val h = URL(url).openConnection() as HttpURLConnection; h.connectTimeout = 15000; h.readTimeout = 30000
                try { check(h.responseCode == 200); h.inputStream.use { i -> f.outputStream().use { o -> val b = ByteArray(1 shl 16); while (true) { val n = i.read(b); if (n < 0) break; o.write(b, 0, n); sum.update(b, 0, n); done += n } } } } finally { h.disconnect() }
                step = "check"; check(sum.digest().joinToString("") { "%02x".format(it) } == sha)
                check(c.packageManager.getPackageArchiveInfo(f.path, 0)?.packageName == c.packageName)
                val pi = c.packageManager.packageInstaller; pi.mySessions.forEach { runCatching { pi.abandonSession(it.sessionId) } }
                val id = pi.createSession(PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply { setAppPackageName(c.packageName); setSize(f.length()) })
                pi.openSession(id).use { s -> s.openWrite("farstone", 0, f.length()).use { o -> f.inputStream().use { it.copyTo(o, 1 shl 16) }; s.fsync(o) }
                    step = "ask"; s.commit(PendingIntent.getBroadcast(c, 5, Intent(c, Answer::class.java), PendingIntent.FLAG_UPDATE_CURRENT or (if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)).intentSender) }
            } catch (e: Exception) { android.util.Log.w("farstone", "update", e); step = "bad" } finally { f.delete() }
        }
    }

    /** What Android's installer says back. */
    class Answer : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            val u = (c.applicationContext as Farstone).updater
            when (i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> { @Suppress("DEPRECATION") val ask = if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java) else i.getParcelableExtra(Intent.EXTRA_INTENT)
                    if (ask == null || runCatching { (MainActivity.now ?: c).startActivity(ask.apply { if (MainActivity.now == null) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }) }.isFailure) u.step = "bad" }
                PackageInstaller.STATUS_SUCCESS, PackageInstaller.STATUS_FAILURE_ABORTED -> u.step = ""
                else -> { android.util.Log.w("farstone", "update: " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE)); u.step = "bad" }
            }
        }
    }
    companion object { private const val FROM = "https://github.com/m4roon3d/farstone/releases/download/" }
}
