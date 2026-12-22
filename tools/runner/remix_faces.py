"""Make the website's fighter faces (apps/web/public/faces/<slug>.png) from Smash Remix's own stock icons.

Plays short visible Remix battles (a development run, so no emulator lock) with "stock_dump 1" in the request; ssb64/match.lua
then writes each fighter's stock sprite, bitmaps, pixels and default palette, read through the decomp's structs. This decodes
them (libultra Sprite and Bitmap; CI4/CI8 with an RGBA5551 palette, or RGBA16/RGBA32), centres the icon on a square and
scales it up with whole pixels to at least 72 pixels, the size of the Melee faces.

    python remix_faces.py ROM SLUG[,SLUG...]          dump, decode and write the faces of these fighters
    python remix_faces.py --missing ROM                every league fighter without a face
"""
import json
import re
import struct
import sys
import time
import zlib
from pathlib import Path

import ssb64_adapter

ROOT = Path(__file__).resolve().parents[2]
FACES = ROOT / 'apps/web/public/faces/smash-remix'
CATALOG = ROOT / 'apps/api/src/seed/remixCatalog.ts'
MIN_SIZE = 72


def fighter_ids():
    text = CATALOG.read_text(encoding='utf8').split('REMIX_CHARACTERS', 1)[1].split('REMIX_STAGES', 1)[0]
    return {slug: int(i) for i, slug in re.findall(r'\[(\d+), "([a-z0-9-]+)", "', text)}


def rgba5551(value):
    r, g, b = (value >> 11) & 31, (value >> 6) & 31, (value >> 1) & 31
    return (r * 255 // 31, g * 255 // 31, b * 255 // 31, 255 if value & 1 else 0)


def decode(row):
    """The icon as rows of RGBA tuples."""
    sprite, bitmaps = bytes.fromhex(row['sprite']), bytes.fromhex(row['bitmaps'])
    fmt, siz = sprite[0x30], sprite[0x31]
    lut = bytes.fromhex(row['lut']) or b''
    palette = [rgba5551(v) for (v,) in struct.iter_unpack('>H', lut)]
    pixels = []
    for n, buf in enumerate(row['bufs']):
        width, width_img, _, _, _, height, lut_offset = struct.unpack('>hhhhIhh', bitmaps[n * 16:n * 16 + 16])
        data = bytes.fromhex(buf)
        bits = {0: 4, 1: 8, 2: 16, 3: 32}[siz]
        stride = width_img * bits // 8
        # Stored as the RDP's texture memory holds them: each odd row has its 32-bit words swapped in pairs.
        rows = []
        for y in range(height):
            line = data[y * stride:(y + 1) * stride]
            if y % 2:
                line = b''.join(line[i + 4:i + 8] + line[i:i + 4] for i in range(0, len(line), 8))
            rows.append(line)
        data = b''.join(rows)
        for y in range(height):
            line = []
            for x in range(width):
                i = y * width_img + x
                if fmt == 2 and bits == 4:  # CI4
                    byte = data[i // 2]
                    line.append(palette[lut_offset + ((byte >> 4) if i % 2 == 0 else (byte & 15))])
                elif fmt == 2 and bits == 8:  # CI8
                    line.append(palette[lut_offset + data[i]])
                elif fmt == 0 and bits == 16:  # RGBA16
                    line.append(rgba5551(struct.unpack_from('>H', data, i * 2)[0]))
                elif fmt == 0 and bits == 32:  # RGBA32
                    line.append(tuple(data[i * 4:i * 4 + 4]))
                else:
                    raise ValueError(f'unhandled stock icon format {fmt}/{siz}')
            pixels.append(line)
    return pixels


def square(pixels):
    """Centred on a transparent square and scaled with whole pixels to at least MIN_SIZE."""
    h, w = len(pixels), max(len(line) for line in pixels)
    side = max(w, h)
    scale = -(-MIN_SIZE // side)
    top, left = (side - h) // 2, (side - w) // 2
    clear = (0, 0, 0, 0)
    grid = [[clear] * side for _ in range(side)]
    for y, line in enumerate(pixels):
        for x, p in enumerate(line):
            grid[top + y][left + x] = p
    return [[p for p in line for _ in range(scale)] for line in grid for _ in range(scale)]


def png(rows):
    h, w = len(rows), len(rows[0])
    raw = b''.join(b'\0' + bytes(c for p in line for c in p) for line in rows)

    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xFFFFFFFF)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw, 9)) + chunk(b'IEND', b'')


def dump(rom, slugs, folder):
    """Each fighter's dumped stock icon rows, four fighters to a short visible battle."""
    ids, found = fighter_ids(), {}
    for n in range(0, len(slugs), 4):
        group = slugs[n:n + 4]
        group = group + group[:1] * (2 - len(group))
        settings = {'fighters': [{'character': ids[s], 'level': 1, 'team': k % 2, 'costume': 0, 'handicap': 5} for k, s in enumerate(group)],
                    'stage': 0x31, 'stocks': 1, 'items': [], 'item_frequency': 'off', 'team_attack': False}
        original = ssb64_adapter.request_lines
        ssb64_adapter.request_lines = lambda *a, **k: original(*a, **k).rstrip('\n') + '\nstock_dump 1\n'
        adapter = ssb64_adapter.RemixAdapter(rom, worker=3, window=True)
        try:
            adapter.launch()
            adapter.setup_match(settings, folder / f'battle{n // 4}')
            raw, deadline, rows = folder / f'battle{n // 4}' / 'ssb64.raw.jsonl', time.monotonic() + 60, []
            while time.monotonic() < deadline and len(rows) < len(group):
                rows = [json.loads(line) for line in raw.read_text(encoding='utf8').splitlines() if '"kind":"stock"' in line]
                time.sleep(0.5)
        finally:
            adapter.close()
            ssb64_adapter.request_lines = original
        for slug, row in zip(group, rows):
            if not row.get('missing'):
                found[slug] = row
    return found


def main(argv):
    if argv[:1] == ['--decode']:
        return write(json.loads((ROOT / '.runner-local' / 'remix-faces' / 'stocks.json').read_text(encoding='utf8')))
    if argv[:1] == ['--missing']:
        rom = argv[1]
        have = {p.stem for p in FACES.glob('*.png')}
        slugs = [s for s in fighter_ids() if s not in have]
    else:
        rom, slugs = argv[0], argv[1].split(',')
    folder = ROOT / '.runner-local' / 'remix-faces'
    found = dump(rom, slugs, folder)
    (folder / 'stocks.json').write_text(json.dumps(found), encoding='utf8')  # decode again without a battle: --decode
    write(found)


def write(found):
    for slug, row in found.items():
        (FACES / f'{slug}.png').write_bytes(png(square(decode(row))))
        print('wrote', slug, flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
