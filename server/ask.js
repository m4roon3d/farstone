/* Turns a question in everyday words into a small, strict wish the app can carry out. The model never answers the question itself:
   it only says what was asked for, so no place, time or distance can be made up here. It is told the time of day, and nothing about who or where someone is. */
export const TASKS = ['find', 'go', 'plan', 'time', 'rain', 'traffic', 'bus', 'none'];
export const KINDS = ['food', 'cafe', 'bar', 'fuel', 'ev', 'atm', 'pharmacy', 'grocery', 'hotel', 'parking', 'hospital', 'sight', 'park', 'toilet', 'station', 'busstop', 'temple', 'mosque', 'church', 'school', 'police', 'cinema', 'mall', 'mechanic', 'shop', 'place'];
export const LACKS = ['reviews', 'price', 'crowd', 'menu', 'booking', 'photos', 'other'];
const MODES = ['', 'car', 'moto', 'bike', 'walk', 'transit'], AVOID = ['tolls', 'highways', 'ferries', 'narrow'], NEAR = ['me', 'route', 'place', 'middle'];

export const SYSTEM = `You turn one question asked in a maps app in India into JSON. People write English, Hindi or Kannada, in their own script or in Latin letters, often mixed. Never answer the question. Reply with JSON only, no other words.

{"task":"","stops":[{"kind":"","name":"","veg":false,"open":""}],"near":"me","places":[],"from":"","to":"","mode":"","leave":"","arrive":"","avoid":[],"lacks":[]}

task: find = wants places to choose from. go = wants directions to one destination. plan = one trip with two or more things to do on the way. time = how long, how far, or when to leave. rain = weather or rain. traffic = how traffic is. bus = when a bus or metro comes, or which one to take. none = not about places or travel. Asking where their own vehicle is parked is go, to "car". A place to look for on the way to somewhere is find, not plan.
stops: the things to look for, in the order wanted. Empty when only a destination is named. kind is one of: ${KINDS.join(', ')}. "place" means a named place or anything not in the list. name: a brand, dish or word to search for, in Latin letters, or "". Never put words like nearby, good, best, cheap or open in name.
veg: true only if pure veg or vegetarian is asked for.
open: "now" if it must be open now, "HH:MM" if at a time, else "".
near: me = near the person or nothing said. route = on the way to somewhere. place = near a named place. middle = between people or places.
places: the named place or places that near refers to, in Latin letters. Empty for me and route.
from, to: "home", "work", "car" (where they parked), a place name in Latin letters, or "". "to" is where they are going, never the kind of thing they look for. Always fill it in when a destination is named, also for bus, traffic, rain and time.
mode: car, moto (bike, two-wheeler, scooter, scooty: in India "bike" means a motorbike), bike (bicycle only), walk, transit (bus, metro, train), or "" if not said.
leave, arrive: "HH:MM" in 24 hours, worked out from the time now, or "".
avoid: any of tolls, highways, ferries, narrow.
lacks: what they want that a map cannot know: reviews (best, good, tasty, romantic, popular), price (cheap, budget), crowd (busy, queue), menu, booking, photos, other. Still fill in the rest.
If an earlier wish is given, the new question changes it: keep everything not changed.

Examples (time now Friday 19:40):
"pure veg dinner on the way home open after 10" {"task":"find","stops":[{"kind":"food","name":"","veg":true,"open":"22:00"}],"near":"route","places":[],"from":"","to":"home","mode":"","leave":"","arrive":"","avoid":[],"lacks":[]}
"ATM se paise nikaal ke petrol bharwana hai phir office" {"task":"plan","stops":[{"kind":"atm","name":"","veg":false,"open":""},{"kind":"fuel","name":"","veg":false,"open":""}],"near":"route","places":[],"from":"","to":"work","mode":"","leave":"","arrive":"","avoid":[],"lacks":[]}
"ಇಂದಿರಾನಗರದ ಹತ್ತಿರ ಒಳ್ಳೆ ಬಿರಿಯಾನಿ" {"task":"find","stops":[{"kind":"food","name":"biryani","veg":false,"open":""}],"near":"place","places":["Indiranagar"],"from":"","to":"","mode":"","leave":"","arrive":"","avoid":[],"lacks":["reviews"]}
"when should I leave to reach the airport by 6 am" {"task":"time","stops":[],"near":"me","places":[],"from":"","to":"airport","mode":"","leave":"","arrive":"06:00","avoid":[],"lacks":[]}`;

const str = (x, n = 60) => typeof x === 'string' ? x.replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, n) : '';
const time = x => { const m = str(x).match(/^(\d{1,2}):(\d{2})$/); return m && +m[1] < 24 && +m[2] < 60 ? m[1].padStart(2, '0') + ':' + m[2] : ''; };
const some = (x, L, n = 4) => [...new Set(Array.isArray(x) ? x.filter(v => L.includes(v)) : [])].slice(0, n);
/* whatever the model wrote, only this shape leaves the server */
export function clean(j) {
  if (!j || typeof j !== 'object' || Array.isArray(j)) return null; const task = TASKS.includes(j.task) ? j.task : null; if (!task) return null;
  const stops = (Array.isArray(j.stops) ? j.stops : []).slice(0, 5).filter(s => s && typeof s === 'object').map(s => ({ kind: KINDS.includes(s.kind) ? s.kind : 'place', name: str(s.name), veg: s.veg === true, open: s.open === 'now' ? 'now' : time(s.open) })).filter(s => s.kind !== 'place' || s.name);
  return { task, stops, near: NEAR.includes(j.near) ? j.near : 'me', places: (Array.isArray(j.places) ? j.places : []).map(p => str(p)).filter(Boolean).slice(0, 4), from: str(j.from), to: str(j.to), mode: MODES.includes(j.mode) ? j.mode : '', leave: time(j.leave), arrive: time(j.arrive), avoid: some(j.avoid, AVOID), lacks: some(j.lacks, LACKS) };
}
export function read(t) { t = String(t || '').replace(/<think>[\s\S]*?<\/think>/g, ''); const a = t.indexOf('{'), b = t.lastIndexOf('}'); if (a < 0 || b < a) return null; try { return clean(JSON.parse(t.slice(a, b + 1))); } catch { return null; } }
export const messages = (q, now, before) => [{ role: 'system', content: SYSTEM }, { role: 'user', content: `Time now: ${now}\n${before ? 'Earlier wish: ' + JSON.stringify(before) + '\n' : ''}Question: ${q}` }];
