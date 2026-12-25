/* farstone's small server.
   /v1/box/ID   holds one encrypted blob: synced places, or a live trip. The app holds the key; this never sees it.
   /v1/speeds   anonymous averages of how much slower than expected a stretch of road is, by time of week.
   /v1/area     what people chose to tell everyone about a roughly 25 km square: road trouble, and listings that are wrong.
                Asking for a square is the only thing a reader reveals. A reporter's mark is a hash that differs per square, so reports can't be joined up.
   /v1/traffic  live traffic along a drive, from Ola Maps. This is the one place that sees where a drive starts and ends: it hands them on, answers, and
                stores and logs none of it. It needs the OLA_KEY secret, and stops at a monthly count so it can't cost anything.
   /v1/ask      turns a question in everyday words into a strict wish (ask.js). The question goes to an AI on Cloudflare and is never stored or logged;
                nothing about where or who someone is comes with it. It stops at a daily count, inside Cloudflare's free allowance. */
import { DurableObject } from 'cloudflare:workers';
import { clean, messages, read } from './ask.js';

const ORIGINS = [/^https:\/\/m4roon3d\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const ID = /^[a-f0-9]{32}$/, OWNER = /^[a-f0-9]{64}$/, KEY = /^[a-z]:-?\d{1,6}:-?\d{1,6}:[0-7]:[0-9a-f]{1,2}$/;
const LIFE = { sync: 400 * 864e5, trip: 12 * 36e5 }, MOST = { sync: 400_000, trip: 4_000 };
/* road trouble: how long a report lasts without anyone confirming it (minutes), and how close two must be to be the same one (metres) */
const ROAD = { pothole: [60 * 1440, 35], water: [480, 150], closed: [1440, 80], police: [120, 150], crash: [150, 150], jam: [60, 300] };
/* Ola Maps gives 100,000 answers a month for nothing */
const TRAFFIC = { month: 90000, day: 6000 };
/* about 11 of Cloudflare's 10,000 free units a question. The second model answers when the first can't */
const ASK = { day: 850, models: ['@cf/google/gemma-4-26b-a4b-it', '@cf/qwen/qwen3.8-27b'], ms: 9000 }, NOW = /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day \d{2}:\d{2}$/;
const inIndia = (la, lo) => typeof la === 'number' && typeof lo === 'number' && la > 6 && la < 37.5 && lo > 68 && lo < 97.5;
const SQ = /^-?\d{1,3}_-?\d{1,3}$/, WHO = /^[a-f0-9]{32}$/, PLACE = /^-?\d{1,2}\.\d{4},-?\d{1,3}\.\d{4},[a-f0-9]{8}$/, WRONG = ['closed', 'gone', 'dup', 'kind', 'ok'];
const square = (lat, lon) => Math.floor(lat / .25) + '_' + Math.floor(lon / .25), onEarth = (la, lo) => typeof la === 'number' && typeof lo === 'number' && Math.abs(la) <= 85 && Math.abs(lo) <= 180;
const say = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') || '', ok = ORIGINS.some(r => r.test(origin));
    const cors = r => { const h = new Headers(r.headers); if (ok) h.set('access-control-allow-origin', origin); h.set('vary', 'origin'); return new Response(r.body, { status: r.status, headers: h }); };
    if (req.method === 'OPTIONS') return cors(new Response(null, { status: 204, headers: { 'access-control-allow-methods': 'GET,PUT,POST,DELETE', 'access-control-allow-headers': 'content-type,x-owner', 'access-control-max-age': '86400' } }));
    if (!ok) return say({ error: 'origin' }, 403);
    if (env.LIMIT) { const { success } = await env.LIMIT.limit({ key: req.headers.get('cf-connecting-ip') || 'x' }); if (!success) return cors(say({ error: 'slow down' }, 429)); }
    try { return cors(await route(req, env)); } catch (e) { console.error(e); return cors(say({ error: 'server' }, 500)); }
  }
};
async function text(req, most) { if (+(req.headers.get('content-length') || 0) > most) return null; const t = await req.text(); return t.length > most ? null : t; }
async function route(req, env) {
  const u = new URL(req.url), m = u.pathname.match(/^\/v1\/box\/([a-f0-9]+)$/);
  if (m && ID.test(m[1])) {
    const box = env.BOX.get(env.BOX.idFromName(m[1])), owner = req.headers.get('x-owner') || '';
    if (req.method === 'GET') { const r = await box.read(); return r ? say(r) : say({ error: 'gone' }, 404); }
    if (!OWNER.test(owner)) return say({ error: 'owner' }, 403);
    if (req.method === 'DELETE') return say({ ok: await box.drop(owner) });
    if (req.method === 'PUT') {
      const kind = u.searchParams.get('kind') === 'trip' ? 'trip' : 'sync', raw = await text(req, MOST[kind] + 200); if (raw === null) return say({ error: 'too big' }, 413);
      let b; try { b = JSON.parse(raw); } catch { return say({ error: 'json' }, 400); }
      if (typeof b?.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(b.data) || !Number.isInteger(b.base)) return say({ error: 'shape' }, 400);
      const r = await box.write(kind, owner, b.data, b.base); return say(r.body, r.status);
    }
  }
  if (u.pathname === '/v1/speeds') {
    if (req.method === 'GET') { const keys = (u.searchParams.get('k') || '').split(',').filter(k => KEY.test(k)).slice(0, 200), out = {}; await Promise.all([...group(keys)].map(async ([g, ks]) => Object.assign(out, await env.SPEEDS.get(env.SPEEDS.idFromName(g)).read(ks)))); return say(out); }
    if (req.method === 'POST') { const raw = await text(req, 20_000); let b; try { b = JSON.parse(raw); } catch {} if (!Array.isArray(b)) return say({ error: 'shape' }, 400);
      const rows = b.slice(0, 200).filter(r => Array.isArray(r) && KEY.test(r[0]) && r[1] >= .3 && r[1] <= 8), by = new Map(rows); await Promise.all([...group([...by.keys()])].map(([g, ks]) => env.SPEEDS.get(env.SPEEDS.idFromName(g)).learn(ks.map(k => [k, by.get(k)])))); return say({ ok: by.size }); }
  }
  const area = sq => env.AREA.get(env.AREA.idFromName(sq));
  if (u.pathname === '/v1/area' && req.method === 'GET') { const sq = [...new Set((u.searchParams.get('s') || '').split(','))].filter(x => SQ.test(x)).slice(0, 24), all = await Promise.all(sq.map(x => area(x).read())), o = {}; sq.forEach((x, i) => o[x] = all[i]); return say(o); }
  if (u.pathname === '/v1/traffic' && req.method === 'POST') {
    if (!env.OLA_KEY) return say({ error: 'off' }, 404);
    let b; try { b = JSON.parse(await text(req, 900)); } catch {} const p = b?.p;
    if (!Array.isArray(p) || p.length < 2 || p.length > 12 || !p.every(x => Array.isArray(x) && x.length === 2 && inIndia(x[0], x[1]))) return say({ error: 'shape' }, 400);
    if (!await env.SPEEDS.get(env.SPEEDS.idFromName('count')).spend(TRAFFIC.month, TRAFFIC.day)) return say({ error: 'used up' }, 429);
    const q = new URLSearchParams({ origin: p[0].join(), destination: p[p.length - 1].join(), overview: 'full', traffic_metadata: 'true', steps: 'false', mode: 'driving', alternatives: String(b.alts === true && p.length === 2), api_key: env.OLA_KEY }); if (p.length > 2) q.set('waypoints', p.slice(1, -1).map(x => x.join()).join('|'));
    /* only the status is ever logged: never the places */
    let j; try { const r = await fetch(`${env.OLA_URL || 'https://api.olamaps.io'}/routing/v1/directions?${q}`, { method: 'POST', signal: AbortSignal.timeout(9000) }); if (!r.ok) { console.error('ola', r.status); return say({ error: 'traffic' }, 502); } j = await r.json(); } catch { return say({ error: 'traffic' }, 502); }
    return say((Array.isArray(j.routes) ? j.routes : []).slice(0, 3).filter(r => typeof r.overview_polyline === 'string' && Array.isArray(r.legs)).map(r => ({ c: r.overview_polyline, a: String(r.travel_advisory || ''), l: r.legs.map(l => [+l.distance || 0, +l.duration || 0]) })));
  }
  if (u.pathname === '/v1/ask' && req.method === 'POST') {
    if (!env.AI && !env.AI_URL) return say({ error: 'off' }, 404);
    if (env.ASKS) { const { success } = await env.ASKS.limit({ key: req.headers.get('cf-connecting-ip') || 'x' }); if (!success) return say({ error: 'slow down' }, 429); }
    let b; try { b = JSON.parse(await text(req, 2500)); } catch {} const q = typeof b?.q === 'string' ? b.q.replace(/\s+/g, ' ').trim() : '';
    if (q.length < 2 || q.length > 240 || !NOW.test(b.now)) return say({ error: 'shape' }, 400);
    if (!await env.SPEEDS.get(env.SPEEDS.idFromName('asks')).spend(1e6, ASK.day)) return say({ error: 'used up' }, 429);
    const body = { messages: messages(q, b.now, b.before ? clean(b.before) : null), max_tokens: 400, temperature: 0, chat_template_kwargs: { enable_thinking: false } };
    const run = m => env.AI ? env.AI.run(m, body) : fetch(env.AI_URL + m, { method: 'POST', body: JSON.stringify(body) }).then(r => r.json());
    for (const m of ASK.models) { let stop; try { const r = await Promise.race([run(m), new Promise((_, no) => { stop = setTimeout(() => no(new Error('slow')), ASK.ms); })]), t = r?.choices?.[0]?.message?.content ?? r?.response, w = read(typeof t === 'string' ? t : JSON.stringify(t ?? '')); if (w) return say({ wish: w }); } catch (e) { console.error('ask', m, String(e?.message).slice(0, 80)); } finally { clearTimeout(stop); } }
    return say({ error: 'ask' }, 502);
  }
  if (req.method === 'POST' && /^\/v1\/(road|vote|fix)$/.test(u.pathname)) {
    let b; try { b = JSON.parse(await text(req, 600)); } catch {} if (!b || !WHO.test(b.who)) return say({ error: 'shape' }, 400);
    if (u.pathname === '/v1/road') { if (!Object.hasOwn(ROAD, b.t) || !onEarth(b.lat, b.lon) || !(b.h === null || Number.isInteger(b.h) && b.h >= 0 && b.h < 360)) return say({ error: 'shape' }, 400); const sq = square(b.lat, b.lon), id = await area(sq).road(b.t, +b.lat.toFixed(5), +b.lon.toFixed(5), b.h, b.who); return id ? say({ sq, id }) : say({ error: 'too many' }, 429); }
    if (u.pathname === '/v1/vote') { if (!SQ.test(b.sq) || !Number.isInteger(b.id) || typeof b.yes !== 'boolean') return say({ error: 'shape' }, 400); return say({ ok: await area(b.sq).vote(b.id, b.who, b.yes) }); }
    if (!PLACE.test(b.k) || !WRONG.includes(b.r)) return say({ error: 'shape' }, 400); const [la, lo] = b.k.split(',').map(Number); if (!onEarth(la, lo)) return say({ error: 'shape' }, 400);
    return say({ ok: await area(square(la, lo)).fix(b.k, b.who, b.r) });
  }
  return say({ error: 'not found' }, 404);
}
/* neighbouring roads live together: one store per roughly 200 km square */
function group(keys) { const g = new Map(); for (const k of keys) { const [, y, x] = k.split(':'), n = Math.floor(y / 1000) + '_' + Math.floor(x / 1000); (g.get(n) || g.set(n, []).get(n)).push(k); } return g; }

export class Box extends DurableObject {
  async read() { const b = await this.ctx.storage.get('b'); return b && b.until > Date.now() ? { v: b.v, at: b.at, data: b.data } : null; }
  async write(kind, owner, data, base) {
    const b = await this.ctx.storage.get('b'), live = b && b.until > Date.now() ? b : null;
    if (live && live.owner !== owner) return { status: 403, body: { error: 'owner' } };
    if (kind === 'sync' && live && live.v !== base) return { status: 409, body: { v: live.v, at: live.at, data: live.data } };
    const n = { v: (live?.v || 0) + 1, at: Date.now(), until: Date.now() + LIFE[kind], owner, data };
    await this.ctx.storage.put('b', n); await this.ctx.storage.setAlarm(n.until); return { status: 200, body: { v: n.v, at: n.at } };
  }
  async drop(owner) { const b = await this.ctx.storage.get('b'); if (!b || b.owner !== owner) return false; await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); return true; }
  async alarm() { await this.ctx.storage.deleteAll(); }
}
export class Speeds extends DurableObject {
  constructor(ctx, env) { super(ctx, env); ctx.storage.sql.exec('CREATE TABLE IF NOT EXISTS s (k TEXT PRIMARY KEY, n INTEGER, r REAL, d INTEGER) WITHOUT ROWID'); }
  learn(rows) { const d = Math.floor(Date.now() / 864e5); for (const [k, r] of rows) this.ctx.storage.sql.exec('INSERT INTO s VALUES (?,1,?,?) ON CONFLICT(k) DO UPDATE SET r = r + (excluded.r - r) / MIN(n + 1, 25), n = n + 1, d = excluded.d', k, r, d); }
  /* counts paid-for answers: false once the month or the day has had its share */
  spend(month, day) { const d = new Date().toISOString().slice(0, 10), n = k => this.ctx.storage.sql.exec('SELECT n FROM s WHERE k = ?', k).toArray()[0]?.n || 0; if (n(d.slice(0, 7)) >= month || n(d) >= day) return false; for (const k of [d.slice(0, 7), d]) this.ctx.storage.sql.exec('INSERT INTO s VALUES (?,1,0,0) ON CONFLICT(k) DO UPDATE SET n = n + 1', k); return true; }
  /* a stretch is only shared back once it has several drives behind it, so no single trip shows */
  read(keys) { const o = {}; for (const k of keys) for (const x of this.ctx.storage.sql.exec('SELECT n, r FROM s WHERE k = ? AND n >= 4', k)) o[k] = [+x.r.toFixed(2), x.n]; return o; }
}

const metres = (a, b, c, d) => Math.hypot(c - a, (d - b) * Math.cos(a * Math.PI / 180)) * 111195;
export class Area extends DurableObject {
  constructor(ctx, env) { super(ctx, env); this.q = (s, ...a) => ctx.storage.sql.exec(s, ...a).toArray();
    this.q('CREATE TABLE IF NOT EXISTS road (id INTEGER PRIMARY KEY AUTOINCREMENT, t TEXT, la REAL, lo REAL, h INTEGER, who TEXT, seen INTEGER, until INTEGER)');
    this.q('CREATE TABLE IF NOT EXISTS vote (id INTEGER, who TEXT, yes INTEGER, PRIMARY KEY (id, who)) WITHOUT ROWID');
    this.q('CREATE TABLE IF NOT EXISTS fix (k TEXT, who TEXT, r TEXT, d INTEGER, PRIMARY KEY (k, who)) WITHOUT ROWID'); }
  tidy() { const now = Date.now(); this.q('DELETE FROM vote WHERE id IN (SELECT id FROM road WHERE until < ?)', now); this.q('DELETE FROM road WHERE until < ?', now); this.q('DELETE FROM fix WHERE d < ?', now - 400 * 864e5); }
  road(t, la, lo, h, who) { this.tidy(); const now = Date.now(), [life, near] = ROAD[t];
    /* a second report of the same thing confirms the first, unless it is on the other side of the road */
    const same = this.q('SELECT * FROM road WHERE t = ? AND la BETWEEN ? AND ?', t, la - .003, la + .003).filter(r => metres(la, lo, r.la, r.lo) < near && (h === null || r.h === null || Math.abs((h - r.h + 540) % 360 - 180) <= 90)).sort((a, b) => metres(la, lo, a.la, a.lo) - metres(la, lo, b.la, b.lo))[0];
    if (same) { this.vote(same.id, who, true); return same.id; }
    if (this.q('SELECT COUNT(*) c FROM road WHERE who = ?', who)[0].c >= 40 || this.q('SELECT COUNT(*) c FROM road')[0].c >= 3000) return 0;
    const id = this.q('INSERT INTO road (t, la, lo, h, who, seen, until) VALUES (?,?,?,?,?,?,?) RETURNING id', t, la, lo, h, who, now, now + life * 6e4)[0].id; this.q('INSERT INTO vote VALUES (?,?,1)', id, who); return id; }
  vote(id, who, yes) { const r = this.q('SELECT * FROM road WHERE id = ?', id)[0]; if (!r) return false; this.q('INSERT INTO vote VALUES (?,?,?) ON CONFLICT(id, who) DO UPDATE SET yes = excluded.yes', id, who, yes ? 1 : 0);
    const { y, n } = this.q('SELECT SUM(yes) y, SUM(1 - yes) n FROM vote WHERE id = ?', id)[0];
    /* it goes once two people say so and they aren't outnumbered, or when the only person who saw it takes it back */
    if (!y || (n >= 2 && n >= y)) { this.q('DELETE FROM road WHERE id = ?', id); this.q('DELETE FROM vote WHERE id = ?', id); } else if (yes) this.q('UPDATE road SET seen = ?, until = ? WHERE id = ?', Date.now(), Date.now() + ROAD[r.t][0] * 6e4, id);
    return true; }
  fix(k, who, r) { this.tidy(); if (this.q('SELECT COUNT(*) c FROM fix WHERE who = ?', who)[0].c > 500 || this.q('SELECT COUNT(*) c FROM fix')[0].c > 20000) return false; this.q('INSERT INTO fix VALUES (?,?,?,?) ON CONFLICT(k, who) DO UPDATE SET r = excluded.r, d = excluded.d', k, who, r, Date.now()); return true; }
  /* fixes come back as a count of people, less those who say the listing is right */
  read() { const now = Date.now(), ok = new Map(this.q("SELECT k, COUNT(*) n FROM fix WHERE r = 'ok' GROUP BY k").map(x => [x.k, x.n]));
    return { road: this.q('SELECT r.id, r.t, r.la, r.lo, r.h, r.seen, SUM(v.yes) n FROM road r JOIN vote v ON v.id = r.id WHERE r.until > ? GROUP BY r.id ORDER BY r.seen DESC LIMIT 1500', now).map(x => [x.id, x.t, x.la, x.lo, x.h, x.n, Math.round((now - x.seen) / 6e4)]),
      fix: this.q("SELECT k, r, COUNT(*) n FROM fix WHERE r != 'ok' GROUP BY k, r LIMIT 5000").map(x => [x.k, x.r, x.n - (ok.get(x.k) || 0)]).filter(x => x[2] > 0) }; }
}
