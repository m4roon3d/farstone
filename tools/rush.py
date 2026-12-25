"""How much slower each main road usually is at every hour of the day, from city bus speeds.

usage: python3 tools/rush.py OUT_DIR

Source: reclaim.city's traffic API, their own measurements of BMTC and other city buses, CC BY 4.0
(https://api.reclaim.city/docs/#live-terms). One small file a city: 200 m squares and a direction → 24 letters,
one an hour. Letter code 48 is "not known"; otherwise (code - 48) / 10 is the time taken against a clear road.
"""
import collections, json, math, os, pathlib, sys, time, urllib.request
CITIES = ['bengaluru', 'chennai', 'delhi', 'mumbai', 'hyderabad', 'pune', 'ahmedabad', 'chandigarh']
API = 'https://api.reclaim.city/traffic/v1/{}/speeds?when=typical&profile=1&limit=20000'
OLD = 'https://m4roon3d.github.io/farstone/data/rush/{}.json'

def get(url, tries=3):
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'farstone (github.com/m4roon3d/farstone)'}), timeout=180) as r: return json.load(r)
        except Exception as e:
            err = e; time.sleep(15 * (i + 1))
    raise err

def pack(features):
    cells = collections.defaultdict(lambda: [[0, 0] for _ in range(24)]); used = 0
    for f in features:
        p, c = f['properties'], f['geometry']['coordinates']; by, free = p.get('typical_kmph_by_hour'), p.get('free_flow_kmph')
        if not by or not free or free < 12 or p['length_m'] < 200 or p['from_stop'] == p['to_stop'] or sum(v is not None for v in by) < 10: continue
        used += 1; seen = set()
        for a, b in zip(c, c[1:]):
            k = math.cos(math.radians(a[1])); dx, dy = (b[0] - a[0]) * k * 111195, (b[1] - a[1]) * 111195; m = math.hypot(dx, dy); n = int(m / 40) + 1; h = round(((math.degrees(math.atan2(dx, dy)) + 360) % 360) / 45) % 8
            for i in range(n):
                u = (i + .5) / n; seen.add((math.floor((a[1] + (b[1] - a[1]) * u) / .002), math.floor((a[0] + (b[0] - a[0]) * u) / .002), h)) if m > 15 else None
        for key in seen:
            for h, v in enumerate(by):
                if v: q = cells[key][h]; q[0] += min(4, max(.9, free / v)); q[1] += 1
    out = {}
    for (y, x, h), day in cells.items():
        v = [s / n if n else None for s, n in day]
        v = [v[i] if v[i] else next((w for j in (1, 2) for w in (v[(i - j) % 24], v[(i + j) % 24]) if w), None) for i in range(24)]
        out[f'{y}:{x}:{h}'] = ''.join(chr(48 + round(w * 10)) if w else '0' for w in v)
    return out, used

def main():
    out = pathlib.Path(sys.argv[1]) / 'rush'; out.mkdir(parents=True, exist_ok=True); bad = 0
    for city in CITIES:
        try:
            j = get(API.format(city)); k, used = pack(j['features'])
            if len(k) < 300: raise ValueError(f'only {len(k)} squares from {len(j["features"])} roads')
            data = {'made': time.strftime('%Y-%m-%d'), 'k': k}; note = f'{used:,} of {len(j["features"]):,} roads, {len(k):,} squares'
        except Exception as e:
            print(f'::warning::Usual speeds for {city}: {e}'); bad += 1
            try: data = get(OLD.format(city), 1); note = 'kept from last time'
            except Exception: continue
        (out / f'{city}.json').write_text(json.dumps(data, separators=(',', ':'))); print(city, note, f'{(out / f"{city}.json").stat().st_size / 1e3:.0f} KB', flush=True)
        if city == 'bengaluru' and data['k']:
            s = [sorted((ord(v[h]) - 48) / 10 for v in data['k'].values() if v[h] != '0') for h in range(24)]; print('  usual slowdown by hour:', ' '.join(f'{h}:{x[len(x) // 2]:.1f}' for h, x in enumerate(s) if x))
    if bad == len(CITIES) and os.environ.get('GITHUB_EVENT_NAME') == 'pull_request': sys.exit('No city gave its usual speeds')
if __name__ == '__main__': main()
