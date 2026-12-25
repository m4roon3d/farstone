package app.farstone;

import java.util.Map;

/** Follows one route: where the phone is along it, whether it has left it, and what to say next.
 *  Plain Java with nothing from Android in it, so tests/track can run it on any computer. The words come from 3w-talk.js, and the timing of calls must match it. */
public final class Track {
    public static final int FINE = 0, LEFT = 1, SPARE = 2, DOUBT = 3, MAYBE = 4;
    static final double R = Math.PI / 180, M = 111195;
    public final double[] lon, lat, cum; public final double len;
    /* turns: how far along, Valhalla's type, roundabout exit, road name, whether it is a stop on the way, seconds until the next one */
    public final double[] md; public double[] mt; public final int[] type, exit; public final String[] street; public final boolean[] stop; public final String[] fly; private final int[] said;
    public double d; public int k = 1; public boolean walk;
    /** The way on if the next turn is missed, worked out before it. It starts where that turn is. */
    public Track spare; public int spareFor = -1;
    public double score, lastOff; private double pLon = Double.NaN, pLat, gc = Double.NaN; private int past;
    private int beside, side; private double besideFrom, besideSum; private long doubted;

    public Track(double[] lon, double[] lat, double[] md, double[] mt, int[] type, int[] exit, String[] street, boolean[] stop) {
        this.lon = lon; this.lat = lat; this.md = md; this.mt = mt; this.type = type; this.exit = exit; this.street = street; this.stop = stop; fly = new String[type.length]; said = new int[type.length];
        cum = new double[lon.length]; for (int i = 1; i < lon.length; i++) cum[i] = cum[i - 1] + far(lon[i - 1], lat[i - 1], lon[i], lat[i]); len = cum[cum.length - 1];
    }
    public static double far(double a, double b, double c, double e) { double k = Math.cos((b + e) / 2 * R); return Math.hypot((c - a) * k, e - b) * M; }
    static double brg(double a, double b, double c, double e) { return (Math.toDegrees(Math.atan2((c - a) * Math.cos((b + e) / 2 * R), e - b)) + 360) % 360; }
    public static double turn(double a, double b) { return ((b - a + 540) % 360 + 360) % 360 - 180; }
    int idx(double x) { int a = 0, b = cum.length - 1; while (a < b - 1) { int m = (a + b) >> 1; if (cum[m] <= x) a = m; else b = m; } return a; }
    public double[] at(double x) { x = Math.max(0, Math.min(len, x)); int i = idx(x), j = Math.min(i + 1, lon.length - 1); double s = cum[j] - cum[i], f = s > 0 ? (x - cum[i]) / s : 0; return new double[]{lon[i] + (lon[j] - lon[i]) * f, lat[i] + (lat[j] - lat[i]) * f}; }
    public double headAt(double x) { double[] a = at(Math.max(0, x - 4)), b = at(Math.min(len, x + 14)); return brg(a[0], a[1], b[0], b[1]); }

    /** [metres off the line, metres along it, which side: 1 right, -1 left] */
    public double[] snap(double x, double y, double from, double to, double h) {
        double best = 1e9, off = 1e9, along = 0, sd = 0, c = Math.cos(y * R);
        for (int i = idx(Math.max(0, from)); i < lon.length - 1 && cum[i] <= to; i++) {
            double vx = (lon[i + 1] - lon[i]) * c, vy = lat[i + 1] - lat[i], wx = (x - lon[i]) * c, wy = y - lat[i], l = vx * vx + vy * vy, t = l > 0 ? Math.max(0, Math.min(1, (vx * wx + vy * wy) / l)) : 0, ex = wx - t * vx, ey = wy - t * vy, o = Math.sqrt(ex * ex + ey * ey) * M;
            if (o < best) { double e = !Double.isNaN(h) && Math.abs(turn(h, brg(lon[i], lat[i], lon[i + 1], lat[i + 1]))) > 100 ? o + 30 : o; if (e < best) { best = e; off = o; along = cum[i] + t * (cum[i + 1] - cum[i]); sd = vx * wy - vy * wx > 0 ? -1 : 1; } }
        }
        return new double[]{off, along, sd};
    }

    /** One position. v is metres a second, h the direction of travel, or NaN when the phone doesn't know. */
    public int fix(double x, double y, double acc, double v, double h, long ms) {
        double moved = Double.isNaN(pLon) ? 0 : far(pLon, pLat, x, y); if (moved > 4) gc = brg(pLon, pLat, x, y); pLon = x; pLat = y;
        double hd = v > 2.2 ? Double.isNaN(h) ? gc : h : Double.NaN; double[] s = snap(x, y, d - 150, d + Math.max(700, v * 40), hd);
        double off = s[0], bend = !Double.isNaN(hd) && s[1] < len - 30 ? Math.abs(turn(hd, headAt(s[1]))) : 0, grow = off - lastOff; lastOff = off; boolean poor = acc > 11; double lim = poor ? Math.max(30, Math.min(80, acc * 2)) : Math.max(22, acc * 2.2);
        /* Straight on where the route turned: the way on is ready, so two looks are enough */
        if (spare != null && v > 2.5 && spareFor < md.length && s[1] > md[spareFor] - 25 && s[1] < md[spareFor] + 40 && off > Math.max(9, acc * .7) && grow > 1.5 && bend > 40) {
            double[] q = spare.snap(x, y, 0, 250, hd); if (q[0] < Math.min(12, off * .6) && Math.abs(turn(hd, spare.headAt(q[1]))) < 35) { if (++past >= 2) { spare.d = q[1]; return SPARE; } } else past = 0;
        } else past = 0;
        /* pointing away from the route counts for more than being a little off it, which may only be a poor fix */
        double still = walk ? .5 : 1.2, p = v < still ? 0 : off >= lim ? bend > 45 ? 2 : off > lim * 2 ? 2 : grow > 2 ? 1.5 : 1 : bend > 45 && v > 2.5 && off > Math.max(11, acc * (poor ? 1.3 : 1.1)) ? grow > 2 ? 1.5 : 1 : bend > 135 && v > 3 ? 1 : 0; boolean fresh = score < 1.5;
        if (p > 0) { score += p; if (score >= (off < 16 ? 5 : poor ? 4.5 : 3)) return LEFT; } else if (v >= still) score = Math.max(0, score - 2);
        if (fresh && score >= 1.5) { if (off < lim) d = s[1]; return MAYBE; } // worth asking for a way on already, in case this is a turn missed
        if (off >= lim) return FINE;
        d = s[1]; while (k < md.length - 1 && md[k] <= d + 3) k++;
        /* a steady distance to one side, with good reception, may be the service road next to a main road */
        if (off > 11 && acc <= 9 && bend < 25 && v > 3 && (beside == 0 || s[2] == side)) { if (beside++ == 0) { side = (int) s[2]; besideFrom = d; besideSum = 0; } besideSum += off; if (beside >= 10 && d - besideFrom > 90 && Math.abs(besideSum / beside - off) < 5 && ms - doubted > 40000) { doubted = ms; beside = 0; return DOUBT; } } else beside = 0;
        return FINE;
    }
    /** Seconds left. */
    public double left() { double t = 0; for (int i = 0; i < md.length; i++) { double b = i + 1 < md.length ? md[i + 1] : len, a = md[i]; if (d < a) t += mt[i]; else if (d < b) t += mt[i] * (b - d) / Math.max(1, b - a); } return t; }

    /* ---------- What to say. The same rules as Talk in 3w-talk.js ---------- */
    static boolean quiet(int t) { return t <= 3 || t == 7 || t == 8 || t == 17 || t == 22 || t == 27; }
    static boolean end(int t) { return t >= 4 && t <= 6; }
    static boolean hard(int t) { return t == 12 || t == 13 || t >= 18 && t <= 21 || t == 23 || t == 24 || t == 26; }
    public double lead(double v) { return Math.max(walk ? 25 : 55, Math.min(260, v * 8)); }
    public int next(int i) { while (i < type.length && quiet(type[i])) i++; return i < type.length ? i : -1; }
    static String low(Map<String, String> w, String t) { return "1".equals(w.get("low")) && t.length() > 1 && t.charAt(0) >= 'A' && t.charAt(0) <= 'Z' && (t.charAt(1) == ' ' || t.charAt(1) >= 'a' && t.charAt(1) <= 'z') ? Character.toLowerCase(t.charAt(0)) + t.substring(1) : t; }
    static String fill(String p, String a, String b) { return p.replace("{0}", "\1").replace("{1}", "\2").replace("\1", a).replace("\2", b); }
    static String or(Map<String, String> w, String k, String z) { String s = w.get(k); return s == null ? z : s; }
    public String words(Map<String, String> w, int i, boolean named) {
        int t = type[i]; String x = or(w, t == 26 ? "26:" + Math.max(1, exit[i]) : String.valueOf(t), or(w, "8", ""));
        if (fly[i] != null) return "1".equals(w.get("low")) ? x + ", " + low(w, fly[i]) : x + ". " + fly[i];
        String s = street[i]; return !named || s == null || s.isEmpty() || t == 12 || t == 13 ? x : fill(or(w, t == 23 || t == 24 ? "along" : "to", "{1}"), s, x);
    }
    static String num(double x) { String s = String.format(java.util.Locale.US, "%.1f", x); return s.endsWith(".0") ? s.substring(0, s.length() - 2) : s; }
    static String dist(Map<String, String> w, double x) { return x >= 950 ? num(x / 1000) + " " + or(w, "km", "km") : Math.max(50, x >= 450 ? Math.round(x / 100) * 100 : Math.round(x / 50) * 50) + " " + or(w, "m", "m"); }
    /** Something to say now, or null. */
    public String call(Map<String, String> w, double v) {
        String mode = or(w, "mode", "short"); if (mode.equals("off") || mode.equals("alerts")) return null; int i = next(k); if (i < 0 || said[i] > 1) return null; boolean full = mode.equals("full"); double to = Math.max(0, md[i] - d);
        if (end(type[i])) { if (stop[i] ? to < 45 : full && to < Math.max(60, v * 7)) { said[i] = 2; return or(w, stop[i] ? "stop" : "soon", null); } return null; }
        if (to < (full ? Math.max(30, v * 5) : lead(v))) { said[i] = 2; int j = next(i + 1); boolean two = j > 0 && !end(type[j]) && md[j] - md[i] < Math.max(60, Math.min(160, v * 7)); if (two) said[j] = 2; return two ? fill(or(w, "join", "{0}. {1}"), words(w, i, false), low(w, words(w, j, true))) : words(w, i, true); }
        double early = full ? v > 18 ? 900 : 350 : v > 17 || hard(type[i]) && v > 11 ? Math.min(900, v * 32) : 0;
        if (to < early && to > lead(v) * 2 && said[i] == 0) { said[i] = 1; return fill(or(w, "in", "{0} {1}"), dist(w, to), low(w, words(w, i, true))); }
        return null;
    }
    /** What comes first, when setting off or after a new way was found. */
    public String start(Map<String, String> w, boolean fresh) {
        String mode = or(w, "mode", "short"), nw = or(w, "new", "New way"); if (mode.equals("off")) return null; if (mode.equals("alerts")) return fresh ? nw : null;
        int i = next(1); if (i < 0 || end(type[i])) return fresh ? nw : null; double to = md[i] - d; boolean near = to < 140; if (near) said[i] = 2; String t = near ? words(w, i, true) : fill(or(w, "in", "{0} {1}"), dist(w, to), low(w, words(w, i, true))); return (fresh ? nw + ". " : "") + t;
    }
    /** Carries over what was already said when the same route comes again with better times. */
    public void keep(Track o) { d = o.d; k = o.k; spare = o.spare; spareFor = o.spareFor; score = o.score; lastOff = o.lastOff; System.arraycopy(o.said, 0, said, 0, Math.min(said.length, o.said.length)); }
}
