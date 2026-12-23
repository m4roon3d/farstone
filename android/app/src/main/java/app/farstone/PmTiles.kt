package app.farstone

import java.io.ByteArrayInputStream
import java.io.File
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.zip.GZIPInputStream

/** Reads map tiles out of one PMTiles v3 archive. */
class PmTiles(file: File) : AutoCloseable {
    private class Dir(val id: LongArray, val run: LongArray, val len: LongArray, val off: LongArray)
    private val f = RandomAccessFile(file, "r")
    private val leafAt: Long; private val dataAt: Long; private val packed: Boolean; private val root: Dir
    val minZoom: Int; val maxZoom: Int
    private val leaves = object : LinkedHashMap<Long, Dir>(16, .75f, true) { override fun removeEldestEntry(e: MutableMap.MutableEntry<Long, Dir>?) = size > 48 }

    init {
        val h = ByteBuffer.wrap(read(0, 127)).order(ByteOrder.LITTLE_ENDIAN)
        require(h.get(0) == 'P'.code.toByte() && h.get(1) == 'M'.code.toByte() && h.get(7).toInt() == 3) { "not a PMTiles v3 file" }
        leafAt = h.getLong(40); dataAt = h.getLong(56)
        require(h.get(97).toInt() == 2) { "directories must be gzip" }
        packed = h.get(98).toInt() == 2; minZoom = h.get(100).toInt(); maxZoom = h.get(101).toInt()
        root = dir(h.getLong(8), h.getLong(16))
    }
    @Synchronized private fun read(at: Long, n: Int): ByteArray { val b = ByteArray(n); f.seek(at); f.readFully(b); return b }
    private fun gunzip(b: ByteArray) = GZIPInputStream(ByteArrayInputStream(b)).use { it.readBytes() }
    private fun dir(at: Long, n: Long): Dir {
        val b = gunzip(read(at, n.toInt())); var i = 0
        fun v(): Long { var r = 0L; var s = 0; while (true) { val x = b[i++].toInt(); r = r or ((x and 127).toLong() shl s); if (x and 128 == 0) return r; s += 7 } }
        val c = v().toInt(); val id = LongArray(c); var p = 0L
        for (k in 0 until c) { p += v(); id[k] = p }
        val run = LongArray(c) { v() }; val len = LongArray(c) { v() }; val off = LongArray(c)
        for (k in 0 until c) { val o = v(); off[k] = if (o == 0L && k > 0) off[k - 1] + len[k - 1] else o - 1 }
        return Dir(id, run, len, off)
    }
    /** The tile as plain protobuf, or null when this archive doesn't have it. */
    fun tile(z: Int, x: Int, y: Int): ByteArray? {
        if (z < minZoom || z > maxZoom) return null
        val id = tileId(z, x, y); var d = root
        repeat(4) {
            var a = 0; var b = d.id.size - 1; var k = -1
            while (a <= b) { val m = (a + b) ushr 1; if (d.id[m] <= id) { k = m; a = m + 1 } else b = m - 1 }
            if (k < 0) return null
            if (d.run[k] == 0L) { val o = d.off[k]; val n = d.len[k]; d = synchronized(leaves) { leaves[o] } ?: dir(leafAt + o, n).also { synchronized(leaves) { leaves[o] = it } } }
            else { if (id >= d.id[k] + d.run[k]) return null; val t = read(dataAt + d.off[k], d.len[k].toInt()); return if (packed) gunzip(t) else t }
        }
        return null
    }
    override fun close() = f.close()

    companion object {
        /** Position along the Hilbert curve, after all the tiles of lower zooms. */
        fun tileId(z: Int, x0: Int, y0: Int): Long {
            var x = x0; var y = y0; var d = 0L; var s = (1 shl z) / 2
            while (s > 0) {
                val rx = if (x and s > 0) 1 else 0; val ry = if (y and s > 0) 1 else 0
                d += s.toLong() * s * ((3 * rx) xor ry)
                if (ry == 0) { if (rx == 1) { x = s - 1 - (x and (s - 1)); y = s - 1 - (y and (s - 1)) } else { x = x and (s - 1); y = y and (s - 1) }; val t = x; x = y; y = t } else { x = x and (s - 1); y = y and (s - 1) }
                s = s shr 1
            }
            return ((1L shl (2 * z)) - 1) / 3 + d
        }
    }
}
