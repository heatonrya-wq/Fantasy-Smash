"""Make the website's fighter faces (apps/web/public/faces/ultimate/<slug>.png) from Ultimate's own 128x128 portraits.

The portraits are ui/replace/chara/chara_0/chara_0_<name>_<costume>.bntx in the game's data.arc (ui/replace_patch for the
fighters that came as DLC). This reads them straight out of the player's own game and update files, with the console keys
the runner's Eden already has. No key is written or shown, and nothing but the portraits is taken. Fighters that already
have a face keep it. A named Mii build only has its class's portrait here; its own face comes from --screen.

    python ultimate_faces.py GAMES            write the faces of league fighters who have none. GAMES holds base and update
    python ultimate_faces.py GAMES SLUG ...   write these fighters' faces, replacing any there
    python ultimate_faces.py --screen SLUG LEFT TOP SIZE PNG PNG PNG    the square of the portrait beside a fighter's damage,
                                     from screenshots of the start of a battle

Needs the zstandard, cryptography and Pillow packages (this PC's own Python has them; the runner's does not).
"""
import bisect
import io
import struct
import sys
import zlib
from pathlib import Path

import zstandard
from cryptography.hazmat.primitives.ciphers import Cipher, algorithms, modes
from PIL import Image

import export_brawl_catalog
import ultimate_catalog as catalog
import ultimate_eden as eden
import ultimate_setup as setup

FACES = Path(__file__).resolve().parents[2] / 'apps/web/public/faces/ultimate'
PORTRAITS = ('ui/replace/chara/chara_0/chara_0_{}_00.bntx', 'ui/replace_patch/chara/chara_0/chara_0_{}_00.bntx')
SIZE = 128


class Part:
    """Some bytes of a file, or of another part."""
    def __init__(self, source, offset, size):
        self.source, self.offset, self.size = source, offset, size

    def read(self, offset, size):
        return self.source.read(self.offset + offset, max(0, min(size, self.size - offset)))


class Disk:
    def __init__(self, path):
        self.file = open(path, 'rb')

    def read(self, offset, size):
        self.file.seek(offset)
        return self.file.read(size)


def decrypt(key, mode, data):
    return Cipher(algorithms.AES(key), mode).decryptor().update(data)


class Counter:
    """An encrypted section, read from any place in it."""
    def __init__(self, source, start, size, key, high):
        self.source, self.start, self.size, self.key, self.high = source, start, size, key, high

    def read(self, offset, size, high=None):
        size = max(0, min(size, self.size - offset))
        at = offset & ~15
        skip = offset - at
        data = self.source.read(self.start + at, skip + size + 15 & ~15)
        counter = (high or self.high) + (self.start + at >> 4).to_bytes(8, 'big')
        return decrypt(self.key, modes.CTR(counter), data)[skip:skip + size]


class Program:
    """The game's program file inside an .nsp."""
    def __init__(self, path, keys):
        files = self._files(Disk(path))
        tickets = {name[:-4]: part.read(0x180, 16) for name, part in files.items() if name.endswith('.tik')}
        for name, part in files.items():
            if name.endswith('.nca') and not name.endswith('.cnmt.nca') and self._open(part, keys, tickets):
                return
        raise SystemExit(f'No program in {path}')

    @staticmethod
    def _files(disk):
        _, count, length, _ = struct.unpack('<4sIII', disk.read(0, 16))
        entries, names = disk.read(16, 24 * count), disk.read(16 + 24 * count, length)
        found = {}
        for i in range(count):
            offset, size, name, _ = struct.unpack_from('<QQII', entries, 24 * i)
            found[names[name:names.index(b'\0', name)].decode()] = Part(disk, 16 + 24 * count + length + offset, size)
        return found

    def _open(self, part, keys, tickets):
        raw, head = part.read(0, 0xC00), b''
        for i in range(0, len(raw), 0x200):
            head += decrypt(bytes.fromhex(keys['header_key']), modes.XTS((i // 0x200).to_bytes(16, 'big')), raw[i:i + 0x200])
        if head[0x200:0x204] != b'NCA3' or head[0x205] != 0:
            return False
        generation, rights = max(max(head[0x206], head[0x220]) - 1, 0), head[0x230:0x240]
        if any(rights):
            key = decrypt(bytes.fromhex(keys[f'titlekek_{generation:02x}']), modes.ECB(), tickets[rights.hex()])
        else:
            kind = ('application', 'ocean', 'system')[head[0x207]]
            key = decrypt(bytes.fromhex(keys[f'key_area_key_{kind}_{generation:02x}']), modes.ECB(), head[0x300:0x340])[0x20:0x30]
        self.sections = []
        for i in range(4):
            start, end = struct.unpack_from('<II', head, 0x240 + 16 * i)
            info = head[0x400 + 0x200 * i:0x600 + 0x200 * i]
            if end and info[3] == 3:  # RomFS
                self.sections.append((Counter(part, start * 0x200, (end - start) * 0x200, key, info[0x140:0x148][::-1]), info))
        return True

    def files(self, base=None):
        """The RomFS section and, for an update, what it changes in base's."""
        section, info = max(self.sections, key=lambda s: s[0].size)
        return Romfs(Part(Patched(section, info, base) if base else section, *struct.unpack_from('<QQ', info, 0x18 + 0x18 * 5)))


class Patched:
    """An update's section: ranges that come from the update or from the base game."""
    def __init__(self, section, info, base):
        self.section, self.base = section, base
        move_at, move_size = struct.unpack_from('<QQ', info, 0x100)
        high_at, high_size = struct.unpack_from('<QQ', info, 0x120)
        self.size, = struct.unpack_from('<Q', section.read(move_at, 16), 8)
        self.moves = self._table(section.read(move_at, move_size), '<QQI')
        self.highs = [(place, value) for place, _, value in self._table(section.read(high_at, high_size), '<QII')]
        self.move_keys, self.high_keys = [m[0] for m in self.moves], [h[0] for h in self.highs]

    @staticmethod
    def _table(data, form):
        rows, size = [], struct.calcsize(form)
        for bucket in range(struct.unpack_from('<I', data, 4)[0]):
            at = 0x4000 * (bucket + 1)
            rows += [struct.unpack_from(form, data, at + 16 + size * i) for i in range(struct.unpack_from('<I', data, at + 4)[0])]
        return rows

    @staticmethod
    def _pieces(keys, offset, size, whole):
        while size > 0:
            i = bisect.bisect_right(keys, offset) - 1
            take = min(size, (keys[i + 1] if i + 1 < len(keys) else whole) - offset)
            yield i, offset, take
            offset, size = offset + take, size - take

    def read(self, offset, size):
        parts = []
        for i, at, take in self._pieces(self.move_keys, offset, min(size, self.size - offset), self.size):
            place, source, patched = self.moves[i]
            source += at - place
            if not patched:
                parts.append(self.base.read(source, take))
                continue
            for j, inner, length in self._pieces(self.high_keys, source, take, 1 << 62):
                parts.append(self.section.read(inner, length, self.section.high[:4] + self.highs[j][1].to_bytes(4, 'big')))
        return b''.join(parts)


class Romfs:
    def __init__(self, source):
        head = struct.unpack('<10Q', source.read(0, 80))
        self.source, self.start, self.table = source, head[9], source.read(head[7], head[8])

    def open(self, name):
        """A file by name, anywhere in the game (names are unique among the ones wanted here)."""
        at = 0
        while at < len(self.table):
            _, _, offset, size, _, length = struct.unpack_from('<IIQQII', self.table, at)
            if self.table[at + 32:at + 32 + length] == name.encode():
                return Part(self.source, self.start + offset, size)
            at += 32 + (length + 3 & ~3)
        raise SystemExit(f'No {name} in the game')


class Archive:
    """data.arc: files by path. The layout is from jam1garner's smash-arc."""
    def __init__(self, source):
        self.source, self.zstd = source, zstandard.ZstdDecompressor()
        head = struct.unpack('<6Q', source.read(0, 48))
        self.files = head[2]
        _, size, packed, _ = struct.unpack('<4I', source.read(head[4], 16))
        self.tables = t = self.zstd.decompress(source.read(head[4] + 16, packed), max_output_size=size)
        f = struct.unpack_from('<14IBBHIII2III', t, 0)
        extra_folders, extra_files, extra_infos, extra_datas = f[18], f[19], f[22], f[23]
        at = 0x100
        languages = struct.unpack_from('<4I', t, at)
        at += 16 + 12 * languages[0] + 20 * languages[1] + 4 * languages[2] + 16 * languages[3]
        count, self.bucket_count = struct.unpack_from('<2I', t, at)
        self.buckets = at + 8
        self.lookup = self.buckets + 8 * self.bucket_count
        self.paths = self.lookup + 8 * count
        self.indices = self.paths + 32 * f[1]
        self.offsets = self.indices + 8 * f[2] + 60 * f[3]
        self.infos = self.offsets + 28 * (f[4] + f[9] + extra_folders) + 8 * f[5]
        self.subs = self.infos + 16 * (f[6] + f[10] + extra_files)
        self.datas = self.subs + 12 * (f[7] + f[10] + extra_infos)

    def read(self, path, region=2):
        """The file, or None when the game has none by that name."""
        wanted, t = setup.hash40(path), self.tables
        start, count = struct.unpack_from('<2I', t, self.buckets + 8 * (wanted % self.bucket_count))
        found = [value >> 40 for value in struct.unpack_from(f'<{count}Q', t, self.lookup + 8 * start) if value & 0xFFFFFFFFFF == wanted]
        if not found:
            return None
        index, = struct.unpack_from('<Q', t, self.paths + 32 * found[0])
        info, = struct.unpack_from('<I', t, self.indices + 8 * (index >> 40) + 4)
        _, _, sub, flags = struct.unpack_from('<4I', t, self.infos + 16 * info)
        sub += region if flags >> 15 & 1 else 2 if flags >> 16 & 1 else 0
        folder, data, _ = struct.unpack_from('<3I', t, self.subs + 12 * sub)
        base, = struct.unpack_from('<Q', t, self.offsets + 28 * folder)
        offset, packed, size, kind = struct.unpack_from('<4I', t, self.datas + 16 * data)
        raw = self.source.read(self.files + base + (offset << 2), packed)
        return self.zstd.decompress(raw, max_output_size=size) if kind & 1 else raw


def picture(bntx):
    """A BC7 texture, out of the Switch's block order: 64x8 byte tiles, 2 ** high of them stacked."""
    at = bntx.index(b'BRTI')
    kind, = struct.unpack_from('<I', bntx, at + 0x1C)
    width, height = struct.unpack_from('<II', bntx, at + 0x24)
    high = 1 << struct.unpack_from('<I', bntx, at + 0x34)[0]
    data, = struct.unpack_from('<Q', bntx, struct.unpack_from('<Q', bntx, at + 0x70)[0])
    if kind >> 8 != 0x20:
        raise ValueError('not the BC7 portrait this expects')
    across, down = (width + 3) // 4, (height + 3) // 4
    pitch, pixels = (across * 16 + 63) // 64, bytearray()
    for y in range(down):
        for x in range(0, across * 16, 16):
            tile = (y // (8 * high) * pitch * high + x // 64 * high + y % (8 * high) // 8) * 512
            place = data + tile + (x % 64 // 32 << 8) + (y % 8 // 2 << 6) + (x % 32 // 16 << 5) + (y % 2 << 4)
            pixels += bntx[place:place + 16]
    dds = b'DDS ' + struct.pack('<7I44x', 124, 0x1007, height, width, len(pixels), 0, 1) + struct.pack('<2I4s5I', 32, 4, b'DX10', *[0] * 5)
    dds += struct.pack('<5I', 0x1000, 0, 0, 0, 0) + struct.pack('<5I', 98, 3, 0, 1, 0)
    return Image.open(io.BytesIO(dds + pixels)).convert('RGBA')


def open_game(games):
    lines = (line.partition('=') for line in (eden.user() / 'keys' / 'prod.keys').read_text().splitlines())
    keys = {name.strip().lower(): value.strip() for name, sep, value in lines if sep}
    base, update = (Program(next((Path(games) / folder).glob('*.nsp')), keys) for folder in ('base', 'update'))
    section = max(base.sections, key=lambda s: s[0].size)[0]
    return Archive(update.files(section).open('data.arc'))


def league():
    """slug -> fighter ID."""
    return {catalog.SLUGS.get(kind) or export_brawl_catalog.slug(name): kind for kind, name in catalog.FIGHTERS.items()}


def main(games, *slugs):
    fighters = league()
    slugs = slugs or sorted(s for s, kind in fighters.items() if kind not in catalog.MII_BUILDS and not (FACES / f'{s}.png').exists())
    unknown = set(slugs) - set(fighters)
    if unknown:
        raise SystemExit(f'Not Ultimate fighters: {sorted(unknown)}')
    archive = open_game(games)
    for slug in slugs:
        name = setup.UI_CHARA[catalog.fighter_kind(fighters[slug])]
        data = next(filter(None, (archive.read(path.format(name)) for path in PORTRAITS)))
        picture(data).resize((SIZE, SIZE), Image.LANCZOS).save(FACES / f'{slug}.png', optimize=True)
        print(slug)


def filled(size, allowed, starts):
    """The allowed pixels reached from the starting ones."""
    seen, line = set(), [at for at in starts if at in allowed]
    while line:
        at = line.pop()
        if at in seen:
            continue
        seen.add(at)
        line += [near for near in ((at[0] + 1, at[1]), (at[0] - 1, at[1]), (at[0], at[1] + 1), (at[0], at[1] - 1)) if near in allowed and near not in seen]
    return seen


def cut(slug, left, top, size, *pngs):
    """A fighter's portrait beside its damage, from a few screenshots of the same unhurt fighter: the stage behind it changes
    between them and the card is its team's flat red or blue, so both go and the fighter stays."""
    left, top, size = int(left), int(top), int(size)
    if slug not in league():
        raise SystemExit(f'Not an Ultimate fighter: {slug}')
    shots = [Image.open(png).convert('RGB').crop((left, top, left + size, top + size)).load() for png in pngs]
    everywhere = [(x, y) for x in range(size) for y in range(size)]
    color = {at: tuple(sorted(shot[at][c] for shot in shots)[len(shots) // 2] for c in range(3)) for at in everywhere}
    cards = [{at for at, (r, g, b) in color.items() if abs(r - 225) < 30 and abs(g - 32) < 28 and abs(b - 45) < 30},
             {at for at, (r, g, b) in color.items() if r < 18 and abs(g - 108) < 26 and abs(b - 212) < 28}]
    behind = max(cards, key=len) | {at for at in everywhere if any(max(s[at][c] for s in shots) - min(s[at][c] for s in shots) > 40 for c in range(3))}
    left_over = set(everywhere) - filled(size, behind, [(x, y) for x, y in everywhere if y == 0 or x in (0, size - 1)])
    fighter = set()
    while left_over:  # the biggest piece is the fighter, the rest is specks
        piece = filled(size, left_over, [next(iter(left_over))])
        left_over -= piece
        fighter = max(fighter, piece, key=len)
    face = Image.new('RGBA', (size, size))
    for at in everywhere:
        face.putpixel(at, (*color[at], 255 if at in fighter else 0))
    face.resize((SIZE, SIZE), Image.LANCZOS).save(FACES / f'{slug}.png', optimize=True)


if __name__ == '__main__':
    cut(*sys.argv[2:]) if sys.argv[1:2] == ['--screen'] else main(*sys.argv[1:])
