package app.farstone

import android.app.DownloadManager
import android.content.Context
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Callable
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Future
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException
import java.util.zip.GZIPInputStream
import java.util.zip.ZipFile

/** Areas kept on the phone. Each is a folder with the map, the roads for routing, and the search files. */
class Packs(private val c: Context) {
    class Pack(val id: String, val dir: File, val info: JSONObject) {
        val rings: List<DoubleArray> = info.getJSONArray("rings").let { a -> List(a.length()) { i -> a.getJSONArray(i).let { r -> DoubleArray(r.length()) { r.getDouble(it) } } } }
        val map by lazy { runCatching { PmTiles(File(dir, "map.pmtiles")) }.getOrNull() }
        val find by lazy { runCatching { ZipFile(File(dir, "find.zip")) }.getOrNull() }
        val roads get() = File(dir, "route.tar")
        fun has(lat: Double, lon: Double) = rings.any { r -> var inside = false; var j = r.size - 2; var i = 0; while (i < r.size) { if ((r[i + 1] > lat) != (r[j + 1] > lat) && lon < (r[j] - r[i]) * (lat - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside; j = i; i += 2 }; inside }
        fun close() { runCatching { map?.close() }; runCatching { find?.close() } }
    }
    private val dl = c.getSystemService(DownloadManager::class.java)
    private val prefs = c.getSharedPreferences("packs", Context.MODE_PRIVATE)
    private val base get() = File(c.getExternalFilesDir(null) ?: c.filesDir, "packs").apply { mkdirs() }
    private val checking = ConcurrentHashMap.newKeySet<String>(); private val failed = ConcurrentHashMap<String, String>()
    private val lock = Any()
    @Volatile var all: List<Pack> = emptyList(); private set

    init { load() }
    fun load() = synchronized(lock) { val old = all.associateBy { it.id + it.info.optString("made") }; val now = base.listFiles().orEmpty().filter { File(it, "pack.json").exists() }.mapNotNull { d -> runCatching { val i = JSONObject(File(d, "pack.json").readText()); old[d.name + i.optString("made")] ?: Pack(d.name, d, i) }.getOrNull() }; all = now }

    fun tile(z: Int, x: Int, y: Int): ByteArray? { for (p in all) p.map?.tile(z, x, y)?.let { return it }; return null }
    private fun one(p: Pack, path: String): ByteArray? { val z = p.find ?: return null; val e = z.getEntry(path) ?: return null; return synchronized(z) { z.getInputStream(e).use { it.readBytes() } } }
    /** A search file. With several areas on the phone, lists that cover them all are joined. */
    fun data(path: String): ByteArray? {
        val names = path.startsWith("names/"); if (!names && path != "index.json") return all.firstNotNullOfOrNull { one(it, path) }
        val got = all.mapNotNull { one(it, path) }; if (got.size < 2) return got.firstOrNull()
        if (names) { val seen = HashSet<String>(); val o = JSONArray(); for (b in got) { val a = JSONArray(String(b)); for (i in 0 until a.length()) { val r = a.getJSONArray(i); if (seen.add(r.toString())) o.put(r) } }; return o.toString().toByteArray() }
        val js = got.map { JSONObject(String(it)) }; val o = JSONObject().put("made", js.maxOf { it.getString("made") }).put("places", js[0].getInt("places")); fun list(a: JSONArray) = List(a.length()) { a.get(it) }
        for (k in listOf("cells", "names", "wide")) o.put(k, JSONArray(js.flatMap { list(it.getJSONArray(k)) }.toSortedSet(compareBy { it.toString() })))
        val more = sortedMapOf<String, MutableSet<Any>>(); for (j in js) { val m = j.getJSONObject("more"); for (y in m.keys()) more.getOrPut(y) { linkedSetOf() }.addAll(list(m.getJSONArray(y))) }
        return o.put("more", JSONObject(more.mapValues { JSONArray(it.value) })).toString().toByteArray()
    }

    /** [info] is one entry of packs.json: id, made, rings, and files with url, size and sha. */
    fun start(info: JSONObject, wifiOnly: Boolean) {
        val id = info.getString("id"); require(id.matches(Regex("[a-z0-9-]+"))); cancel(id); failed.remove(id)
        val tmp = File(base, "$id.new").apply { deleteRecursively(); mkdirs() }; val ids = JSONObject(); val fs = info.getJSONArray("files")
        for (i in 0 until fs.length()) { val f = fs.getJSONObject(i); val url = f.getString("url"); require(url.startsWith(FROM)); val name = f.getString("name"); require(name in NAMES)
            ids.put(name, dl.enqueue(DownloadManager.Request(Uri.parse(url)).setTitle("farstone: " + info.getString("name")).setAllowedOverMetered(!wifiOnly).setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE).setDestinationUri(Uri.fromFile(File(tmp, name))))) }
        prefs.edit().putString(id, JSONObject().put("info", info).put("ids", ids).toString()).apply()
    }
    fun cancel(id: String) { prefs.getString(id, null)?.let { j -> val ids = JSONObject(j).getJSONObject("ids"); ids.keys().forEach { dl.remove(ids.getLong(it)) } }; prefs.edit().remove(id).apply(); File(base, "$id.new").deleteRecursively() }
    fun delete(id: String) { all.find { it.id == id }?.let { p -> all = all - p; Router.forget(p); p.close(); p.dir.deleteRecursively() } }

    @Volatile private var seen: JSONObject? = null; private var looking: Future<JSONObject>? = null
    /** [state], but never keeps the page waiting for long: Android's download service can be slow to answer. */
    @Synchronized fun glance(): String {
        val f = looking ?: Farstone.look.submit(Callable { state() }).also { looking = it }
        try { seen = f.get(700, TimeUnit.MILLISECONDS); looking = null } catch (_: TimeoutException) { return JSONObject((seen ?: JSONObject().put("have", JSONArray()).put("busy", JSONArray()).put("failed", JSONObject()).put("free", base.usableSpace)).toString()).put("slow", true).toString() } catch (_: Exception) { looking = null }
        return (seen ?: JSONObject()).toString()
    }
    /** What is here and what is on its way. Finished downloads are checked and moved into place as a side effect. */
    fun state(): JSONObject {
        val busy = JSONArray()
        for ((id, v) in prefs.all) { val j = JSONObject(v as String); val info = j.getJSONObject("info"); val ids = j.getJSONObject("ids"); val fs = info.getJSONArray("files"); var done = 0L; var total = 0L; var ok = 0; var bad = false; var wait = false
            for (i in 0 until fs.length()) { val f = fs.getJSONObject(i); total += f.getLong("size"); dl.query(DownloadManager.Query().setFilterById(ids.getLong(f.getString("name")))).use { q ->
                if (!q.moveToFirst()) { bad = true; return@use }
                val st = q.getInt(q.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS)); done += q.getLong(q.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)).coerceAtLeast(0)
                when (st) { DownloadManager.STATUS_SUCCESSFUL -> ok++; DownloadManager.STATUS_FAILED -> bad = true; DownloadManager.STATUS_PAUSED, DownloadManager.STATUS_PENDING -> wait = true } } }
            if (bad) { cancel(id); failed[id] = "download"; continue }
            if (ok == fs.length() && checking.add(id)) Farstone.work.execute { try { finish(id, info) } finally { checking.remove(id) } }
            busy.put(JSONObject().put("id", id).put("name", info.getString("name")).put("done", done).put("total", total).put("check", ok == fs.length()).put("wait", wait)) }
        val have = JSONArray(); all.forEach { p -> have.put(JSONObject().put("id", p.id).put("name", p.info.getString("name")).put("made", p.info.getString("made")).put("bytes", p.dir.listFiles().orEmpty().sumOf { it.length() })) }
        return JSONObject().put("have", have).put("busy", busy).put("failed", JSONObject(failed as Map<*, *>)).put("free", base.usableSpace)
    }
    private fun finish(id: String, info: JSONObject) {
        val tmp = File(base, "$id.new"); val fs = info.getJSONArray("files")
        for (i in 0 until fs.length()) { val f = fs.getJSONObject(i); if (sha(File(tmp, f.getString("name"))) != f.getString("sha")) { cancel(id); failed[id] = "check"; return } }
        // the roads arrive packed; the routing engine needs them plain
        try { val z = File(tmp, "route.tar.gz"); GZIPInputStream(z.inputStream().buffered(1 shl 16), 1 shl 16).use { i -> File(tmp, "route.tar").outputStream().use { i.copyTo(it, 1 shl 18) } }; z.delete() } catch (e: Exception) { cancel(id); failed[id] = "space"; return }
        File(tmp, "pack.json").writeText(info.toString()); delete(id); val to = File(base, id); to.deleteRecursively()
        if (tmp.renameTo(to)) { prefs.edit().remove(id).apply(); load() } else { cancel(id); failed[id] = "space" }
    }
    private fun sha(f: File): String { val d = MessageDigest.getInstance("SHA-256"); f.inputStream().use { s -> val b = ByteArray(1 shl 16); while (true) { val n = s.read(b); if (n < 0) break; d.update(b, 0, n) } }; return d.digest().joinToString("") { "%02x".format(it) } }

    companion object { const val FROM = BuildConfig.AREAS; val NAMES = setOf("map.pmtiles", "route.tar.gz", "find.zip") }
}
