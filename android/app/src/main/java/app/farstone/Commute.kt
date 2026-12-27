package app.farstone

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.text.format.DateFormat
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import java.util.Calendar
import java.util.Date
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.roundToInt

/** The commute widget: how long home to work and back takes now, and when to leave to be there in time.
 *  The page hands over a table of times for every half hour (3z-glance.js), so the widget needs no network, no location and no page. */
class Commute : AppWidgetProvider() {
    override fun onUpdate(c: Context, m: AppWidgetManager, ids: IntArray) = draw(c)
    override fun onReceive(c: Context, i: Intent) { super.onReceive(c, i); if (i.action == TICK) draw(c) }

    companion object {
        private const val TICK = "app.farstone.COMMUTE"
        private fun store(c: Context) = c.getSharedPreferences("glance", Context.MODE_PRIVATE)
        fun keep(c: Context, json: String) { store(c).edit().putString("j", json).apply(); draw(c) }

        /** Seconds the drive takes when leaving at t, from the half-hour table, or the router's own time when the table is old. */
        private fun takes(r: JSONObject, t: Long, fresh: Boolean): Double {
            if (!fresh) return r.optDouble("base", 0.0)
            val k = Calendar.getInstance().apply { timeInMillis = t }; val we = k.get(Calendar.DAY_OF_WEEK).let { it == Calendar.SATURDAY || it == Calendar.SUNDAY }
            val a = r.optJSONArray(if (we) "we" else "wk") ?: return r.optDouble("base", 0.0); if (a.length() < 48) return r.optDouble("base", 0.0)
            val x = (k.get(Calendar.HOUR_OF_DAY) * 60 + k.get(Calendar.MINUTE)) / 30.0; val i = floor(x).toInt() % 48; val f = x - floor(x)
            return a.getDouble(i) * (1 - f) + a.getDouble((i + 1) % 48) * f
        }
        /** When to leave to arrive by hh:mm today, or tomorrow once today's time has gone: [leave, arrive], as in leaveBy() in 3h-trip.js. */
        private fun leave(r: JSONObject, by: String, now: Long, fresh: Boolean): LongArray? {
            val p = by.split(':'); if (p.size != 2) return null; val h = p[0].toIntOrNull() ?: return null; val m = p[1].toIntOrNull() ?: return null
            val a = Calendar.getInstance().apply { timeInMillis = now; set(Calendar.HOUR_OF_DAY, h); set(Calendar.MINUTE, m); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0) }
            if (a.timeInMillis < now + takes(r, now, fresh) * 500) a.add(Calendar.DATE, 1)
            var s = takes(r, a.timeInMillis - (takes(r, now, fresh) * 1000).toLong(), fresh); s = takes(r, a.timeInMillis - (s * 1000).toLong(), fresh)
            val spare = max(180.0, s * .1); val t = floor((a.timeInMillis - (s + spare) * 1000) / 3e5).toLong() * 300_000L
            return longArrayOf(t, a.timeInMillis)
        }
        private fun mins(s: Double, w: JSONObject): String { val m = max(1, (s / 60).roundToInt()); return if (m >= 60) "${m / 60} ${w.optString("h", "h")} ${m % 60} ${w.optString("min", "min")}" else "$m ${w.optString("min", "min")}" }

        fun draw(c: Context) {
            val wm = AppWidgetManager.getInstance(c); val ids = wm.getAppWidgetIds(ComponentName(c, Commute::class.java)); if (ids.isEmpty()) return
            val j = runCatching { JSONObject(store(c).getString("j", null) ?: "{}") }.getOrDefault(JSONObject()); val w = j.optJSONObject("w") ?: JSONObject()
            val rows = j.optJSONArray("rows"); val by = j.optJSONObject("by") ?: JSONObject(); val now = System.currentTimeMillis(); val fresh = now - j.optLong("at") < 10 * 86_400_000L
            val v = RemoteViews(c.packageName, R.layout.commute); var next = now + 30 * 60_000L
            val slots = listOf(Triple(R.id.row1, R.id.name1, R.id.sub1) to Pair(R.id.time1, R.id.icon1), Triple(R.id.row2, R.id.name2, R.id.sub2) to Pair(R.id.time2, R.id.icon2))
            if (rows == null || rows.length() < 2) {
                v.setViewVisibility(R.id.rows, View.GONE); v.setViewVisibility(R.id.none, View.VISIBLE); v.setTextViewText(R.id.none, w.optString("none", "Add home and work in farstone to see your commute here."))
                v.setOnClickPendingIntent(R.id.none, open(c, "", 0))
            } else {
                v.setViewVisibility(R.id.rows, View.VISIBLE); v.setViewVisibility(R.id.none, View.GONE)
                /* the way you're most likely to go next comes first: to work in the morning, home after two */
                val pm = Calendar.getInstance().get(Calendar.HOUR_OF_DAY) >= 14; val list = (0 until 2).map { rows.getJSONObject(it) }.sortedBy { if ((it.optString("k") == "home") == pm) 0 else 1 }
                list.forEachIndexed { n, r ->
                    val (a, b) = slots[n]; val k = r.optString("k"); val s = takes(r, now, fresh)
                    v.setTextViewText(a.second, w.optString(k, if (k == "work") "To work" else "To home")); v.setTextViewText(b.first, mins(s, w)); v.setImageViewResource(b.second, if (k == "work") R.drawable.s_work else R.drawable.s_home)
                    val t = by.optString(k).takeIf { it.isNotBlank() }?.let { leave(r, it, now, fresh) }; var hot = false
                    val sub = when {
                        t == null -> w.optString("usual", "Usual traffic, not live")
                        t[0] <= now -> { hot = true; w.optString("now", "Leave now") }
                        else -> { val at = DateFormat.getTimeFormat(c).format(Date(t[0])); hot = t[0] - now <= 15 * 60_000L
                            next = minOf(next, if (hot) t[0] else t[0] - 15 * 60_000L)
                            (if (isToday(t[0], now)) w.optString("by", "Leave by {0}") else w.optString("tomorrow", "Leave by {0} tomorrow")).replace("{0}", at) }
                    }
                    v.setTextViewText(a.third, sub); v.setTextColor(a.third, if (hot) 0xFFF9C222.toInt() else 0xCCFFFFFF.toInt())
                    v.setOnClickPendingIntent(a.first, open(c, k, n + 1))
                }
            }
            wm.updateAppWidget(ids, v)
            /* looks again at the next half hour, or a quarter of an hour before it's time to leave */
            val half = (now / 1_800_000L + 1) * 1_800_000L; val at = minOf(next, half) + 5_000L
            runCatching { c.getSystemService(AlarmManager::class.java).set(AlarmManager.RTC, at, PendingIntent.getBroadcast(c, 0, Intent(c, Commute::class.java).setAction(TICK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)) }
        }
        private fun isToday(t: Long, now: Long): Boolean { val a = Calendar.getInstance().apply { timeInMillis = t }; val b = Calendar.getInstance().apply { timeInMillis = now }; return a.get(Calendar.DAY_OF_YEAR) == b.get(Calendar.DAY_OF_YEAR) && a.get(Calendar.YEAR) == b.get(Calendar.YEAR) }
        /** Directions to home or work, as the long-press shortcuts open them. */
        private fun open(c: Context, k: String, n: Int) = PendingIntent.getActivity(c, 40 + n, Intent(Intent.ACTION_VIEW, Uri.parse(Web.HOME.toString() + if (k.isEmpty()) "" else "#g=$k"), c, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
}
