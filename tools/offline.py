"""Cuts India into areas a phone can keep: the map, the roads for directions, and the search files.

usage: python3 tools/offline.py areas  borders.osm.pbf areas.json     state outlines from OpenStreetMap, plus the cities below
       python3 tools/offline.py land   land.osm                       says which side of the road India drives on, for the road builder
       python3 tools/offline.py cut    areas.json map.pmtiles valhalla.json index out url [id ...]
       python3 tools/offline.py try    out/up bengaluru               finds a way through a finished area, as the phone would
"""
import collections, hashlib, json, math, pathlib, subprocess, sys, tempfile, time, zipfile
CITIES = [('bengaluru', 'Bengaluru', 'ಬೆಂಗಳೂರು', 'बेंगलुरु', 12.975, 77.595, 42), ('mysuru', 'Mysuru', 'ಮೈಸೂರು', 'मैसूर', 12.306, 76.655, 28), ('mumbai', 'Mumbai', 'ಮುಂಬೈ', 'मुंबई', 19.10, 72.93, 45), ('pune', 'Pune', 'ಪುಣೆ', 'पुणे', 18.53, 73.85, 35),
    ('hyderabad', 'Hyderabad', 'ಹೈದರಾಬಾದ್', 'हैदराबाद', 17.41, 78.47, 42), ('chennai', 'Chennai', 'ಚೆನ್ನೈ', 'चेन्नई', 13.04, 80.21, 42), ('coimbatore', 'Coimbatore', 'ಕೊಯಮತ್ತೂರು', 'कोयंबटूर', 11.017, 76.97, 28), ('kochi', 'Kochi', 'ಕೊಚ್ಚಿ', 'कोच्चि', 9.98, 76.32, 30),
    ('kolkata', 'Kolkata', 'ಕೋಲ್ಕತ್ತಾ', 'कोलकाता', 22.57, 88.36, 40), ('ahmedabad', 'Ahmedabad', 'ಅಹಮದಾಬಾದ್', 'अहमदाबाद', 23.03, 72.57, 35), ('jaipur', 'Jaipur', 'ಜೈಪುರ', 'जयपुर', 26.91, 75.79, 32), ('lucknow', 'Lucknow', 'ಲಕ್ನೋ', 'लखनऊ', 26.85, 80.95, 32)]
# outlines that come out of the extract broken, drawn roughly. They only choose which squares go in, so a little too much is fine
ROUGH = {'IN-AR': ('Arunachal Pradesh', 'ಅರುಣಾಚಲ ಪ್ರದೇಶ', 'अरुणाचल प्रदेश', [(91.5, 26.8), (93, 26.85), (93.8, 27), (94.4, 27.45), (95.2, 27.7), (95.7, 27.5), (95.2, 27.1), (95.1, 26.6), (95.6, 26.6), (96.3, 27.05), (97.2, 27), (97.5, 27.9), (97.5, 28.5), (96.7, 29.5), (95.4, 29.3), (94.6, 29.5), (93.2, 28.8), (92.5, 28.1), (91.5, 28)])}
STEP, FINE = .25, .05

def areas(src, out):
    import osmium, shapely, shapely.wkb
    from shapely.geometry import Polygon
    wkb = osmium.geom.WKBFactory(); found = {}
    for o in osmium.FileProcessor(src).with_areas(osmium.filter.TagFilter(('admin_level', '4'))):
        if not o.is_area() or o.tags.get('admin_level') != '4': continue
        iso = o.tags.get('ISO3166-2', '')
        if iso.startswith('IN-'): found.setdefault(iso, (o.tags.get('name:en') or o.tags.get('name'), o.tags.get('name:kn'), o.tags.get('name:hi'), shapely.wkb.loads(wkb.create_multipolygon(o), hex=True)))
    if len(found) > 20:
        for iso, (*n, ring) in ROUGH.items(): found.setdefault(iso, (*n, Polygon(ring)))
        if len(found) < 36: print(f'::warning::Only {len(found)} of 36 states and territories have an outline')
    L = []
    def add(kind, name, kn, hi, g):
        parts = [Polygon(p.exterior) for p in getattr(g, 'geoms', [g])]; g = shapely.union_all(parts); parts = sorted(getattr(g, 'geoms', [g]), key=lambda p: -p.area)
        rings = [[round(v, 3) for xy in list(p.exterior.coords)[:-1] for v in xy] for p in parts[:40]]
        L.append({'id': ''.join(c if c.isalnum() else '-' for c in name.lower()), 'kind': kind, 'name': name, 'ln': {k: v for k, v in (('kn', kn), ('hi', hi)) if v}, 'rings': rings})
    for _, n, kn, hi, lat, lon, km in ((0, *c[1:]) for c in CITIES):
        add('city', n, kn, hi, Polygon([(lon + math.cos(a * math.pi / 12) * km / 111.2 / math.cos(math.radians(lat)), lat + math.sin(a * math.pi / 12) * km / 111.2) for a in range(24)]))
    # a little over the border too, so a road that dips across it is still there
    for iso, (n, kn, hi, g) in sorted(found.items(), key=lambda x: x[1][0]): add('state', n, kn, hi, g.simplify(.01).buffer(.09, quad_segs=2).simplify(.02))
    print(len(L), 'areas:', ', '.join(a['id'] for a in L)); json.dump(L, open(out, 'w'), ensure_ascii=False)

def land(out):
    """An extract's own country border is often cut open, so this draws a box and calls it India: drive on the left."""
    P = [(5, 66), (5, 99), (38, 99), (38, 66)]
    pathlib.Path(out).write_text('<osm version="0.6">' + ''.join(f'<node id="{9_000_000_000_000 + i}" lat="{a}" lon="{b}" version="1"/>' for i, (a, b) in enumerate(P)) + '<way id="9000000000001" version="1">' + ''.join(f'<nd ref="{9_000_000_000_000 + i % 4}"/>' for i in range(5)) + '</way><relation id="9000000000001" version="1"><member type="way" ref="9000000000001" role="outer"/><tag k="type" v="boundary"/><tag k="boundary" v="administrative"/><tag k="admin_level" v="2"/><tag k="name" v="India"/><tag k="name:en" v="India"/><tag k="ISO3166-1" v="IN"/><tag k="ISO3166-1:alpha2" v="IN"/></relation></osm>')

def shape(a):
    import shapely
    from shapely.geometry import Polygon
    return shapely.union_all([Polygon(list(zip(r[::2], r[1::2]))).buffer(0) for r in a['rings']])

def cells(g, step):
    """The squares of a grid that touch an area, as (row, column)."""
    from shapely.prepared import prep
    from shapely.geometry import box
    p = prep(g); x0, y0, x1, y1 = g.bounds
    return {(y, x) for y in range(math.floor(y0 / step), math.floor(y1 / step) + 1) for x in range(math.floor(x0 / step), math.floor(x1 / step) + 1) if p.intersects(box(x * step, y * step, (x + 1) * step, (y + 1) * step))}

def cut_map(L, src, out):
    """One walk over the map, handing each tile to the areas that need it. Everyone gets the far-out view of the whole country."""
    from pmtiles.reader import MmapSource, Reader, all_tiles
    from pmtiles.tile import zxy_to_tileid
    from pmtiles.writer import Writer
    from shapely.geometry import box
    from shapely.prepared import prep
    lon = lambda x: x / 4096 * 360 - 180; lat = lambda y: math.degrees(math.atan(math.sinh(math.pi * (1 - y / 2048)))); want = collections.defaultdict(set)
    for i, a in enumerate(L):
        g = shape(a); p = prep(g); x0, y0, x1, y1 = g.bounds; X = lambda v: int((v + 180) / 360 * 4096); Y = lambda v: int((1 - math.asinh(math.tan(math.radians(v))) / math.pi) * 2048)
        for x in range(X(x0), X(x1) + 1):
            for y in range(Y(y1), Y(y0) + 1):
                if p.intersects(box(lon(x), lat(y + 1), lon(x + 1), lat(y))):
                    for z in range(7, 13): want[(z, x >> 12 - z, y >> 12 - z)].add(i)
    with open(src, 'rb') as f:
        r = Reader(MmapSource(f)); head, meta = r.header(), r.metadata(); files = [open(out / a['id'] / 'map.pmtiles', 'wb') for a in L]; W = [Writer(h) for h in files]; n = 0
        for (z, x, y), data in all_tiles(MmapSource(f)):
            to = range(len(L)) if z < 7 else want.get((z, x, y) if z <= 12 else (12, x >> z - 12, y >> z - 12), ())
            for i in to: W[i].write_tile(zxy_to_tileid(z, x, y), data)
            n += 1
        for i, a in enumerate(L):
            xs, ys = [v for q in a['rings'] for v in q[::2]], [v for q in a['rings'] for v in q[1::2]]
            W[i].finalize({**head, 'min_lon_e7': int(min(xs) * 1e7), 'max_lon_e7': int(max(xs) * 1e7), 'min_lat_e7': int(min(ys) * 1e7), 'max_lat_e7': int(max(ys) * 1e7)}, meta); files[i].close()
    print(f'{n:,} map tiles read', flush=True)

def cut_roads(a, conf, out):
    c = json.load(open(conf)); g = shape(a)
    with tempfile.TemporaryDirectory() as d:
        d = pathlib.Path(d); (d / 'geo').mkdir(); (d / 'geo/a.geojson').write_text(json.dumps({'type': 'FeatureCollection', 'features': [{'type': 'Feature', 'properties': {}, 'geometry': __import__('shapely').geometry.mapping(g)}]}))
        c['mjolnir']['tile_extract'] = str((out / 'route.tar').resolve()); (d / 'c.json').write_text(json.dumps(c))
        subprocess.run(['valhalla_build_extract', '-c', str(d / 'c.json'), '-g', str(d / 'geo'), '-O'], check=True, stdout=subprocess.DEVNULL)

def cut_search(a, index, out):
    M = json.load(open(index / 'index.json')); g = shape(a); big, small = cells(g, STEP), cells(g, FINE); near = {(y, x) for y, x in big}
    C = [c for c in M['cells'] if tuple(map(int, c.split('_'))) in big]; wide = [c for c in M.get('wide', []) if tuple(map(int, c.split('_'))) in big]; more = {y: k for y, xs in M.get('more', {}).items() if (k := [x for x in xs if (int(y), x) in small])}; names = []
    with zipfile.ZipFile(out / 'find.zip', 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for c in C: z.write(index / 'cells' / f'{c}.json', f'cells/{c}.json')
        for c in wide: z.write(index / 'more' / f'w{c}.json', f'more/w{c}.json')
        for y, xs in more.items():
            for x in xs: z.write(index / 'more' / f'{y}_{x}.json', f'more/{y}_{x}.json')
        for w in M['names']:
            rows = [r for r in json.loads((index / 'names' / f'{w}.json').read_text()) if r[1] in ('city', 'state') or (math.floor(r[2] / STEP), math.floor(r[3] / STEP)) in near]
            if rows: names.append(w); z.writestr(f'names/{w}.json', json.dumps(rows, ensure_ascii=False, separators=(',', ':')))
        z.writestr('index.json', json.dumps({'made': M['made'], 'places': M['places'], 'cells': C, 'names': names, 'more': more, 'wide': wide}, separators=(',', ':')))

def cut(src, pm, conf, index, out, url, *only):
    L = [a for a in json.load(open(src)) if not only or a['id'] in only]; out, index = pathlib.Path(out), pathlib.Path(index); made = time.strftime('%Y-%m-%d')
    for a in L: (out / a['id']).mkdir(parents=True, exist_ok=True)
    cut_map(L, pm, out); packs = []; up = out / 'up'; up.mkdir(exist_ok=True)
    for a in L:
        d = out / a['id']; cut_roads(a, conf, d); cut_search(a, index, d); F = []
        for n in ('map.pmtiles', 'route.tar', 'find.zip'):
            f = d / n; h = hashlib.sha256(); extra = {}
            if n == 'route.tar':  # the roads shrink to well under half, so they travel packed
                extra = {'raw': f.stat().st_size}; subprocess.run(['gzip', '-6', '-n', str(f)], check=True); f = d / 'route.tar.gz'
            with open(f, 'rb') as s:
                while b := s.read(1 << 20): h.update(b)
            assert f.stat().st_size < 2**31 - 1, (a['id'], n, 'is too big for a release file'); F.append({'name': f.name, 'url': f'{url}{a["id"]}-{f.name}', 'size': f.stat().st_size, 'sha': h.hexdigest(), **extra}); f.rename(up / f'{a["id"]}-{f.name}')
        d.rmdir(); packs.append({**a, 'made': made, 'files': F}); print(a['id'], *(f'{f["name"]} {f["size"] / 1e6:.1f} MB' for f in F), flush=True)
    (up / 'packs.json').write_text(json.dumps({'made': made, 'packs': packs}, ensure_ascii=False, separators=(',', ':')))

def trial(up, id):
    import valhalla
    from valhalla.config import get_config
    a = next(a for a in json.load(open(pathlib.Path(up) / 'packs.json'))['packs'] if a['id'] == id); g = shape(a); c = g.centroid; r = 0.06; ok = 0
    tar = tempfile.NamedTemporaryFile(suffix='.tar'); subprocess.run(['gzip', '-dc', str(pathlib.Path(up) / f'{id}-route.tar.gz')], stdout=tar, check=True)
    v = valhalla.Actor(get_config(tile_dir='', tile_extract=tar.name, verbose=False))
    for x, y in ((r, 0), (0, r), (-r, 0), (0, -r)):
        t = v.route({'locations': [{'lat': c.y, 'lon': c.x}, {'lat': c.y + y, 'lon': c.x + x}], 'costing': 'auto', 'format': 'osrm'}); t = t if isinstance(t, dict) else json.loads(t)
        w = t['routes'][0]; side = {m['driving_side'] for l in w['legs'] for m in l['steps'] if 'driving_side' in m}; print(f'{w["distance"] / 1000:.1f} km, {w["duration"] / 60:.0f} min, {side}'); assert side == {'left'}, 'India drives on the left'; ok += 1
    assert ok == 4

if __name__ == '__main__': {'areas': areas, 'land': land, 'cut': cut, 'try': trial}[sys.argv[1]](*sys.argv[2:])
