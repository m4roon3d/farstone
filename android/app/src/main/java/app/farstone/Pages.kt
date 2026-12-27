package app.farstone

import org.json.JSONArray

/** The pages that can run a drive: the phone's, and a second one on the car's screen while Android Auto is connected (Car.kt).
 *  A drive belongs to the page that started it, and only that page hears what happens on it. */
object Pages {
    /** Runs script on the car's page, while there is one. */
    @Volatile var car: ((String) -> Unit)? = null
    @Volatile var carOwns = false
    fun drive(s: String) { if (carOwns) car?.invoke(s) else MainActivity.now?.js(s) }
    /** A drive the phone started, for the car's screen to show: the route's points, or null when it ends. */
    fun mirror(t: Track?) {
        if (carOwns) return; val f = car ?: return
        if (t == null) return f("window.farstoneMirror&&farstoneMirror(null)")
        val c = JSONArray(); for (i in t.lon.indices) { c.put(Math.round(t.lon[i] * 1e6) / 1e6); c.put(Math.round(t.lat[i] * 1e6) / 1e6) }
        f("window.farstoneMirror&&farstoneMirror({c:$c})")
    }
}
