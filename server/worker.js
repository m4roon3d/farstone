/* farstone's small server.
   /v1/box/ID   holds one encrypted blob: synced places, or a live trip. The app holds the key; this never sees it.
   /v1/speeds   anonymous averages of how much slower than expected a stretch of road is, by time of week. */
import { DurableObject } from 'cloudflare:workers';

const ORIGINS = [/^https:\/\/m4roon3d\.github\.io$/, /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/];
const ID = /^[a-f0-9]{32}$/, OWNER = /^[a-f0-9]{64}$/, KEY = /^[a-z]:-?\d{1,6}:-?\d{1,6}:[0-7]:[0-9a-f]{1,2}$/;
const LIFE = { sync: 400 * 864e5, trip: 12 * 36e5 }, MOST = { sync: 400_000, trip: 4_000 };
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
  /* a stretch is only shared back once it has several drives behind it, so no single trip shows */
  read(keys) { const o = {}; for (const k of keys) for (const x of this.ctx.storage.sql.exec('SELECT n, r FROM s WHERE k = ? AND n >= 4', k)) o[k] = [+x.r.toFixed(2), x.n]; return o; }
}
