package app.farstone

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/** Spoken directions. Music gets quieter while they play. */
class Voice(c: Context) {
    private val audio = c.getSystemService(AudioManager::class.java)
    private val how = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(how).build()
    @Volatile private var ready = false; private var later: (() -> Unit)? = null
    private val tts: TextToSpeech = TextToSpeech(c) { s -> if (s == TextToSpeech.SUCCESS) { ready = true; later?.invoke() }; later = null }
    @Volatile var last = ""; private set
    /** 1 yes, 0 no, -1 not known yet */
    fun has(lang: String) = if (!ready) -1 else if (tts.isLanguageAvailable(Locale.forLanguageTag("$lang-IN")) >= TextToSpeech.LANG_AVAILABLE) 1 else 0
    fun say(text: String, lang: String) {
        if (!ready) { later = { say(text, lang) }; return }
        val l = Locale.forLanguageTag("$lang-IN"); if (tts.isLanguageAvailable(l) >= TextToSpeech.LANG_AVAILABLE) tts.language = l
        tts.setAudioAttributes(how); tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String?) { audio.requestAudioFocus(focus) }
            override fun onDone(id: String?) { if (!tts.isSpeaking) audio.abandonAudioFocusRequest(focus) }
            @Deprecated("needed on old versions") override fun onError(id: String?) { audio.abandonAudioFocusRequest(focus) }
        })
        last = text; tts.speak(text, TextToSpeech.QUEUE_ADD, null, System.nanoTime().toString())
    }
    fun hush() { if (ready) { tts.stop(); audio.abandonAudioFocusRequest(focus) } }
}
