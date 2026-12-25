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
print('all checks pass')
