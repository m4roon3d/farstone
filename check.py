"""Checks the built site: script syntax, manifest, and text contrast in every theme."""
import json, pathlib, subprocess, sys, tempfile
root = pathlib.Path(__file__).parent; site = root / 'site'
html = (site / 'index.html').read_text()
js = html[html.index('<script>\n') + 9:html.rindex('</script>')]
def node(code, *flags):
    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False) as f: f.write(code)
    return subprocess.run(['node', *flags, f.name], capture_output=True, text=True)
for name, code in (('app', js), ('service worker', (site / 'sw.js').read_text()), ('search', (site / 'search.js').read_text())):
    r = node(code, '--check')
    if r.returncode: sys.exit(f'{name}: {r.stderr}')
json.loads((site / 'manifest.webmanifest').read_text())
r = node((root / 'src/0-themes.js').read_text() + '''
let bad=[]; for (const k in LOOKS) for (const n of [false,true]) { const p=derive(LOOKS[k],n), u=p.ui;
  const t={ text:[u.ink,u.bg,7], quiet:[u.mut,u.fill,4.5], button:[u.onact,u.act,4.5], board:[u.boardnum,u.board,4.2], label:[p.label,p.land,4.5], route:[p.route,p.land,3] };
  for (const q in t) if (ratio(t[q][0],t[q][1])<t[q][2]) bad.push(`${k} ${n?'night':'day'} ${q}`); }
if (bad.length) { console.error('Low contrast: '+bad.join(', ')); process.exit(1); } console.log(Object.keys(LOOKS).length+' themes pass');''')
if r.returncode: sys.exit(r.stderr)
print(r.stdout.strip())
r = node((root / 'src/0-themes.js').read_text() + (root / 'src/1-style.js').read_text() + '''
var LANG='en'; PAL.day=derive(LOOKS[Object.keys(LOOKS)[0]],false); PAL.night=derive(LOOKS[Object.keys(LOOKS)[0]],true);
for (const m of ['day','night']) for (const b of ['map','satellite','terrain']) { const s=styleFor(m,b,{}), seen=new Set(); for (const l of s.layers) { if (seen.has(l.id)) { console.error('Two map layers are called '+l.id); process.exit(1); } seen.add(l.id); if (l.source&&!s.sources[l.source]) { console.error(`Map layer ${l.id} has no source ${l.source}`); process.exit(1); } } }''')
if r.returncode: sys.exit(r.stderr[-600:])
# the page is one script built from every file in src/, so a top-level name may be declared once, and a feature's object (Auto, Lights, …) must be declared somewhere
import re
src = {f.name: f.read_text() for f in (root / 'src').glob('*.js') if f.name not in ('search.js', 'sw.js')}
top = {}
for n, t in src.items():
    for k in re.findall(r'^(?:const|let|var|function|async function|class)\s+([A-Za-z_$][\w$]*)', t, re.M): top.setdefault(k, []).append(n)
two = {k: v for k, v in top.items() if len(v) > 1}
if two: sys.exit(f'Declared in more than one file: {two}')
said = set(re.findall(r'(?:const|let|var|function|class)\s+([A-Z][\w$]*)|[,{(]\s*([A-Z][\w$]*)\s*=', js)); said = {a or b for a, b in said}
known = {'Math', 'JSON', 'Object', 'Date', 'Array', 'Promise', 'Number', 'String', 'Intl', 'URL', 'Set', 'Map', 'Symbol', 'Reflect', 'Path2D', 'AbortSignal', 'AbortController', 'Error', 'Uint8Array', 'Uint16Array', 'Int32Array', 'Float32Array', 'Float64Array', 'ArrayBuffer', 'DataView', 'Blob', 'Image', 'Response', 'Request', 'Headers', 'Notification', 'TextDecoder', 'TextEncoder', 'BigInt', 'Boolean', 'RegExp', 'WeakMap', 'WeakSet', 'Element', 'Node', 'HTMLElement', 'Event', 'IntersectionObserver', 'MutationObserver', 'ResizeObserver', 'DOMParser', 'Worker', 'FS', 'WAY', 'SAID', 'TAPS'}
used = set(re.findall(r'(?<![\w$.])([A-Z][A-Za-z0-9_$]*)\.(?!kt\b|java\b)[A-Za-z_$]', js))  # Drive.kt in a comment is a file, not a name
lost = sorted(used - said - known)
if lost: sys.exit(f'Used but never declared in the built page: {lost}. Is a file missing from the list in build.py?')
print('all checks pass')
