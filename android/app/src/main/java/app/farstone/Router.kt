package app.farstone

import com.valhalla.valhalla.Valhalla
import com.valhalla.valhalla.ValhallaException
import org.json.JSONObject
import java.io.File

/** Works out routes on the phone, with the same engine and the same questions and answers as the online service. */
object Router {
    private var open: Pair<Packs.Pack, Valhalla>? = null

    @Synchronized fun forget(p: Packs.Pack) { if (open?.first === p) { open?.second?.close(); open = null } }
    private fun engine(p: Packs.Pack): Valhalla {
        open?.let { if (it.first === p) return it.second; it.second.close(); open = null }
        val j = JSONObject(Valhalla::class.java.getResourceAsStream("/com/valhalla/valhalla/default.json")!!.bufferedReader().use { it.readText() })
        j.getJSONObject("mjolnir").put("tile_extract", p.roads.absolutePath).put("max_cache_size", 96_000_000)
        val f = File(p.dir, "valhalla.json"); f.writeText(j.toString()); return Valhalla(f.absolutePath).also { open = p to it }
    }
    /** null when no downloaded area holds every point of the request. */
    @Synchronized fun ask(packs: Packs, path: String, body: String): String? {
        val q = JSONObject(body); val pts = listOf("locations", "sources", "targets").flatMap { k -> q.optJSONArray(k)?.let { a -> List(a.length()) { a.getJSONObject(it) } }.orEmpty() }
        if (pts.isEmpty()) return null
        val p = packs.all.find { p -> p.roads.exists() && pts.all { p.has(it.getDouble("lat"), it.getDouble("lon")) } } ?: return null
        return try { val v = engine(p); when (path) { "route" -> v.routeRaw(body); "sources_to_targets" -> v.matrixRaw(body); else -> null } }
        catch (e: ValhallaException) { JSONObject().put("error_code", Regex("\"?code\"?\\D+(\\d+)").find(e.toString())?.groupValues?.get(1)?.toInt() ?: 0).put("error", e.toString()).toString() }
    }
}
