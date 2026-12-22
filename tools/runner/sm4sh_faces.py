"""Make the website's fighter faces (apps/web/public/faces/smash4/<slug>.png) from Smash 4's own damage-display portraits.

The game image is a ZArchive (.wua: 64 KB zstandard blocks). Inside, content/ls lists what is packed in dt00 and dt01, and
the packed file index ("RF", zlib) names every file. The portraits are ui/replace/chr/chr_00/chr_00_<name>_<costume>.nut:
one 128x128 RGBA texture each, stored in the Wii U's tiled order. Fighters that already have a face keep it.

    python sm4sh_faces.py IMAGE            write the faces of league fighters who have none
    python sm4sh_faces.py IMAGE SLUG ...   write these fighters' faces, replacing any there

Needs the zstandard and Pillow packages (this PC's own Python has them; the runner's does not).
"""
import struct
import sys
import zlib
from pathlib import Path

import zstandard
from PIL import Image

import sm4sh_catalog as catalog

FACES = Path(__file__).resolve().parents[2] / 'apps/web/public/faces/smash4'
CONTENT = '0000000000000000_v0/content/'
FOLDER = 'ui/replace/chr/chr_00/'
BLOCK = 65536
NAMES = {  # the game's own names
    'mario': 'Mario', 'donkey-kong': 'Donkey', 'link': 'Link', 'samus': 'Samus', 'yoshi': 'Yoshi', 'kirby': 'Kirby', 'fox': 'Fox',
    'pikachu': 'Pikachu', 'luigi': 'Luigi', 'captain-falcon': 'Captain', 'ness': 'Ness', 'peach': 'Peach', 'bowser': 'Koopa',
    'zelda': 'Zelda', 'sheik': 'Sheik', 'marth': 'Marth', 'ganondorf': 'Ganon', 'meta-knight': 'Metaknight', 'pit': 'Pit',
    'zero-suit-samus': 'Szerosuit', 'olimar': 'Pikmin', 'diddy-kong': 'Diddy', 'king-dedede': 'Dedede', 'ike': 'Ike',
    'lucario': 'Lucario', 'toon-link': 'Toonlink', 'charizard': 'Lizardon', 'sonic': 'Sonic', 'jigglypuff': 'Purin',
    'rosalina-and-luma': 'Rosetta', 'wii-fit-trainer': 'Wiifit', 'little-mac': 'Littlemac', 'villager': 'Murabito',
    'palutena': 'Palutena', 'robin': 'Reflet', 'bowser-jr': 'KoopaJr', 'shulk': 'Shulk', 'greninja': 'Gekkouga',
    'pac-man': 'Pacman',
}


class Archive:
    """Reads files out of a ZArchive."""
    def __init__(self, path):
        self.file = open(path, 'rb')
        self.file.seek(-144, 2)
        footer = self.file.read()
        sections = []
        for i in range(4):
            offset, size = struct.unpack_from('>QQ', footer, 16 * i)
            self.file.seek(offset)
            sections.append(self.file.read(size) if i else b'')
        _, self.records, self.names, tree = sections
        self.nodes = [struct.unpack_from('>IIIHH', tree, 16 * i) for i in range(len(tree) // 16)]
        self.files, self.zstd = {}, zstandard.ZstdDecompressor()
        self._walk(0, '')

    def _name(self, at):
        size = self.names[at]
        at += 1
        if size & 0x80:
            size = size & 0x7f | self.names[at] << 7
            at += 1
        return self.names[at:at + size].decode()

    def _walk(self, index, path):
        kind, a, b, high_size, high_offset = self.nodes[index]
        if kind >> 31:
            self.files[path] = (a | high_offset << 32, b | high_size << 32)
            return
        for child in range(a, a + b):
            self._walk(child, (path + '/' if path else '') + self._name(self.nodes[child][0] & 0x7fffffff))

    def _block(self, n):
        record = self.records[n // 16 * 40:n // 16 * 40 + 40]
        start, = struct.unpack_from('>Q', record)
        sizes = [x + 1 for x in struct.unpack_from('>16H', record, 8)]
        self.file.seek(start + sum(sizes[:n % 16]))
        data = self.file.read(sizes[n % 16])
        return data if len(data) == BLOCK else self.zstd.decompress(data, max_output_size=BLOCK)

    def read(self, path, offset=0, size=None):
        start, whole = self.files[path]
        size = whole - offset if size is None else min(size, whole - offset)
        at, end, parts = start + offset, start + offset + size, []
        while at < end:
            take = min(end - at, BLOCK - at % BLOCK)
            parts.append(self._block(at // BLOCK)[at % BLOCK:at % BLOCK + take])
            at += take
        return b''.join(parts)


def index(data):
    """{path: (offset in its packed folder, packed size, size)} from the game's file index."""
    data = data[:0x80] + zlib.decompress(data[0x80:])
    strings, _, count = struct.unpack_from('<III', data, 0x20)
    segments, = struct.unpack_from('<I', data, strings)
    text = data[strings + 4:strings + 4 + segments * 0x2000]
    at = strings + 4 + segments * 0x2000
    kinds, = struct.unpack_from('<I', data, at)
    string = lambda o: text[o:text.index(b'\0', o)].decode('latin1')
    endings = [string(o) for o in struct.unpack_from(f'<{kinds}I', data, at + 4)]
    parents, found = [], {}
    for i in range(count):
        offset, name, packed, size, _, flags = struct.unpack_from('<6I', data, 0x80 + 24 * i)
        o = name & 0xfffff
        if name & 0x800000:  # starts like an earlier name: a length and a distance back
            back, = struct.unpack_from('<H', text, o)
            start = o - ((back & 0xe0) >> 6 << 8 | back >> 8)
            word = text[start:start + (back & 0x1f) + 4].decode('latin1') + string(o + 2)
        else:
            word = string(o)
        depth = flags & 0xff
        parents = parents[:depth - 1] if depth else []
        parents.append(word + endings[name >> 24])
        found[''.join(parents)] = (offset, packed, size)
    return found


def tiled(x, y, pitch, swizzle):
    """Where a 32-bit pixel sits in a Wii U texture (GX2 tile mode 4)."""
    bit = lambda v, n: v >> n & 1
    pixel = bit(x, 0) | bit(x, 1) << 1 | bit(y, 0) << 2 | bit(x, 2) << 3 | bit(y, 1) << 4 | bit(y, 2) << 5
    pipe = (y >> 3 ^ x >> 3) & 1
    bank = (y >> 5 ^ x >> 3) & 1 | 2 * ((y >> 4 ^ x >> 4) & 1)
    place = pipe + 2 * bank ^ (swizzle >> 8 & 1) + 2 * (swizzle >> 9 & 3)
    offset = 4 * pixel + ((x // 32 + pitch // 32 * (y // 16)) * 2048 >> 3)
    return (place >> 1) << 9 | (place & 1) << 8 | offset & 255 | (offset & ~255) << 3


def picture(nut):
    width, height = struct.unpack_from('>HH', nut, 0x24)
    surface = struct.unpack_from('>16I', nut, 0x10 + struct.unpack_from('>I', nut, 0x38)[0])
    if nut[:4] != b'NTWU' or nut[0x23] != 14 or surface[12] != 4:
        raise ValueError('not the RGBA portrait this expects')
    start = 0x10 + struct.unpack_from('>I', nut, 0x30)[0]
    pixels = bytearray()
    for y in range(height):
        for x in range(width):
            at = start + tiled(x, y, surface[15], surface[13])
            pixels += nut[at:at + 4]
    return Image.frombytes('RGBA', (width, height), bytes(pixels))


def main(image, *slugs):
    league = {catalog.FIGHTERS[kind][1] for kind in catalog.POOL}
    slugs = slugs or sorted(s for s in league if not (FACES / f'{s}.png').exists())
    unknown = set(slugs) - set(NAMES)
    if unknown:
        raise SystemExit(f'No portrait name for {sorted(unknown)}')
    archive = Archive(image)
    listing = archive.read(CONTENT + 'ls')
    packs = [struct.unpack_from('<IIIHH', listing, 8 + 16 * i) for i in range(struct.unpack_from('<I', listing, 4)[0])]
    at = next(p for p in packs if p[2] and archive.read(CONTENT + f'dt{p[3]:02d}', p[1], 4) == b'RF\x06\0')
    files = index(archive.read(CONTENT + f'dt{at[3]:02d}', at[1], at[2]))
    pack, = [p for p in packs if p[2] == files[FOLDER][1]]
    for slug in slugs:
        offset, size, _ = files[f'{FOLDER}chr_00_{NAMES[slug]}_01.nut']
        nut = zlib.decompress(archive.read(CONTENT + f'dt{pack[3]:02d}', pack[1] + offset, size))
        picture(nut).save(FACES / f'{slug}.png', optimize=True)
        print(slug)


if __name__ == '__main__':
    main(*sys.argv[1:])
