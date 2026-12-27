"""Toll plazas on national highways and their FASTag fee for a car, from NHAI's Toll Information System.

usage: python3 tools/tolls.py index [saved answer.json]
Writes index/tolls.json: { at: when read (ms), p: [[lat, lon, car fee in rupees, name], ...] }.
Only single journeys for a car, jeep or van; two-wheelers pay nothing on national highways.
State and private toll roads aren't in it, so the app says their fees aren't known.
"""
import json, pathlib, re, sys, time, urllib.request

ASK = 'TollPlazaService.asmx/GetTollPlazaInfoForMapOnPC'
OLD = 'https://m4roon3d.github.io/farstone/data/tolls.json'

def fetch():
    last = None
    for base in ('https://tis.nhai.gov.in/', 'http://tis.nhai.gov.in/'):
        for go in range(4):
            try:
                q = urllib.request.Request(base + ASK, data=b'', method='POST', headers={
                    'Content-Type': 'application/json; charset=utf-8', 'Accept': 'application/json',
                    'X-Requested-With': 'XMLHttpRequest', 'Referer': base + 'tollplazasonmap?language=en',
                    'User-Agent': 'farstone-index (+https://github.com/m4roon3d/farstone)'})
                with urllib.request.urlopen(q, timeout=90) as r: return json.load(r)
            except Exception as e:
                last = e; time.sleep(15 * (go + 1))
    raise SystemExit(f"NHAI's toll site didn't answer: {last}")

def plazas(raw):
    out, seen = [], set()
    for t in raw['d']:
        lat, lon, fee = t.get('latitude'), t.get('longitude'), t.get('CarRate_single') or 0
        if not (6 < (lat or 0) < 37.5 and 68 < (lon or 0) < 97.5) or not 0 < fee < 5000: continue
        k = (round(lat, 4), round(lon, 4))
        if k in seen: continue
        seen.add(k)
        name = re.sub(r'\s+', ' ', t.get('TollName') or '').strip()
        out.append([round(lat, 5), round(lon, 5), round(fee), name])
    return out

def main():
    dst = pathlib.Path(sys.argv[1]); dst.mkdir(parents=True, exist_ok=True)
    try:
        raw = json.loads(pathlib.Path(sys.argv[2]).read_text()) if len(sys.argv) > 2 else fetch()
        p = plazas(raw)
        if len(p) < 300: raise SystemExit(f'only {len(p)} toll plazas with a car fee came back')
    except SystemExit as e:
        # keep the list the site already has, with the date it was read
        print(f'::warning::Toll fees not refreshed: {e}')
        with urllib.request.urlopen(urllib.request.Request(OLD, headers={'User-Agent': 'farstone-index (+https://github.com/m4roon3d/farstone)'}), timeout=60) as r: old = r.read()
        json.loads(old); (dst / 'tolls.json').write_bytes(old); return
    (dst / 'tolls.json').write_text(json.dumps({ 'at': int(time.time() * 1000), 'p': p }, ensure_ascii=False, separators=(',', ':')))
    print(f'{len(p)} toll plazas, car fees from ₹{min(x[2] for x in p)} to ₹{max(x[2] for x in p)}')

if __name__ == '__main__': main()
