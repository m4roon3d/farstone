package app.farstone

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.Collections
import java.util.Locale

/** Spoken directions. Music gets quieter while they play. */
class Voice(private val c: Context) {
    private val audio = c.getSystemService(AudioManager::class.java)
    private val how = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(how).build()
    /* the voice, speed and volume someone chose; kept here too, so a locked drive never has to ask the page */
    private val store = c.getSharedPreferences("voice", Context.MODE_PRIVATE)
    @Volatile private var tune = runCatching { JSONObject(store.getString("tune", "{}")!!) }.getOrDefault(JSONObject())
    @Volatile private var ready = false; private var later: (() -> Unit)? = null; private var engine = tune.optString("engine")
    @Volatile private var tts: TextToSpeech = open(engine)
    @Volatile var last = ""; private set
    /* sentences handed over and not finished yet */
    private val busy = Collections.synchronizedSet(LinkedHashSet<String>()); private var n = 0

    private fun open(e: String): TextToSpeech { ready = false; return TextToSpeech(c, { s -> if (s == TextToSpeech.SUCCESS) { ready = true; later?.invoke() }; later = null }, e.ifEmpty { null }) }
    private fun shut(id: String?) { busy.remove(id); if (busy.isEmpty()) audio.abandonAudioFocusRequest(focus) }
    private val hear = object : UtteranceProgressListener() {
        override fun onStart(id: String?) { audio.requestAudioFocus(focus) }
        override fun onDone(id: String?) = shut(id)
        override fun onStop(id: String?, interrupted: Boolean) = shut(id)
        @Deprecated("needed on old versions") override fun onError(id: String?) = shut(id)
        override fun onError(id: String?, code: Int) = shut(id)
    }

    /** 1 yes, 0 no, -1 not known yet */
    fun has(lang: String) = if (!ready) -1 else if (runCatching { tts.isLanguageAvailable(Locale.forLanguageTag("$lang-IN")) }.getOrDefault(-2) >= TextToSpeech.LANG_AVAILABLE) 1 else 0

    /** { engine, engines: [[package, name]], voices: [{ n, l, q }] }. Voices that need the internet are left out: they fall silent on a road without a signal. */
    fun list(): String {
        val o = JSONObject().put("engines", JSONArray()).put("voices", JSONArray()); if (!ready) return o.put("engine", engine).toString()
        runCatching { o.put("engine", engine.ifEmpty { tts.defaultEngine.orEmpty() }); for (e in tts.engines) o.getJSONArray("engines").put(JSONArray(listOf(e.name, e.label))) }
        runCatching { for (v in tts.voices.orEmpty()) if (v.locale.language in setOf("en", "kn", "hi") && !v.isNetworkConnectionRequired && TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in v.features.orEmpty()) o.getJSONArray("voices").put(JSONObject().put("n", v.name).put("l", v.locale.toLanguageTag()).put("q", v.quality)) }
        return o.toString()
    }
    @Synchronized fun tune(json: String) {
        val j = runCatching { JSONObject(json) }.getOrNull() ?: return; tune = j; store.edit().putString("tune", json).apply()
        val e = j.optString("engine"); if (e != engine) { engine = e; val old = tts; busy.clear(); runCatching { old.stop(); old.shutdown() }; tts = open(e) }
    }

    /** A turn takes the place of anything still being said, so an old sentence is never heard late. A warning waits behind one sentence at most, or is left out. */
    @Synchronized fun say(text: String, lang: String, turn: Boolean) {
        if (!ready) { later = { say(text, lang, turn) }; return }
        if (!turn && busy.size > 1) return
        val want = tune.optJSONObject("v")?.optString(lang).orEmpty(); val own = if (want.isEmpty()) null else runCatching { tts.voices?.firstOrNull { it.name == want } }.getOrNull()
        if (own != null) tts.voice = own else { val l = Locale.forLanguageTag("$lang-IN"); if (tts.isLanguageAvailable(l) >= TextToSpeech.LANG_AVAILABLE) tts.language = l }
        tts.setSpeechRate(tune.optDouble("rate", 1.0).toFloat().coerceIn(.5f, 2f)); tts.setAudioAttributes(how); tts.setOnUtteranceProgressListener(hear)
        val id = "s${++n}"; if (turn) busy.clear(); busy.add(id); last = text
        if (tts.speak(text, if (turn) TextToSpeech.QUEUE_FLUSH else TextToSpeech.QUEUE_ADD, Bundle().apply { putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, tune.optDouble("vol", 1.0).toFloat().coerceIn(.1f, 1f)) }, id) != TextToSpeech.SUCCESS) shut(id)
    }
    fun hush() { if (ready) { busy.clear(); tts.stop(); audio.abandonAudioFocusRequest(focus) } }
}
