"""Draws Roboto as map lettering (signed distance fields), so the map can use it beside the Noto letters of other scripts.

usage: python3 tools/lettering.py OUT_DIR roboto_package_dir        needs numpy, opencv, fonttools, brotli and freetype-py
Roboto comes from the npm package @fontsource/roboto (SIL Open Font License). Run it by hand; the results live in src/lettering.
"""
import io, pathlib, sys
import cv2, freetype, numpy as np
from fontTools.ttLib import TTFont

SIZE, PAD, RADIUS, CUT, FINE = 24, 3, 8, .25, 12     # what the map engine expects, and how finely a letter is drawn before measuring
TOP = 26                                             # Noto's letters hang from here, so Roboto shares their baseline
RANGES = [(a, a + 255) for a in (0, 256, 768, 1024, 7680, 8192)]
STYLES = {'Roboto Regular': '400-normal', 'Roboto Medium': '500-normal', 'Roboto Italic': '400-italic'}
PARTS = ('latin', 'latin-ext', 'vietnamese', 'greek', 'greek-ext', 'cyrillic', 'cyrillic-ext')

def varint(n):
    o = b''
    while True:
        b = n & 127; n >>= 7
        if n: o += bytes([b | 128])
        else: return o + bytes([b])
def num(f, n): return varint(f << 3) + varint(n)
def blob(f, b): return varint(f << 3 | 2) + varint(len(b)) + b
def zig(n): return (n << 1) ^ (n >> 31)

def letter(face, code):
    look, code = (45, -code) if code < 0 else (code, code); face.load_char(chr(look), freetype.FT_LOAD_NO_HINTING | freetype.FT_LOAD_RENDER); g = face.glyph; b = g.bitmap; adv = round(g.linearHoriAdvance / 65536 / FINE)
    if not b.width or not b.rows: return num(1, code) + num(3, 0) + num(4, 0) + num(5, zig(0)) + num(6, zig(0)) + num(7, adv)
    ink = np.array(b.buffer, np.uint8).reshape(b.rows, b.pitch)[:, :b.width]
    x0, y1 = g.bitmap_left / FINE, g.bitmap_top / FINE; left, top = int(np.floor(x0)), int(np.ceil(y1)); w = int(np.ceil(x0 + b.width / FINE)) - left; h = top - int(np.floor(y1 - b.rows / FINE))
    big = np.zeros(((h + 2 * PAD) * FINE, (w + 2 * PAD) * FINE), np.uint8); X = round((x0 - left + PAD) * FINE); Y = round((top - y1 + PAD) * FINE); big[Y:Y + b.rows, X:X + b.width] = ink
    on = (big > 127).astype(np.uint8); out = cv2.distanceTransform(1 - on, cv2.DIST_L2, 5); inn = cv2.distanceTransform(on, cv2.DIST_L2, 5); d = (np.where(on, -(inn - .5), out - .5) / FINE)
    d = d[FINE // 2::FINE, FINE // 2::FINE] if FINE % 2 else (d[FINE // 2 - 1::FINE, FINE // 2 - 1::FINE] + d[FINE // 2::FINE, FINE // 2::FINE]) / 2
    v = np.clip(np.round(255 - 255 * (d / RADIUS + CUT)), 0, 255).astype(np.uint8)
    return num(1, code) + blob(2, v.tobytes()) + num(3, w) + num(4, h) + num(5, zig(left)) + num(6, zig(top - TOP)) + num(7, adv)

def main():
    out, pkg = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    for name, style in STYLES.items():
        faces = []
        for part in PARTS:
            f = TTFont(pkg / 'files' / f'roboto-{part}-{style}.woff2'); have = set(f.getBestCmap()); f.flavor = None; b = io.BytesIO(); f.save(b); face = freetype.Face(io.BytesIO(b.getvalue())); face.set_char_size(SIZE * FINE * 64); faces.append((have, face))
        for a, z in RANGES:
            stack = blob(1, name.encode()) + blob(2, f'{a}-{z}'.encode()); n = 0
            for code in range(a, z + 1):
                face = next((x for have, x in faces if code in have), None)
                if not face and code in (0x2010, 0x2011): face, code = faces[0][1], -code  # hyphens Roboto leaves out
                if not face and 0x200b <= code <= 0x200f: stack += blob(3, num(1, code) + num(3, 0) + num(4, 0) + num(5, 0) + num(6, 0) + num(7, 0)); continue
                if face: stack += blob(3, letter(face, code)); n += 1
            p = out / name / f'{a}-{z}.pbf'; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(blob(1, stack)); print(name, f'{a}-{z}', n, 'letters', p.stat().st_size)
if __name__ == '__main__': main()
