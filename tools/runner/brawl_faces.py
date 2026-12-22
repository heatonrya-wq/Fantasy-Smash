"""Make the website's fighter faces (apps/web/public/faces/brawl/<slug>.png) from Brawl's own damage-display portraits.

Brawl keeps one portrait per fighter and costume on the disc as info/portrite/InfFace<number><costume>.brres: a 48 by 56
CI8 texture with an RGB5A3 palette. DolphinTool (in the pinned Dolphin) copies that folder out of the disc image into a
temporary folder; this decodes the default costume, centres it on a square and scales it up with whole pixels to at
least 72 pixels, the size of the Melee faces. Fighters that already have a picture keep it.

    python brawl_faces.py IMAGE            write the faces of league fighters who have none
    python brawl_faces.py IMAGE SLUG ...   write these fighters' faces, replacing any there
    python brawl_faces.py --project-m      write the faces of the fighters Project M draws itself, from its unpacked release

The numbers below were matched by eye against a sheet of every portrait (December 21, 2026).
"""
import struct
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

from games import ROOT

FACES = ROOT / 'apps/web/public/faces/brawl'
TOOL = ROOT / '.runner-local/dolphin-2609b/app/DolphinTool.exe'
MIN_SIZE = 72
PORTRAITS = {
    'mario': 0, 'donkey-kong': 1, 'link': 2, 'samus': 3, 'yoshi': 4, 'kirby': 5, 'fox': 6, 'pikachu': 7, 'luigi': 8,
    'captain-falcon': 9, 'ness': 10, 'bowser': 11, 'peach': 12, 'zelda': 13, 'sheik': 14, 'ice-climbers': 15, 'marth': 16,
    'mr-game-and-watch': 17, 'falco': 18, 'ganondorf': 19, 'meta-knight': 21, 'pit': 22, 'zero-suit-samus': 23, 'olimar': 24,
    'lucas': 25, 'diddy-kong': 26, 'charizard': 28, 'squirtle': 29, 'ivysaur': 30, 'king-dedede': 31, 'lucario': 32,
    'ike': 33, 'rob': 34, 'jigglypuff': 36, 'wario': 37, 'toon-link': 40, 'wolf': 43, 'snake': 45, 'sonic': 46,
}
PROJECT_M = {'mewtwo': 27, 'wario': 37, 'roy': 39}  # Project M's own; its other default portraits are Brawl's
def rgb5a3(v):
    if v & 0x8000:
        r, g, b = (v >> 10) & 31, (v >> 5) & 31, v & 31
        return (r * 255 // 31, g * 255 // 31, b * 255 // 31, 255)
    a, r, g, b = (v >> 12) & 7, (v >> 8) & 15, (v >> 4) & 15, v & 15
    return (r * 17, g * 17, b * 17, a * 255 // 7)

def rgb565(v):
    return ((v >> 11) * 255 // 31, ((v >> 5) & 63) * 255 // 63, (v & 31) * 255 // 31, 255)

def ia8(v):
    return (v & 255, v & 255, v & 255, v >> 8)

def palette(d):
    i = d.find(b'PLT0')
    if i < 0:
        return None
    fmt, n = struct.unpack('>IH', d[i + 0x18:i + 0x1E])
    off = struct.unpack('>I', d[i + 0x10:i + 0x14])[0]
    conv = {0: ia8, 1: rgb565, 2: rgb5a3}[fmt]
    return [conv(struct.unpack('>H', d[i + off + 2 * k:i + off + 2 * k + 2])[0]) for k in range(n)]

def decode(d):
    i = d.find(b'TEX0')
    off = struct.unpack('>I', d[i + 0x10:i + 0x14])[0]
    w, h = struct.unpack('>HH', d[i + 0x1C:i + 0x20])
    fmt = struct.unpack('>I', d[i + 0x20:i + 0x24])[0]
    data = d[i + off:]
    px = [[(0, 0, 0, 0)] * w for _ in range(h)]
    pal = palette(d)
    if fmt == 9:  # CI8: 8x4 blocks
        bw, bh, k = 8, 4, 0
        for by in range(0, h, bh):
            for bx in range(0, w, bw):
                for y in range(bh):
                    for x in range(bw):
                        if by + y < h and bx + x < w:
                            px[by + y][bx + x] = pal[data[k]]
                        k += 1
    elif fmt == 8:  # CI4: 8x8 blocks
        k = 0
        for by in range(0, h, 8):
            for bx in range(0, w, 8):
                for y in range(8):
                    for x in range(0, 8, 2):
                        b = data[k]; k += 1
                        for dx, v in ((0, b >> 4), (1, b & 15)):
                            if by + y < h and bx + x + dx < w:
                                px[by + y][bx + x + dx] = pal[v]
    elif fmt == 5:  # RGB5A3: 4x4 blocks
        k = 0
        for by in range(0, h, 4):
            for bx in range(0, w, 4):
                for y in range(4):
                    for x in range(4):
                        v = struct.unpack('>H', data[k:k + 2])[0]; k += 2
                        if by + y < h and bx + x < w:
                            px[by + y][bx + x] = rgb5a3(v)
    else:
        raise ValueError(f'texture format {fmt}')
    return w, h, px

def png(path, w, h, px):
    import zlib
    raw = b''.join(b'\0' + bytes(c for p in row for c in p) for row in px)
    chunk = lambda t, b: struct.pack('>I', len(b)) + t + b + struct.pack('>I', zlib.crc32(t + b) & 0xffffffff)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b''))


def square(w, h, px):
    """Centre on a square and scale up with whole pixels to at least MIN_SIZE."""
    side = max(w, h)
    scale = -(-MIN_SIZE // side)
    ox, oy = (side - w) // 2, (side - h) // 2
    out = [[(0, 0, 0, 0)] * (side * scale) for _ in range(side * scale)]
    for y in range(h):
        for x in range(w):
            for dy in range(scale):
                row = out[(oy + y) * scale + dy]
                for dx in range(scale):
                    row[(ox + x) * scale + dx] = px[y][x]
    return side * scale, side * scale, out


def write(source, portraits, faces):
    faces.mkdir(exist_ok=True)
    for slug, number in portraits.items():
        w, h, px = square(*decode((source / f'InfFace{number:02d}1.brres').read_bytes()))
        png(faces / f'{slug}.png', w, h, px)
        print(f'{slug}.png {w}x{h}')


def main(argv):
    if argv[:1] == ['--project-m']:
        source = next((ROOT / '.runner-local/project-m/files').glob('*/projectm/pf/info/portrite'))
        return write(source, PROJECT_M, ROOT / 'apps/web/public/faces/project-m')
    image, wanted = Path(argv[0]), argv[1:]
    if not wanted:
        wanted = [slug for slug in PORTRAITS if not (FACES / f'{slug}.png').exists()]
    unknown = [slug for slug in wanted if slug not in PORTRAITS]
    if unknown:
        sys.exit(f'No Brawl portrait for {unknown}')
    with tempfile.TemporaryDirectory() as folder:
        subprocess.run([TOOL, 'extract', '-i', image, '-g', '-s', 'info/portrite', '-o', folder, '-q'], check=True)
        source = Path(folder) / 'DATA/files/info/portrite'
        write(source, {slug: PORTRAITS[slug] for slug in wanted}, FACES)


if __name__ == '__main__':
    main(sys.argv[1:])
