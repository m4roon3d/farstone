package app.farstone

import android.app.Activity
import android.app.SearchManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.util.Base64
import android.view.KeyEvent
import androidx.core.app.NotificationManagerCompat
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/** Notification access is how Android lets one app see another's media controls. farstone asks for it only for that:
 *  this listener overrides nothing, so no notification is ever read. */
class Listen : NotificationListenerService()

/** Music on drives, with whatever app plays it: what's playing and its buttons, music when a drive starts, quieter music as you arrive.
 *  What's playing stays on the phone: it goes to the page and nowhere else. */
class Tunes(private val app: Farstone) {
    private val main = Handler(Looper.getMainLooper())
    private val store = app.getSharedPreferences("tunes", Context.MODE_PRIVATE)
    private val audio = app.getSystemService(AudioManager::class.java)
    private val sessions get() = app.getSystemService(MediaSessionManager::class.java)
    private val me get() = ComponentName(app, Listen::class.java)
    /** { show, start, stop, soft, app, list }, chosen on the page and kept here too, so a drive on the car's screen knows them */
    @Volatile private var want = runCatching { JSONObject(store.getString("want", "{}")!!) }.getOrDefault(JSONObject())

    fun set(json: String) { val j = runCatching { JSONObject(json) }.getOrNull() ?: return; want = j; store.edit().putString("want", json).apply() }
    fun allowed() = NotificationManagerCompat.getEnabledListenerPackages(app).contains(app.packageName)
    /** Opens the phone's switch for farstone's notification access. */
    fun ask(a: Activity) { val i = if (Build.VERSION.SDK_INT >= 30) Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, me.flattenToString()) else Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        if (runCatching { a.startActivity(i) }.isFailure) runCatching { a.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) } }
    /** Which of the music apps farstone can start a playlist in are on this phone. */
    fun apps() = JSONObject().apply { for (p in PLAYERS) put(p, app.packageManager.getLaunchIntentForPackage(p) != null) }.toString()

    private fun list(): List<MediaController> = if (!allowed()) emptyList() else runCatching { sessions.getActiveSessions(me) }.getOrDefault(emptyList())
    private fun playing(c: MediaController?) = c?.playbackState?.state.let { it == PlaybackState.STATE_PLAYING || it == PlaybackState.STATE_BUFFERING }
    /** The one worth showing: one that plays, or else the one that played last. */
    private fun pick(l: List<MediaController>) = l.firstOrNull { playing(it) } ?: l.firstOrNull()

    /* ----- what's playing, for the strip on a drive ----- */
    private var seen: MediaController? = null; private var watching = false; private var told = ""
    private var art: Pair<Bitmap, String>? = null
    private val heard = object : MediaController.Callback() {
        override fun onMetadataChanged(m: MediaMetadata?) = changed()
        override fun onPlaybackStateChanged(s: PlaybackState?) { if (!playing(seen)) again() else changed() }
        override fun onSessionDestroyed() = again()
    }
    private val moved = MediaSessionManager.OnActiveSessionsChangedListener { again() }
    fun watch(on: Boolean) = main.post {
        if (on == watching) return@post
        if (on) { if (!allowed()) return@post; if (runCatching { sessions.addOnActiveSessionsChangedListener(moved, me, main) }.isFailure) return@post; watching = true; again() }
        else { runCatching { sessions.removeOnActiveSessionsChangedListener(moved) }; seen?.unregisterCallback(heard); seen = null; watching = false; told = ""; art = null }
    }
    private fun again() { if (!watching) return; val c = pick(list()); if (c?.sessionToken != seen?.sessionToken) { seen?.unregisterCallback(heard); seen = c; c?.registerCallback(heard, main) }; changed() }
    private fun changed() { val s = now(); if (s != told) { told = s; MainActivity.now?.js("window.farstoneTune&&farstoneTune($s)") } }
    /** { app, title, artist, art, on } for the music the phone would control now, or null. */
    fun now(): String {
        val c = seen ?: pick(list()) ?: return "null"; val m = c.metadata ?: return "null"; val t = m.getString(MediaMetadata.METADATA_KEY_TITLE)?.ifBlank { null } ?: m.getString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE) ?: return "null"
        val who = m.getString(MediaMetadata.METADATA_KEY_ARTIST) ?: m.getString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE) ?: m.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST).orEmpty()
        val name = runCatching { app.packageManager.getApplicationLabel(app.packageManager.getApplicationInfo(c.packageName, 0)).toString() }.getOrDefault("")
        return JSONObject().put("app", name).put("pkg", c.packageName).put("title", t).put("artist", who).put("art", picture(m)).put("on", playing(c)).toString()
    }
    /** A small copy of the cover, made once for each picture. */
    private fun picture(m: MediaMetadata): String {
        val b = m.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART) ?: m.getBitmap(MediaMetadata.METADATA_KEY_ART) ?: m.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON) ?: return ""
        art?.let { if (it.first === b) return it.second }
        val s = runCatching { val k = 112f / maxOf(b.width, b.height); val small = if (k < 1) Bitmap.createScaledBitmap(b, maxOf(1, (b.width * k).toInt()), maxOf(1, (b.height * k).toInt()), true) else b
            val o = ByteArrayOutputStream(); small.compress(Bitmap.CompressFormat.JPEG, 72, o); "data:image/jpeg;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP) }.getOrDefault("")
        art = b to s; return s
    }
    /** play, pause, next or prev, for the music shown. */
    fun press(k: String) = main.post {
        val c = seen ?: pick(list()); if (c == null) { if (k == "play") key(KeyEvent.KEYCODE_MEDIA_PLAY); return@post }
        val t = c.transportControls; when (k) { "play" -> t.play(); "pause" -> t.pause(); "next" -> t.skipToNext(); "prev" -> t.skipToPrevious() }
    }
    /** A media key goes to the app that played last, even one that has closed; it needs no access. */
    private fun key(code: Int) { val at = SystemClock.uptimeMillis(); runCatching { audio.dispatchMediaKeyEvent(KeyEvent(at, at, KeyEvent.ACTION_DOWN, code, 0)); audio.dispatchMediaKeyEvent(KeyEvent(at, at, KeyEvent.ACTION_UP, code, 0)) } }

    /* ----- a drive starts and ends ----- */
    /** Music when a drive starts: the playlist named in pkg's app, or else what played last. a is the phone's screen, when the drive started there and it may open the app.
     *  "search" asked the app, "opened" opened it to start the playlist, "resumed" carried on with what played last, "playing" found music on already. */
    fun go(pkg: String, query: String, a: Activity?): String {
        val l = list(); val c = if (pkg.isEmpty()) pick(l) else l.firstOrNull { it.packageName == pkg }
        if (pkg in PLAYERS && query.isNotBlank()) {
            if (c != null) { main.post { c.transportControls.playFromSearch(query, extras(query)) }; return "search" }
            val i = Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH).setPackage(pkg).putExtras(extras(query)).putExtra(SearchManager.QUERY, query).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            if (a != null && i.resolveActivity(app.packageManager) != null && runCatching { a.runOnUiThread { runCatching { a.startActivity(i) } } }.isSuccess) return "opened"
        }
        if (pick(l)?.let { playing(it) } == true) return "playing"
        if (c != null) main.post { c.transportControls.play() } else key(KeyEvent.KEYCODE_MEDIA_PLAY)
        return "resumed"
    }
    private fun extras(q: String) = Bundle().apply { putString(MediaStore.EXTRA_MEDIA_FOCUS, MediaStore.Audio.Playlists.ENTRY_CONTENT_TYPE); putString(MediaStore.EXTRA_MEDIA_PLAYLIST, q); putString(SearchManager.QUERY, q) }
    /** Spotify starts playing when it isn't yet, so it shows up for the page to send a playlist to. True when Spotify's music was there to start. */
    fun wake(pkg: String): Boolean { if (pkg != SPOTIFY) return false; val c = list().firstOrNull { it.packageName == pkg } ?: return false; if (!playing(c)) main.post { c.transportControls.play() }; return true }
    /** Opens Spotify on a playlist, when nothing else gets it going. */
    fun open(uri: String, a: Activity?): Boolean {
        if (a == null || !Regex("^spotify:(playlist|album|collection):[A-Za-z0-9:]{1,80}$").matches(uri)) return false
        val i = Intent(Intent.ACTION_VIEW, Uri.parse(uri)).setPackage(SPOTIFY).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return i.resolveActivity(app.packageManager) != null && runCatching { a.runOnUiThread { runCatching { a.startActivity(i) } } }.isSuccess
    }
    /** The drive ended; arrived when it reached its end. */
    fun end(arrived: Boolean) { near(false); if (arrived && want.optBoolean("stop")) press("pause") }

    /* ----- quieter as you arrive: farstone holds the same kind of audio focus as a spoken turn, so the music app lowers itself ----- */
    private val how = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    /* a listener of its own, so a spoken turn letting go of its focus never lets go of this one */
    private val soft = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(how).setOnAudioFocusChangeListener(AudioManager.OnAudioFocusChangeListener { }, main).build()
    @Volatile private var low = false
    /** Called with each position of a drive: on within the last stretch, off otherwise. */
    @Synchronized fun near(on: Boolean) { val o = on && want.optBoolean("soft"); if (o == low) return; low = o; if (o) audio.requestAudioFocus(soft) else audio.abandonAudioFocusRequest(soft) }

    companion object {
        const val SPOTIFY = "com.spotify.music"
        /** The apps a drive playlist can start in by name. Each answers Google Assistant's "play this" request, which farstone sends too. */
        val PLAYERS = listOf(SPOTIFY, "com.google.android.apps.youtube.music")
    }
}
