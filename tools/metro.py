"""Packs Namma Metro's timetable into one small file for the app.

usage: python3 tools/metro.py FEED_REPO out.json

The feed is https://github.com/Vonter/bmrcl-gtfs (ODbL), made from BMRCL's published timings and OpenStreetMap.
Every train that calls at the same stations takes the same time between them, so a pattern of stations is stored once with a list of start times.
The feed drops some end-to-end trains that run close to a short extra one, so those are put back from the published intervals.
"""
import collections, csv, datetime, io, json, pathlib, sys, zipfile

def sec(t): h, m, s = map(int, t.split(':')); return h * 3600 + m * 60 + s
def encode(points):
    out, py, px = '', 0, 0
    for lat, lon in points:
        for v, p in ((round(lat * 1e5), py), (round(lon * 1e5), px)):
            d = v - p; d = ~(d << 1) if d < 0 else d << 1
            while d >= 32: out += chr((32 | (d & 31)) + 63); d >>= 5
            out += chr(d + 63)
        py, px = round(lat * 1e5), round(lon * 1e5)
    return out
def thin(p, tol):
    """Douglas-Peucker, in degrees; fine at one city's scale."""
    if len(p) < 3: return p
    (ay, ax), (by, bx) = p[0], p[-1]; L = ((by - ay) ** 2 + (bx - ax) ** 2) ** .5 or 1e-12
    d = [abs((by - ay) * (ax - x) - (ay - y) * (bx - ax)) / L for y, x in p[1:-1]]; m = max(d)
    if m <= tol: return [p[0], p[-1]]
    k = d.index(m) + 1; return thin(p[:k + 1], tol)[:-1] + thin(p[k:], tol)

def restore(starts, bands):
    """Fill holes in one line's end-to-end trains using the published intervals: [(from, to, every)] in seconds."""
    out, added = sorted(starts), 0
    for a, b, h in bands:
        i = 0
        while i < len(out) - 1:
            x, y = out[i], out[i + 1]
            if a <= x and y <= b + h and y - x > 1.6 * h:
                for k in range(1, round((y - x) / h)): out.append(round(x + (y - x) * k / round((y - x) / h))); added += 1
                out.sort()
            i += 1
    return out, added

def main(repo, out):
    repo = pathlib.Path(repo); z = zipfile.ZipFile(repo / 'gtfs/bmrcl.zip'); read = lambda f: list(csv.DictReader(io.TextIOWrapper(z.open(f + '.txt'), 'utf-8-sig')))
    stops = {r['stop_id']: r for r in read('stops')}; kn = {r['record_id']: r['translation'] for r in read('translations') if r['table_name'] == 'stops' and r['language'] == 'kn' and r['field_name'] == 'stop_name'}
    root = lambda i: stops[i]['parent_station'] or i; trips = {r['trip_id']: r for r in read('trips')}; calls = collections.defaultdict(list)
    for r in read('stop_times'): calls[r['trip_id']].append((int(r['stop_sequence']), root(r['stop_id']), sec(r['arrival_time']), sec(r['departure_time'])))
    pats = collections.defaultdict(lambda: collections.defaultdict(list)); shape = {}
    for t, c in calls.items():
        c.sort(); t0 = c[0][3]; k = (trips[t]['route_id'], trips[t]['direction_id'], tuple(x[1] for x in c), tuple(x[2] - t0 for x in c), tuple(x[3] - t0 for x in c))
        pats[k][trips[t]['service_id']].append(t0); shape[k] = trips[t]['shape_id']
    routes = {r['route_id']: r for r in read('routes')}; order = [r for r in ('PURPLE', 'GREEN', 'YELLOW', 'PINK') if r in routes] + sorted(set(routes) - {'PURPLE', 'GREEN', 'YELLOW', 'PINK'})
    main_ = {r: max((k for k in pats if k[0] == r and k[1] == '0'), key=lambda k: len(k[2])) for r in order}
    hm = lambda t: sum(int(x) * y for x, y in zip(t.split(':'), (3600, 60))); names = {'weekday': 'weekday', 'monday': 'monday', 'holiday': 'saturday', 'sunday': 'sunday'}; added = 0
    for k, g in pats.items():
        if any(len(k[2]) < len(q[2]) for q in pats if q[:2] == k[:2]): continue
        for v in g:
            f = repo / f'schedule/{names.get(v, v)}-{k[0]}.json'
            if not f.exists(): continue
            bands = [(hm(b['start']), hm(b['end']), float(str(b['headway']).split('-')[-1]) * 60) for e in json.loads(f.read_text())['frequency'] if e['from'] == k[2][0] and e['toward'] == k[2][-1] for b in e['bands']]
            g[v], n = restore(g[v], bands); added += n
    ids = list(dict.fromkeys(s for r in order for s in main_[r][2])); ix = {s: i for i, s in enumerate(ids)}
    pts = collections.defaultdict(list)
    for r in read('shapes'): pts[r['shape_id']].append((int(r['shape_pt_sequence']), float(r['shape_pt_lat']), float(r['shape_pt_lon'])))
    ent = collections.defaultdict(list)
    for s in stops.values():
        if s['location_type'] == '2': ent[s['parent_station']].append([round(float(s['stop_lat']), 5), round(float(s['stop_lon']), 5)])
    price = {r['fare_id']: round(float(r['price'])) for r in read('fare_attributes')}; fare = [[0] * len(ids) for _ in ids]
    for r in read('fare_rules'):
        if r['origin_id'] in ix and r['destination_id'] in ix and r['fare_id'] in price: fare[ix[r['origin_id']]][ix[r['destination_id']]] = price[r['fare_id']]
    days = ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'); cal = read('calendar'); week = [next((c['service_id'] for c in cal if c[d] == '1'), None) for d in days]
    swap = {f"{r['date'][:4]}-{r['date'][4:6]}-{r['date'][6:]}": r['service_id'] for r in read('calendar_dates') if r['exception_type'] == '1'}
    def steps(a): a = sorted(a); return [a[0]] + [y - x for x, y in zip(a, a[1:])] if a else []
    o = {'made': datetime.date.today().isoformat(), 'week': week, 'swap': swap, 'until': max(c['end_date'] for c in cal),
         'st': [{'i': s, 'n': stops[s]['stop_name'], 'kn': kn.get(s, ''), 'p': [round(float(stops[s]['stop_lat']), 5), round(float(stops[s]['stop_lon']), 5)], 'e': ent[s]} for s in ids],
         'line': [{'n': routes[r]['route_short_name'], 'c': '#' + routes[r]['route_color'].lower(), 's': [ix[s] for s in main_[r][2]], 'g': encode(thin([p[1:] for p in sorted(pts[shape[main_[r]]])], .00004))} for r in order],
         'pat': [{'l': order.index(k[0]), 's': [ix[s] for s in k[2]], 'a': list(k[3]), 'd': list(k[4]), 'go': {v: steps(t) for v, t in sorted(g.items())}} for k, g in sorted(pats.items())],
         'fare': [''.join(str(round(x / 10)) for x in row) for row in fare]}
    # a feed that has lost a line, a day or its fares must not replace a good one
    n = len(ids); empty = sum(1 for i in range(n) for j in range(n) if i != j and not fare[i][j])
    assert n >= 80 and len(order) >= 4 and all(week) and all(x % 10 == 0 and x <= 90 for row in fare for x in row), (n, order, week)
    assert empty < n * n * .02, f'{empty} fares missing'
    for r in range(len(order)):
        for v in set(week): assert sum(len(p['go'].get(v, [])) for p in o['pat'] if p['l'] == r) > 60, (order[r], v)
    pathlib.Path(out).write_text(json.dumps(o, ensure_ascii=False, separators=(',', ':')))
    print(f"metro: {n} stations, {len(order)} lines, {sum(len(t) for p in o['pat'] for t in p['go'].values())} trains ({added} put back), {empty} fares missing, {pathlib.Path(out).stat().st_size // 1024} KB")
if __name__ == '__main__': main(*sys.argv[1:])
