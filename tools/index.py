"""Builds farstone's own search index from OpenStreetMap extracts.

usage: python3 tools/index.py OUT_DIR extract.osm.pbf [more.osm.pbf ...] [places.parquet]

Writes, as plain JSON that the site serves as files:
  cells/Y_X.json   everything named in one quarter-degree square, plus signals, cameras, speed breakers, the roads with a known speed limit, flyovers and narrow lanes
  more/Y_X.json    businesses from Overture that OpenStreetMap lacks, in twentieth-degree squares, or wY_X.json for a quiet quarter-degree one
  names/abc.json   towns, villages, areas and landmarks anywhere, by the first three letters of each word
  index.json       which cells and name files exist, and when the data was made
"""
import array, collections, json, math, pathlib, re, sys, time, unicodedata
import osmium

STEP, FINE = 0.25, 0.05
KEYS = ('amenity', 'shop', 'tourism', 'leisure', 'railway', 'healthcare', 'office', 'historic', 'aeroway', 'public_transport', 'craft', 'natural', 'man_made', 'landuse')
SKIP = {'stop_position', 'stop_area', 'subway_entrance', 'train_station_entrance', 'entrance', 'bench', 'waste_basket', 'bicycle_parking', 'parking_space', 'parking_entrance', 'yes', 'no', 'vacant', 'rail', 'platform', 'stop', 'switch', 'signal', 'level_crossing',
        'crossing', 'tree', 'residential', 'taxiway', 'runway', 'apron', 'street_lamp', 'surveillance', 'farmland', 'grass', 'water', 'wood', 'scrub', 'wetland', 'coastline', 'construction', 'abandoned', 'disused', 'proposed'}
BARE = {'fuel': 'Petrol station', 'atm': 'ATM', 'toilets': 'Toilets', 'charging_station': 'EV charging', 'parking': 'Parking', 'pharmacy': 'Pharmacy', 'police': 'Police', 'hospital': 'Hospital', 'bank': 'Bank'}
ROADS = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'pedestrian', 'service'}
PLACES = {'city': 100, 'town': 80, 'suburb': 60, 'village': 45, 'quarter': 45, 'neighbourhood': 40, 'locality': 25, 'hamlet': 25, 'island': 50, 'state': 95, 'district': 70}
WEIGHT = {'peak': 40, 'hill': 40, 'castle': 44, 'fort': 44, 'waterfall': 44, 'beach': 44, 'viewpoint': 38, 'monument': 40, 'zoo': 45, 'theme_park': 45, 'dam': 40, 'aerodrome': 70, 'station': 55, 'university': 45, 'hospital': 42, 'mall': 45, 'attraction': 45, 'museum': 45, 'college': 32, 'park': 32, 'stadium': 42, 'bus_station': 48, 'hotel': 28, 'place_of_worship': 24, 'road': 18, 'bus_stop': 10, 'atm': 8, 'parking': 6, 'toilets': 6}
HAZARD = {'traffic_signals': 's', 'speed_camera': 'c'}
MAIN = {'motorway', 'trunk', 'primary', 'secondary', 'tertiary'}
def kmh(v):
    """A tagged speed limit in km/h, or 0 when it isn't a plain, believable number."""
    m = re.match(r'^(\d{1,3})(?: ?(km/h|kmh|kph|mph))?$', (v or '').strip())
    n = round(int(m[1]) * (1.609 if m[2] == 'mph' else 1)) if m else 0
    return n if 10 <= n <= 140 and (n % 5 == 0 or m[2] == 'mph') else 0  # signs in India come in fives
def metres(a, b): return math.hypot(b[0] - a[0], (b[1] - a[1]) * math.cos(math.radians(a[0]))) * 111195
def thin(p, tol=5):
    """The same line with fewer points, never more than tol metres off."""
    if len(p) < 3: return p
    c = math.cos(math.radians(p[0][0])); ax, ay = p[0][1] * c, p[0][0]; bx, by = p[-1][1] * c - ax, p[-1][0] - ay; l = bx * bx + by * by; far, k = 0, 0
    for i in range(1, len(p) - 1):
        x, y = p[i][1] * c - ax, p[i][0] - ay; t = max(0, min(1, (x * bx + y * by) / l)) if l else 0; d = math.hypot(x - t * bx, y - t * by) * 111195
        if d > far: far, k = d, i
    return [p[0], p[-1]] if far <= tol else thin(p[:k + 1], tol)[:-1] + thin(p[k:], tol)

def ahead(p, far):
    """The point that lies so many metres along a line, and which way the line runs there."""
    d = 0
    for a, b in zip(p, p[1:]):
        m = metres(a, b)
        if m and d + m >= far or b is p[-1] and m:
            u = min(1, (far - d) / m); return a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, math.degrees(math.atan2((b[1] - a[1]) * math.cos(math.radians(a[0])), b[0] - a[0]))
        d += m
    return None, None, 0

KIND = {'coffee_shop': 'cafe', 'tea_room': 'cafe', 'fast_food_restaurant': 'fast_food', 'food_truck_stand': 'fast_food', 'food_court': 'food_court', 'food_stand': 'fast_food', 'ice_cream_shop': 'ice_cream', 'dessert_shop': 'ice_cream',
        'bank_or_credit_union': 'bank', 'credit_union': 'bank', 'gas_station': 'fuel', 'ev_charging_station': 'charging_station', 'drugstore': 'pharmacy', 'grocery_store': 'grocery', 'supermarket': 'supermarket', 'convenience_store': 'convenience',
        'resort': 'hotel', 'lodging': 'guest_house', 'bed_and_breakfast': 'guest_house', 'motel': 'hotel', 'doctors_office': 'clinic', 'historic_site': 'attraction', 'tourist_attraction': 'attraction', 'art_gallery': 'gallery', 'train_station': 'station',
        'pub': 'bar', 'lounge': 'bar', 'shopping_mall': 'mall', 'college_university': 'college', 'movie_theater': 'cinema', 'theatre_venue': 'theatre', 'police_station': 'police', 'public_toilet': 'toilets', 'public_restroom': 'toilets', 'library': 'library'}
def overture_kind(kind, basic):
    """Overture's category in farstone's words, plus a cuisine for restaurants."""
    if kind in KIND: return KIND[kind], ''
    if kind == 'restaurant' or kind.endswith('_restaurant'): return 'restaurant', kind[:-11] if kind != 'restaurant' else ''
    if kind.endswith('place_of_worship'): return 'place_of_worship', ''
    if kind.endswith('_clinic') or basic == 'outpatient_care_facility': return 'clinic', ''
    if basic == 'pharmacy_and_drug_store': return 'pharmacy', ''
    if basic in ('restaurant', 'casual_eatery') and kind not in ('bakery', 'cafe'): return 'restaurant', ''
    return kind, ''

def fold(s):
    s = unicodedata.normalize('NFKD', s.lower())
    return re.sub(r'[^a-z0-9 ]+', '', ''.join(c for c in s if not unicodedata.combining(c)).replace('-', ' ')).strip()

def describe(t):
    """(kind, name, local name, weight) of a tagged object, or None when it isn't worth finding."""
    name = t.get('name:en') or t.get('name') or ''
    local = t.get('name') if t.get('name') and t.get('name') != name else ''
    kind = None
    if t.get('place') in PLACES: kind = t['place']
    elif t.get('highway') == 'bus_stop': kind = 'bus_stop'
    elif t.get('highway') in ROADS: kind = 'road'
    else:
        for k in KEYS:
            v = t.get(k)
            if v and v not in SKIP: kind = v; break
        if not kind and name and t.get('building') and t['building'] != 'no': kind = 'building'
    if not kind: return None
    if not name:
        if kind not in BARE: return None
        name = t.get('brand') or t.get('operator') or BARE[kind]
    w = PLACES.get(kind) or WEIGHT.get(kind, 20)
    if t.get('wikidata') or t.get('wikipedia'): w += 18
    return kind, ' '.join(name.split())[:80], ' '.join(local.split())[:80], min(w, 118)

class Reader(osmium.SimpleHandler):
    def __init__(self, sink): super().__init__(); self.sink = sink; self.rel = {}
    def node(self, n):
        if not n.tags: return
        t = dict(n.tags); lat, lon = n.location.lat, n.location.lon
        h = HAZARD.get(t.get('highway')) or ('t' if t.get('barrier') == 'toll_booth' else 'b' if t.get('traffic_calming') in ('bump', 'hump', 'table', 'rumble_strip', 'yes') else None)
        if h: self.sink.hazard(h, lat, lon)
        self.sink.add('N', n.id, t, lat, lon)
    def way(self, w):
        big = self.rel.get(w.id)
        if not w.tags and not big: return
        pts = [(n.location.lat, n.location.lon) for n in w.nodes if n.location.valid()]
        if not pts: return
        t = dict(w.tags); self.sink.limits(t, pts); self.sink.shape(t, pts)
        if t.get('highway') in ROADS: lat, lon = pts[len(pts) // 2]
        else: lat, lon = (min(p[0] for p in pts) + max(p[0] for p in pts)) / 2, (min(p[1] for p in pts) + max(p[1] for p in pts)) / 2
        if t: self.sink.add('W', w.id, t, lat, lon)
        if big:
            for rid, rt in big:
                if rid not in self.sink.relDone: self.sink.relDone.add(rid); self.sink.add('R', rid, rt, lat, lon)

class Relations(osmium.SimpleHandler):
    def __init__(self): super().__init__(); self.ways = collections.defaultdict(list)
    def relation(self, r):
        t = dict(r.tags)
        if t.get('type') != 'multipolygon' or not describe(t): return
        outer = [m.ref for m in r.members if m.type == 'w' and m.role != 'inner']
        if outer: self.ways[outer[0]].append((r.id, t))

class Sink:
    def __init__(self): self.cells = collections.defaultdict(lambda: {'r': [], 'h': collections.defaultdict(set), 'l': [], 'b': [], 'u': []}); self.over = []; self.beside = []; self.km = collections.Counter(); self.names = collections.defaultdict(list); self.seen = set(); self.roads = {}; self.relDone = set(); self.n = 0
    def cell(self, lat, lon): return math.floor(lat / STEP), math.floor(lon / STEP)
    def hazard(self, h, lat, lon):
        c = self.cell(lat, lon); self.cells[c]['h'][h].add((round((lat - c[0] * STEP) * 1e5), round((lon - c[1] * STEP) * 1e5)))
    def limits(self, t, pts):
        """Keeps the line of a road whose speed limit is tagged: limit, which way it applies (0 both, 1 along the line, 2 against it), then the points."""
        road = t.get('highway', '').replace('_link', '')
        if road not in ROADS or len(pts) < 2: return
        both, on, back = (kmh(t.get(k)) for k in ('maxspeed', 'maxspeed:forward', 'maxspeed:backward')); one = t.get('oneway')
        if one == '-1': pts = pts[::-1]
        say = [(1, both or on)] if one in ('yes', '1', 'true', '-1') or t.get('junction') == 'roundabout' or road == 'motorway' else [(0, both)] if both and not on and not back else [(1, on or both), (2, back or both)]
        say = [(d, v) for d, v in say if v]
        if road in MAIN:
            m = sum(metres(a, b) for a, b in zip(pts, pts[1:])) / 1000; mid = pts[len(pts) // 2]
            for place in ['all'] + ['Bengaluru'] * (12.85 < mid[0] < 13.08 and 77.48 < mid[1] < 77.75):
                for r in (road, 'main'): self.km[place, r, 0] += m; self.km[place, r, 1] += m if say else 0
        if not say: return
        line = thin(pts); cell = [self.cell(*p) for p in line]
        for c in set(cell):
            run = []
            for i in range(len(line) + 1):  # each stretch that touches this square, with the points just outside it
                if i < len(line) and (cell[i] == c or (i and cell[i - 1] == c) or (i + 1 < len(line) and cell[i + 1] == c)): run.append(line[i])
                elif run:
                    if len(run) > 1:
                        q = [(round((a - c[0] * STEP) * 1e5), round((o - c[1] * STEP) * 1e5)) for a, o in run]; self.cells[c]['l'] += [[v, d] + [x for p in q for x in p] for d, v in say]
                    run = []
    def pack(self, c, pts): return [v for a, o in pts for v in (round((a - c[0] * STEP) * 1e5), round((o - c[1] * STEP) * 1e5))]
    def shape(self, t, pts):
        """Flyovers, the roads that could run beside one, and lanes too narrow for two cars."""
        hw = t.get('highway', ''); road = hw.replace('_link', '')
        if road not in ROADS or len(pts) < 2: return
        one = t.get('oneway')
        if one == '-1': pts = pts[::-1]
        both = 0 if one in ('yes', '1', 'true', '-1') or t.get('junction') == 'roundabout' or road == 'motorway' else 1
        layer = t.get('layer', '0')
        if road in MAIN and t.get('bridge') in ('yes', 'viaduct') and layer in ('1', '2', '3', '4'): self.over.append((both, thin(pts, 1.5))); return
        if (road in MAIN or 'service' in t.get('name', '').lower()) and not t.get('bridge') and not t.get('tunnel'): self.beside.append((both, array.array('f', [v for p in pts for v in p])))
        w = re.match(r'^(\d+(?:\.\d+)?) ?m?$', t.get('width', '')); w = float(w[1]) if w else 0
        if road in MAIN - {'tertiary'}: return
        if 1.5 <= w <= 3.6 or t.get('narrow') == 'yes' or t.get('service') == 'alley' or (not w and t.get('lanes') == '1' and both and road != 'service'):
            line = thin(pts, 2)
            for c in {self.cell(*p) for p in line}: self.cells[c]['u'].append([round(w * 10) if 1.5 <= w <= 3.6 else 0] + self.pack(c, line))
    def flyovers(self):
        """A bridge counts as a flyover when a road runs beside its first stretch, so there is a choice to make. A bridge over a river has none."""
        G = lambda la, lo: (int(la * 2000), int(lo * 2000)); ends = collections.defaultdict(list); got = [0] * len(self.over)
        for i, (both, p) in enumerate(self.over):
            long = sum(metres(a, b) for a, b in zip(p, p[1:]))
            if long < 80: continue
            for q in (p, p[::-1]) if both else (p,):
                la, lo, h = ahead(q, min(70, long / 2))
                if la is not None: ends[G(la, lo)].append((la, lo, h, i))
        for both, a in self.beside:
            for k in range(0, len(a) - 2, 2):
                la, lo, lb, lp = a[k], a[k + 1], a[k + 2], a[k + 3]; d = metres((la, lo), (lb, lp))
                if d < 1: continue
                h = math.degrees(math.atan2((lp - lo) * math.cos(math.radians(la)), lb - la)); n = int(d / 25) + 1
                for s in range(n + 1):
                    y, x = la + (lb - la) * s / n, lo + (lp - lo) * s / n; g = G(y, x)
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            for fy, fx, fh, i in ends.get((g[0] + dy, g[1] + dx), ()):
                                if got[i]: continue
                                t = abs((h - fh + 540) % 360 - 180); t = min(t, 180 - t) if both else t
                                if t >= 30: continue
                                # beside the bridge, not further along the same road
                                n0, e0 = (y - fy) * 111195, (x - fx) * 111195 * math.cos(math.radians(fy)); c, u = math.cos(math.radians(fh)), math.sin(math.radians(fh))
                                if abs(n0 * c + e0 * u) < 15 and 4 < abs(e0 * c - n0 * u) < 40: got[i] = 1
        for (both, p), ok in zip(self.over, got):
            for c in {self.cell(*q) for q in p}: self.cells[c]['b'].append([ok, both] + self.pack(c, p))
        near = [ok for (both, p), ok in zip(self.over, got) if 12.85 < p[0][0] < 13.08 and 77.48 < p[0][1] < 77.75]
        print(f'raised roads: {len(got):,}, of which flyovers with a road beside them {sum(got):,}; around Bengaluru {len(near)} and {sum(near)}')
    def add(self, typ, oid, t, lat, lon):
        d = describe(t)
        if not d or (typ, oid) in self.seen: return
        kind, name, local, w = d
        if typ != 'N' or kind in PLACES: self.seen.add((typ, oid))
        c = self.cell(lat, lon)
        if kind == 'road':  # one entry per road name per ~1 km
            k = (name, round(lat, 2), round(lon, 2))
            if k in self.roads: return
            self.roads[k] = 1
        extra = {}
        for key, tags in (('h', ('opening_hours',)), ('p', ('phone', 'contact:phone')), ('w', ('website', 'contact:website')), ('c', ('cuisine',)), ('s', ('addr:street',))):
            v = next((t[x] for x in tags if t.get(x)), None)
            if v and len(v) < 160: extra[key] = v
        diet = t.get('diet:vegetarian') or t.get('diet:veg')
        if diet == 'only' or t.get('diet:vegan') == 'only': extra['v'] = 'only'
        elif t.get('diet:non-vegetarian') in ('yes', 'only') or diet in ('no', 'limited'): extra['v'] = 'no'
        also = ' '.join(dict.fromkeys(x.strip() for k in ('alt_name', 'alt_name:en', 'old_name', 'old_name:en', 'short_name', 'official_name') for x in t.get(k, '').split(';') if x.strip() and x.strip() != name))[:120]
        if local: extra['l'] = local
        for lang in ('kn', 'hi'):
            v = ' '.join(t.get('name:' + lang, '').split())[:80]
            if v and v != local: extra[lang] = v
        if also: extra['a'] = also
        self.cells[c]['r'].append((name, kind, round((lat - c[0] * STEP) * 1e5), round((lon - c[1] * STEP) * 1e5), w, typ + str(oid), extra)); self.n += 1
        if kind in PLACES or w >= 60 or (w >= 38 and kind not in ('road', 'building')):
            for word in {x[:3] for x in fold(name + ' ' + also).split() if len(x) >= 3}: self.names[word].append((name, kind, round(lat, 5), round(lon, 5), w, typ + str(oid), also))
    def more(self, file, out):
        import duckdb
        grid = collections.defaultdict(list); G = lambda la, lo: (int(la * 450), int(lo * 450)); cells = collections.defaultdict(list); n = dup = 0
        for (y, x), c in self.cells.items():
            for r in c['r']:
                if r[1] not in ('road', 'bus_stop') and r[1] not in PLACES: la, lo = y * STEP + r[2] / 1e5, x * STEP + r[3] / 1e5; grid[G(la, lo)].append(fold(r[0]))
        def known(f, la, lo):
            a, b = G(la, lo); w = set(f.split())
            for i in (-1, 0, 1):
                for j in (-1, 0, 1):
                    for o in grid.get((a + i, b + j), ()):
                        if o == f or (min(len(o), len(f)) >= max(6, .55 * max(len(o), len(f))) and (o in f or f in o)): return True
                        v = set(o.split())
                        if len(w) > 1 and len(v) > 1 and len(w & v) / len(w | v) >= .6: return True
            return False
        (out / 'more').mkdir(parents=True, exist_ok=True); cur = duckdb.connect().execute(f"SELECT name, basic, kind, conf::DOUBLE, lat::DOUBLE, lon::DOUBLE, phone, web, street FROM read_parquet('{file}')")
        while rows := cur.fetchmany(50000):
            for name, basic, kind, conf, lat, lon, phone, web, street in rows:
                name = ' '.join(name.split())[:80]; f = fold(name) or name.lower()
                if len(name) < 2: continue
                if known(f, lat, lon): dup += 1; continue
                grid[G(lat, lon)].append(f); k, cui = overture_kind(kind, basic); c = (math.floor(lat / FINE), math.floor(lon / FINE)); e = {}
                if phone: e['p'] = phone
                if web and len(web) < 90: e['w'] = web
                if street: e['s'] = ' '.join(street.split())[:70]
                if cui: e['c'] = cui
                cells[c].append((name, k, round((lat - c[0] * FINE) * 1e5), round((lon - c[1] * FINE) * 1e5), round(WEIGHT.get(k, 16) * (.55 + conf * .45)), e)); n += 1
        # busy areas are cut into small squares; a quiet quarter-degree square stays one file
        self.fine, self.wide = collections.defaultdict(list), []; big = collections.defaultdict(list)
        for (y, x) in cells: big[(math.floor((y + .5) * FINE / STEP), math.floor((x + .5) * FINE / STEP))].append((y, x))
        def save(name, step, y, x, rows):
            rows.sort(key=lambda r: -r[4]); kinds = sorted({r[1] for r in rows}); ki = {k: i for i, k in enumerate(kinds)}
            (out / 'more' / f'{name}.json').write_text(json.dumps({'s': step, 'k': kinds, 'n': [r[0] for r in rows], 't': [ki[r[1]] for r in rows], 'a': [r[2] for r in rows], 'o': [r[3] for r in rows], 'w': [r[4] for r in rows], 'x': {i: r[5] for i, r in enumerate(rows) if r[5]}}, ensure_ascii=False, separators=(',', ':')))
        for (Y, X), small in big.items():
            if sum(len(cells[c]) for c in small) > 3000:
                for y, x in small: self.fine[y].append(x); save(f'{y}_{x}', FINE, y, x, cells[(y, x)])
            else:
                rows = [(r[0], r[1], r[2] + round((y * FINE - Y * STEP) * 1e5), r[3] + round((x * FINE - X * STEP) * 1e5), r[4], r[5]) for y, x in small for r in cells[(y, x)]]
                self.wide.append(f'{Y}_{X}'); save(f'w{Y}_{X}', STEP, Y, X, rows)
        self.n += n; print(f'{n:,} businesses added in {len(self.wide) + sum(map(len, self.fine.values())):,} files, {dup:,} already known', flush=True)
    def write(self, out):
        (out / 'cells').mkdir(parents=True, exist_ok=True); (out / 'names').mkdir(exist_ok=True); j = lambda p, o: p.write_text(json.dumps(o, ensure_ascii=False, separators=(',', ':')))
        towns = collections.defaultdict(list)
        for (y, x), c in self.cells.items():
            for r in c['r']:
                if r[1] in ('city', 'town'): towns[(math.floor(y / 4), math.floor(x / 4))].append((y * STEP + r[2] / 1e5, x * STEP + r[3] / 1e5, r[0], 3 if r[1] == 'city' else 1))
        def near(lat, lon, name):
            y, x = math.floor(lat), math.floor(lon); best = ('', 1e9)
            for a in (-1, 0, 1):
                for b in (-1, 0, 1):
                    for la, lo, n, k in towns.get((y + a, x + b), ()):
                        d = math.hypot(la - lat, (lo - lon) * math.cos(math.radians(lat))) / k
                        if d < best[1] and n != name: best = (n, d)
            return best[0]
        for (y, x), c in self.cells.items():
            rows = sorted(c['r'], key=lambda r: -r[4]); kinds = sorted({r[1] for r in rows}); ki = {k: i for i, k in enumerate(kinds)}
            j(out / 'cells' / f'{y}_{x}.json', {'k': kinds, 'n': [r[0] for r in rows], 't': [ki[r[1]] for r in rows], 'a': [r[2] for r in rows], 'o': [r[3] for r in rows], 'w': [r[4] for r in rows], 'i': [r[5] for r in rows], 'x': {i: r[6] for i, r in enumerate(rows) if r[6]}, 'h': {k: [v for p in sorted(s) for v in p] for k, s in c['h'].items()}, **{k: c[k] for k in 'lbu' if c[k]}})
        for word, rows in self.names.items():
            rows.sort(key=lambda r: -r[4]); j(out / 'names' / f'{word}.json', [[r[0], r[1], r[2], r[3], r[4], r[5], '' if r[1] in ('city', 'state') else near(r[2], r[3], r[0]), r[6]] for r in rows[:6000]])
        j(out / 'index.json', {'made': time.strftime('%Y-%m-%d'), 'places': self.n, 'cells': sorted(f'{y}_{x}' for y, x in self.cells), 'names': sorted(self.names), 'more': {y: sorted(x) for y, x in getattr(self, 'fine', {}).items()}, 'wide': sorted(getattr(self, 'wide', []))})

def main():
    out = pathlib.Path(sys.argv[1]); sink = Sink()
    for f in [a for a in sys.argv[2:] if not a.endswith('.parquet')]:
        t = time.time(); rel = Relations(); rel.apply_file(f); r = Reader(sink); r.rel = rel.ways; r.apply_file(f, locations=True, idx='flex_mem'); print(f, f'{sink.n:,} places so far', f'{time.time() - t:.0f}s', flush=True)
    sink.flyovers(); print('narrow lanes:', f"{sum(len(c['u']) for c in sink.cells.values()):,}")
    if not sink.n: sys.exit('No places found; not writing an empty index.')
    for f in [a for a in sys.argv[2:] if a.endswith('.parquet')]: sink.more(f, out)
    for (place, road, k), m in sorted(sink.km.items()):
        if not k: print(f'speed limits, {place}, {road}: known on {sink.km[place, road, 1]:,.0f} of {m:,.0f} km, {100 * sink.km[place, road, 1] / max(m, .001):.1f}%')
    sink.write(out); size = sum(p.stat().st_size for p in out.rglob('*.json')); print(f'{sink.n:,} places, {len(sink.cells):,} squares, {len(sink.names):,} name files, {size / 1e6:.0f} MB')

if __name__ == '__main__': main()
