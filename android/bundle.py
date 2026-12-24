"""Puts everything the app needs to open without a signal into its assets: the built site, the map engine, fonts and map lettering.

usage: python3 android/bundle.py        after python3 build.py
"""
import hashlib, io, json, pathlib, re, shutil, tarfile, urllib.request
root = pathlib.Path(__file__).parent.parent; site = root / 'site'; out = root / 'android/app/src/main/assets'
NPM = {'maplibre-gl': re.search(r"ML='([\d.]+)'", (root / 'build.py').read_text())[1], '@fontsource-variable/google-sans': '5.3.5'}
GLYPHS = [(f, r) for f in ('Noto Sans Regular', 'Noto Sans Italic') for r in ('512-767', '2304-2559', '3200-3455', '3072-3327')]

def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'farstone-build'}), timeout=60) as r: return r.read()
def package(name, version):
    """A package from npm, checked against the registry's own hash."""
    d = json.loads(get(f'https://registry.npmjs.org/{name.replace("/", "%2f")}/{version}'))['dist']; b = get(d['tarball'])
    import base64; want = d['integrity'].split('-', 1); assert base64.b64encode(hashlib.new(want[0], b).digest()).decode() == want[1], name
    return tarfile.open(fileobj=io.BytesIO(b))

def main():
    shutil.rmtree(out, ignore_errors=True)
    def put(p, b): (out / p).parent.mkdir(parents=True, exist_ok=True); (out / p).write_bytes(b)
    for f in ('index.html', 'search.js', 'map-worker.mjs', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'data/metro.json'): put('site/' + f, (site / f).read_bytes())
    t = package('maplibre-gl', NPM['maplibre-gl'])
    for f in ('maplibre-gl.mjs', 'maplibre-gl-shared.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css'): put('engine/' + f, t.extractfile('package/dist/' + f).read())
    # Google Sans, one file per script with every weight in it (SIL Open Font License)
    pkg = '@fontsource-variable/google-sans'; t = package(pkg, NPM[pkg]); c = t.extractfile('package/opsz.css').read().decode(); css = ''
    for sub in ('latin', 'latin-ext', 'kannada', 'devanagari'):
        n = f'google-sans-{sub}-opsz-normal.woff2'; put('type/' + n, t.extractfile('package/files/' + n).read())
        rng = re.search(re.escape(n) + r'.*?unicode-range:\s*([^;]+);', c, re.S)[1]
        css += f"@font-face{{font-family:'Google Sans';font-weight:400 700;font-display:block;src:url(https://fonts.gstatic.com/{n}) format('woff2');unicode-range:{rng}}}\n"
    put('type/google-sans.css', css.encode()); put('type/LICENSE.txt', t.extractfile('package/LICENSE').read())
    for p in sorted(p for p in (site / 'lettering').rglob('*') if p.is_file()): put('site/' + str(p.relative_to(site)), p.read_bytes())
    n = 0
    for f, r in GLYPHS:
        try: put(f'fonts/{f}/{r}.pbf', get(f'https://tiles.openfreemap.org/fonts/{f.replace(" ", "%20")}/{r}.pbf')); n += 1
        except Exception as e: print('no lettering', f, r, e)
    files = sorted(str(p.relative_to(out)) for p in out.rglob('*') if p.is_file()); (out / 'list.txt').write_text('\n'.join(files))
    print(len(files), 'files,', n, 'of', len(GLYPHS), 'letter ranges,', sum(p.stat().st_size for p in out.rglob('*') if p.is_file()) // 1024, 'KB')
if __name__ == '__main__': main()
