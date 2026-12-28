package app.farstone

import android.app.Application
import java.util.concurrent.Executors

class Farstone : Application() {
    val packs by lazy { Packs(this) }
    val voice by lazy { Voice(this) }
    val places by lazy { Places(this) }
    val feel by lazy { Feel(this) }
    val drive by lazy { Drive(this) }
    val updater by lazy { Updater(this) }
    val tunes by lazy { Tunes(this) }
    override fun onCreate() { super.onCreate(); work.execute { runCatching { packs.state() } } }
    companion object { val work = Executors.newFixedThreadPool(2); val roads = Executors.newSingleThreadExecutor(); val look = Executors.newSingleThreadExecutor() }
}
