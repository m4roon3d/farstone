package app.farstone

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

/** The next turn as a picture for the lock screen, the same shapes as the app's own arrows. "90" is an angle, "r2" a roundabout exit, "end" the destination. */
object Arrow {
    private var was = ""; private var pic: Bitmap? = null; private var was2 = ""; private var pic2: Bitmap? = null
    @Synchronized fun of(k: String): Bitmap { pic?.let { if (k == was) return it }; return draw(k, true).also { was = k; pic = it } }
    /** White on nothing, for the car's screen, which draws its own background. */
    @Synchronized fun bare(k: String): Bitmap { pic2?.let { if (k == was2) return it }; return draw(k, false).also { was2 = k; pic2 = it } }
    private fun draw(k: String, back: Boolean): Bitmap {
        val b = Bitmap.createBitmap(192, 192, Bitmap.Config.ARGB_8888); val c = Canvas(b); val p = Paint(Paint.ANTI_ALIAS_FLAG)
        if (back) { p.color = 0xFF1D1B6E.toInt(); c.drawRoundRect(0f, 0f, 192f, 192f, 52f, 52f, p) }
        c.translate(24f, 24f); c.scale(3f, 3f); p.color = Color.WHITE; p.style = Paint.Style.STROKE; p.strokeWidth = 5f; p.strokeCap = Paint.Cap.ROUND; p.strokeJoin = Paint.Join.ROUND
        val w = Path()
        when {
            k == "end" -> { p.style = Paint.Style.FILL; w.moveTo(11f, 43f); w.lineTo(11f, 19f); w.arcTo(11f, 6f, 37f, 32f, 180f, 180f, false); w.lineTo(37f, 43f); w.close(); c.drawPath(w, p); p.color = 0xFFF9C222.toInt(); w.reset(); w.moveTo(11f, 21f); w.lineTo(11f, 19f); w.arcTo(11f, 6f, 37f, 32f, 180f, 180f, false); w.lineTo(37f, 21f); w.close(); c.drawPath(w, p) }
            k.startsWith("r") -> { c.drawCircle(24f, 22f, 11f, p); w.moveTo(24f, 45f); w.lineTo(24f, 33f); w.moveTo(32f, 14f); w.lineTo(40f, 6f); w.moveTo(32f, 5f); w.lineTo(41f, 5f); w.lineTo(41f, 14f); c.drawPath(w, p); p.style = Paint.Style.FILL; p.textSize = 16f; p.isFakeBoldText = true; p.textAlign = Paint.Align.CENTER; c.drawText(k.drop(1), 24f, 27.5f, p) }
            else -> { val a = k.toIntOrNull() ?: 0
                if (abs(a) == 180) { val s = if (a > 0) 1f else -1f; w.moveTo(24 - 10 * s, 42f); w.lineTo(24 - 10 * s, 18f); w.arcTo(14f, 8f, 34f, 28f, if (s > 0) 180f else 0f, if (s > 0) 180f else -180f, false); w.lineTo(24 + 10 * s, 32f); w.moveTo(24 + 3 * s, 26f); w.lineTo(24 + 10 * s, 34f); w.lineTo(24 + 17 * s, 26f) }
                else { val r = Math.toRadians(a.toDouble()); val y0 = if (a != 0) 27.0 else 24.0; val ex = 24 + sin(r) * 17; val ey = y0 - cos(r) * (if (a != 0) 17 else 18); w.moveTo(24f, 43f); w.lineTo(24f, y0.toFloat()); w.lineTo(ex.toFloat(), ey.toFloat())
                    val ax = (ex - sin(r + .75) * 10).toFloat(); val ay = (ey + cos(r + .75) * 10).toFloat(); val bx = (ex - sin(r - .75) * 10).toFloat(); val by = (ey + cos(r - .75) * 10).toFloat()
                    w.moveTo(ax, ay); w.lineTo(ex.toFloat(), ey.toFloat()); w.lineTo(bx, by) }
                c.drawPath(w, p) }
        }
        return b
    }
}
