import hashlib,json,os,pathlib,re,shutil
s=pathlib.Path(__file__).parent/'src';r=lambda f:(s/f).read_text()
JS=['0-app.js','0-themes.js','1a-icons.js','1-style.js','2-core.js','2a-lang.js','3-ui.js','3a-local.js','3b-transit.js','3c-learn.js','3d-sync.js','3e-near.js','3f-mine.js','3g-light.js','3h-trip.js','3i-metro.js','3j-packs.js','3k-traffic.js','3l-eco.js','3m-limit.js','3n-car.js','3o-hear.js','3p-update.js','3q-ways.js','3r-feel.js','3s-dry.js','3t-rides.js','3u-help.js','3v-city.js','3w-talk.js','3x-lock.js','3y-ask.js','3z-watch.js','3za-auto.js','3zb-music.js','4-map.js']
left=sorted({f.name for f in s.glob('*.js')}-set(JS)-{'search.js','sw.js'})
assert not left,('add these to the list in build.py, or the app never runs them',left)
js='\n'.join(r(f) for f in JS)
ML='6.23.1';js=js.replace('__ML__',ML).replace('__MW__',hashlib.sha256((ML+r('map-worker.mjs')).encode()).hexdigest()[:8])
words=[l.split('\t') for l in r('words.tsv').splitlines() if l.strip() and not l.startswith('#')]
bad=[w for w in words if len(w)!=3 or any(set(re.findall(r'\{\d\}',w[0]))!=set(re.findall(r'\{\d\}',x)) for x in w[1:])]
assert not bad,('words.tsv needs three columns with the same {0} marks',bad[:5])
js=js.replace('__WORDS__',json.dumps(words,ensure_ascii=False,separators=(',',':')))
js=js.replace('__API__',os.environ.get('FARSTONE_API','').rstrip('/'))
h=f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>farstone</title>
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover,interactive-widget=resizes-content">
<meta name="description" content="farstone is a fast world map with search, routes, 3D navigation and a night mode.">
<meta name="theme-color" content="#1d1b6e">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-192.png">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 50'%3E%3Cpath d='M5 47V19a15 15 0 0 1 30 0v28z' fill='%23fff' stroke='%231f2152' stroke-width='3'/%3E%3Cpath d='M6 22v-3a14 14 0 0 1 28 0v3z' fill='%23f9c222'/%3E%3C/svg%3E">
<link rel="preconnect" href="https://tiles.openfreemap.org" crossorigin>
<link rel="preconnect" href="https://photon.komoot.io" crossorigin>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Google+Sans:opsz,wght@17..18,400..700&display=swap">
<link rel="modulepreload" href="https://cdn.jsdelivr.net/npm/maplibre-gl@{ML}/dist/maplibre-gl.mjs">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/maplibre-gl@{ML}/dist/maplibre-gl.css">
<style>
{r('app.css')}</style>
</head>
<body>
{r('body.html')}<script>
{{
{js}}}
</script>
</body>
</html>
'''
o=s.parent/'site';o.mkdir(exist_ok=True)
(o/'index.html').write_text(h)
v=hashlib.sha256(h.encode()).hexdigest()[:10]
(o/'sw.js').write_text(r('sw.js').replace('__VERSION__',v))
shutil.copy(s/'search.js',o/'search.js')
(o/'map-worker.mjs').write_text(r('map-worker.mjs').replace('__ML__',ML))
shutil.copytree(s/'lettering',o/'lettering',dirs_exist_ok=True)
(o/'data').mkdir(exist_ok=True);shutil.copy(s/'metro.json',o/'data/metro.json')
if (s.parent/'index').is_dir(): shutil.copytree(s.parent/'index',o/'data',dirs_exist_ok=True)
for f in ['manifest.webmanifest','icon-192.png','icon-512.png']: shutil.copy(s/f,o/f)
print('built site/',len(h),'bytes, version',v)
