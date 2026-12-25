package app.farstone

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import java.io.ByteArrayInputStream
import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

/** Answers the page's requests from the app and from offline areas first, and lets the rest go to the network. */
class Web(private val c: Context, private val packs: () -> Packs) {
    private val tile = Regex("/planet/[^/]+/(\\d+)/(\\d+)/(\\d+)\\.pbf")
    private val keep = File(c.filesDir, "keep").apply { mkdirs() }
    private val assets: Set<String> by lazy { c.assets.open("list.txt").bufferedReader().use { it.readLines().toSet() } }

    fun online(): Boolean { val m = c.getSystemService(ConnectivityManager::class.java); return m.getNetworkCapabilities(m.activeNetwork ?: return false)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true }

    fun answer(r: WebResourceRequest): WebResourceResponse? {
        if (r.method != "GET") return null
        val u = r.url; val path = u.path.orEmpty()
        return when (u.host) {
            HOME.host -> if (!path.startsWith("/farstone/")) null else { val p = path.removePrefix("/farstone/").ifEmpty { "index.html" }; if (p.startsWith("data/")) data(p.removePrefix("data/")) else asset("site/$p") }
            "tiles.openfreemap.org" -> when {
                path == "/planet" -> planet()
                path.startsWith("/fonts/") -> asset("fonts/" + path.removePrefix("/fonts/")) ?: if (online()) null else gone()
                else -> tile.matchEntire(path)?.destructured?.let { (z, x, y) -> packs().tile(z.toInt(), x.toInt(), y.toInt())?.let { ok("application/x-protobuf", ByteArrayInputStream(it)) } }
            }
            "cdn.jsdelivr.net" -> asset("engine/" + path.substringAfterLast('/'))
            "fonts.googleapis.com" -> asset("type/" + u.getQueryParameter("family").orEmpty().substringBefore(':').lowercase().replace(' ', '-') + ".css")
            "fonts.gstatic.com" -> asset("type/" + path.substringAfterLast('/'))
            else -> null
        }
    }
    private fun asset(p: String): WebResourceResponse? = if (p in assets) ok(mime(p), c.assets.open(p)) else null
    private fun ok(type: String, s: InputStream) = WebResourceResponse(type, if (type.startsWith("text") || type.endsWith("json")) "utf-8" else null, 200, "OK", mapOf("Access-Control-Allow-Origin" to "*", "Cache-Control" to "no-store"), s)
    private fun gone() = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", mapOf("Access-Control-Allow-Origin" to "*"), ByteArrayInputStream(ByteArray(0)))
    private fun mime(p: String) = when (p.substringAfterLast('.')) { "html" -> "text/html"; "js", "mjs" -> "text/javascript"; "css" -> "text/css"; "json", "webmanifest" -> "application/json"; "png" -> "image/png"; "woff2" -> "font/woff2"; else -> "application/octet-stream" }

    /** Search files: from a downloaded area, then the network, then the last copy seen. */
    private fun data(p: String): WebResourceResponse? {
        if (!p.matches(Regex("[A-Za-z0-9_/.-]+")) || ".." in p) return gone()
        if (p == "metro.json") return asset("site/data/metro.json")
        if (p == "index.json") return (fresh(HOME.toString() + "data/index.json", "index.json") ?: packs().data(p))?.let { ok("application/json", ByteArrayInputStream(it)) } ?: gone()
        if (p.startsWith("rush/")) return fresh(HOME.toString() + "data/$p", p.replace('/', '-'))?.let { ok("application/json", ByteArrayInputStream(it)) } ?: gone()
        packs().data(p)?.let { if (!p.startsWith("names/") || !online()) return ok("application/json", ByteArrayInputStream(it)) }
        return if (online()) null else gone()
    }
    /** Which set of map tiles is current. Offline areas answer whatever it says. */
    private fun planet() = ok("application/json", ByteArrayInputStream(fresh("https://tiles.openfreemap.org/planet", "planet.json") ?: """{"tilejson":"3.0.0","tiles":["https://tiles.openfreemap.org/planet/offline/{z}/{x}/{y}.pbf"],"minzoom":0,"maxzoom":14,"attribution":"OpenFreeMap © OpenMapTiles © OpenStreetMap"}""".toByteArray()))
    private fun fresh(url: String, name: String): ByteArray? {
        val f = File(keep, name); if (f.exists() && System.currentTimeMillis() - f.lastModified() < 6 * 3600_000L) return f.readBytes()
        if (online()) try { val b = get(url, 4000); File(keep, "$name.t").apply { writeBytes(b); renameTo(f) }; return b } catch (_: Exception) {}
        return if (f.exists()) f.readBytes() else null
    }

    companion object {
        val HOME: Uri = Uri.parse("https://m4roon3d.github.io/farstone/")
        fun get(url: String, ms: Int): ByteArray { val h = URL(url).openConnection() as HttpURLConnection; h.connectTimeout = ms; h.readTimeout = ms; try { if (h.responseCode != 200) throw java.io.IOException("http ${h.responseCode}"); return h.inputStream.use { it.readBytes() } } finally { h.disconnect() } }
    }
}
