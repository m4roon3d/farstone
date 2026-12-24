package app.farstone

import android.app.DownloadManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** An offline area finished downloading: check and unpack it without waiting for the app to be opened. */
class Arrived : BroadcastReceiver() {
    override fun onReceive(c: Context, i: Intent) {
        if (i.action != DownloadManager.ACTION_DOWNLOAD_COMPLETE) return
        val r = goAsync(); val app = c.applicationContext as Farstone
        Farstone.look.execute { runCatching { app.packs.state() }; Farstone.work.execute { r.finish() } }
    }
}
