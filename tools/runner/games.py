"""Every game the runner can play, and what the local tools need to show and check for each.

Catalog IDs are the game's own internal IDs, as in the site's catalog (apps/api/src/seed/catalog.ts).
Adapters using fixed addresses pin the game image to the tested revision.
"""

import hashlib
import json
import os
from dataclasses import dataclass, field
from pathlib import Path

import remix_catalog
import sm4sh3ds_catalog
import sm4sh_catalog
import ultimate_catalog

ROOT = Path(__file__).resolve().parents[2]


FINGERPRINTS = ROOT / '.runner-local' / 'fingerprints.json'  # disc images are gigabytes: hashed again only when they change


def sha256(path):
    path = Path(path)
    stat = path.stat()
    big = stat.st_size > 1 << 30
    key = f'{path.resolve()}|{stat.st_size}|{stat.st_mtime_ns}'
    if big:
        try:
            known = json.loads(FINGERPRINTS.read_text(encoding='utf8'))
        except (OSError, ValueError):
            known = {}
        if key in known:
            return known[key]
    digest = hashlib.sha256()
    with open(path, 'rb') as file:
        for block in iter(lambda: file.read(1 << 20), b''):
            digest.update(block)
    found = digest.hexdigest()
    if big:
        try:
            known = json.loads(FINGERPRINTS.read_text(encoding='utf8'))
        except (OSError, ValueError):
            known = {}
        known[key] = found
        FINGERPRINTS.parent.mkdir(parents=True, exist_ok=True)
        partial = FINGERPRINTS.with_name(f'fingerprints.{os.getpid()}.json')
        partial.write_text(json.dumps(known, indent=1), encoding='utf8')
        os.replace(partial, FINGERPRINTS)
    return found


@dataclass(frozen=True)
class Game:
    id: str
    name: str
    image_label: str  # what Ryan chooses, in words
    image_kinds: tuple  # file extensions, lower case
    characters: list  # names, by internal ID
    stages: dict  # internal ID: name
    items: dict = field(default_factory=dict)  # internal ID: name
    item_frequencies: tuple = ('off',)
    levels: range = range(1, 10)
    stocks: range = range(1, 100)
    pinned: str = None  # the one accepted image fingerprint, if any
    ready: bool = True  # False until its adapter is built: shown, but can't be played
    wide: bool = False  # a 16:9 picture; the others are 4:3
    pool: tuple = None  # the IDs that are fighters, when some IDs in characters are not

    @property
    def fighter_ids(self):
        return list(self.pool) if self.pool else list(range(len(self.characters)))

    def check_image(self, path):
        """Raises ValueError unless this file can be this game's image. Returns its fingerprint."""
        path = Path(path)
        if path.suffix.lower() not in self.image_kinds or not path.is_file():
            raise ValueError(f'Choose {self.image_label}.')
        found = sha256(path)
        if self.pinned and found != self.pinned:
            raise ValueError(f'Choose {self.image_label}.')
        return found

    def adapter(self, image, **options):
        if self.id == 'melee':
            from melee_adapter import MeleeAdapter
            return MeleeAdapter(ROOT / '.runner-local/mainline-beta21/app/Slippi_Dolphin.exe', image, **options)
        if self.id == 'ssb64':
            from ssb64_adapter import Ssb64Adapter
            return Ssb64Adapter(image, **options)
        if self.id == 'smash-remix':
            from ssb64_adapter import RemixAdapter
            return RemixAdapter(image, **options)
        if self.id == 'brawl':
            from brawl_adapter import BrawlAdapter
            return BrawlAdapter(image, **options)
        if self.id == 'project-m':
            from projectm_adapter import ProjectMAdapter
            return ProjectMAdapter(image, **options)
        if self.id == 'smash4':
            from sm4sh_adapter import Sm4shAdapter
            return Sm4shAdapter(image, **options)
        if self.id == 'smash4-3ds':
            from sm4sh3ds_adapter import Sm4sh3dsAdapter
            return Sm4sh3dsAdapter(image, **options)
        if self.id == 'ultimate':
            from ultimate_adapter import UltimateAdapter
            return UltimateAdapter(image, **options)
        if self.id == 'fake':
            from fake_adapter import FakeAdapter
            return FakeAdapter(image, **options)
        raise ValueError(f'{self.name} can’t be played yet')


def _melee():
    import batch
    from match_codes import ITEM_FREQUENCY
    from melee_adapter import DISC_SHA256
    return Game('melee', 'Super Smash Bros. Melee', 'an unmodified Melee NTSC 1.02 ISO', ('.iso',), batch.CHARACTER_NAMES,
                {stage: batch.STAGE_NAMES[stage] for stage in batch.STAGES}, {item: batch.ITEM_NAMES[item] for item in batch.ITEMS},
                tuple(ITEM_FREQUENCY), pinned=DISC_SHA256)


# Smash 64's own IDs (ssb-decomp-re: FTKind, GRKind and ITKind). Items 4 and up can be switched on; 0 to 3 are containers.
SSB64 = Game('ssb64', 'Super Smash Bros.', 'the Super Smash Bros. (USA) N64 ROM', ('.z64',),
             ['Mario', 'Fox', 'Donkey Kong', 'Samus', 'Luigi', 'Link', 'Yoshi', 'Captain Falcon', 'Kirby', 'Pikachu', 'Jigglypuff', 'Ness'],
             {0: "Peach's Castle", 1: 'Sector Z', 2: 'Kongo Jungle', 3: 'Planet Zebes', 4: 'Hyrule Castle', 5: "Yoshi's Island",
              6: 'Dream Land', 7: 'Saffron City', 8: 'Mushroom Kingdom'},
             {4: 'Maxim Tomato', 5: 'Heart Container', 6: 'Star', 7: 'Beam Sword', 8: 'Home-Run Bat', 9: 'Fan', 10: 'Star Rod',
              11: 'Ray Gun', 12: 'Fire Flower', 13: 'Hammer', 14: 'Motion-Sensor Bomb', 15: 'Bob-omb', 16: 'Bumper',
              17: 'Green Shell', 18: 'Red Shell', 19: 'Poké Ball'},
             ('off', 'very_low', 'low', 'medium', 'high', 'very_high'), range(1, 10), range(1, 100),
             pinned='15592e79d3c5295cef4371d4992f0bd25bec2102fc29644c93e682f7ea99ef3d')

# Smash Remix 2.0.1, a separate build patched onto the US ROM above (patch MD5 check f7c52568..., result MD5 2b2d6b29...).
# IDs from Remix's own source (src/Character.asm and Stages.asm at tag 2.0.1); stage IDs confirmed from the ROM's name table.
# Index = internal ID. Non-fighter slots keep their source names so the IDs line up.
REMIX = Game('smash-remix', 'Smash Remix', 'the Smash Remix 2.0.1 ROM patched from the US ROM', ('.z64',),
             SSB64.characters + ['Master Hand', 'Metal Mario']
             + ['Polygon ' + name for name in SSB64.characters] + ['Giant Donkey Kong', 'Random', 'None',
                'Falco', 'Ganondorf', 'Young Link', 'Dr. Mario', 'Wario', 'Dark Samus', 'E Link', 'J Samus', 'J Ness', 'Lucas',
                'J Link', 'J Captain Falcon', 'J Fox', 'J Mario', 'J Luigi', 'J Donkey Kong', 'E Pikachu', 'J Jigglypuff',
                'E Jigglypuff', 'J Kirby', 'J Yoshi', 'J Pikachu', 'E Samus', 'Bowser', 'Giga Bowser', 'Mad Piano', 'Wolf',
                'Conker', 'Mewtwo', 'Marth', 'Sonic', 'Sandbag', 'Super Sonic', 'Sheik', 'Marina', 'Dedede', 'Goemon', 'Peppy',
                'Slippy', 'Banjo & Kazooie', 'Metal Luigi', 'Ebisumaru', 'Dragon King', 'Crash', 'Peach', 'Roy', 'Dr. Luigi',
                'Lanky Kong'],
             dict(remix_catalog.STAGES), {**SSB64.items, **remix_catalog.CUSTOM_ITEMS}, SSB64.item_frequencies, range(1, 10), range(1, 100),
             pinned='7efec9e0983656bb0219a23c511cd1505a5f84d524e50ad4284dc1c7eb4d1403')

# Brawl's own IDs, from BrawlHeaders (gm_lib.h: gmCharacterKind, srStageKind). Index = gmCharacterKind. Popo and Nana, and
# Pokémon Trainer's tag-team versions of each Pokémon, are not fighters of their own; the pool leaves them out.
BRAWL = Game('brawl', 'Super Smash Bros. Brawl', 'the Super Smash Bros. Brawl (USA) disc image', ('.rvz', '.iso', '.wbfs'),
             ['Mario', 'Donkey Kong', 'Link', 'Samus', 'Zero Suit Samus', 'Yoshi', 'Kirby', 'Fox', 'Pikachu', 'Luigi',
              'Captain Falcon', 'Ness', 'Bowser', 'Peach', 'Zelda', 'Sheik', 'Ice Climbers', 'Popo', 'Nana', 'Marth',
              'Mr. Game & Watch', 'Falco', 'Ganondorf', 'Wario', 'Meta Knight', 'Pit', 'Olimar', 'Lucas', 'Diddy Kong',
              'Charizard (Trainer)', 'Charizard', 'Squirtle (Trainer)', 'Squirtle', 'Ivysaur (Trainer)', 'Ivysaur',
              'King Dedede', 'Lucario', 'Ike', 'R.O.B.', 'Jigglypuff', 'Toon Link', 'Wolf', 'Snake', 'Sonic'],
             {0x01: 'Battlefield', 0x02: 'Final Destination', 0x03: 'Delfino Plaza', 0x04: "Luigi's Mansion",
              0x05: 'Mushroomy Kingdom', 0x06: 'Mario Circuit', 0x07: '75m', 0x08: 'Rumble Falls', 0x09: 'Pirate Ship',
              0x0B: 'Norfair', 0x0C: 'Frigate Orpheon', 0x0D: "Yoshi's Island", 0x0E: 'Halberd', 0x13: 'Lylat Cruise',
              0x14: 'Pokémon Stadium 2', 0x15: 'Spear Pillar', 0x16: 'Port Town Aero Dive', 0x17: 'Summit', 0x18: 'Flat Zone 2',
              0x19: 'Castle Siege', 0x1C: 'WarioWare, Inc.', 0x1D: 'Distant Planet', 0x1E: 'Skyworld', 0x1F: 'Mario Bros.',
              0x20: 'New Pork City', 0x21: 'Smashville', 0x22: 'Shadow Moses Island', 0x23: 'Green Hill Zone', 0x24: 'PictoChat',
              0x25: 'Hanenbow', 0x29: 'Temple', 0x2A: "Yoshi's Island (Melee)", 0x2B: 'Jungle Japes', 0x2C: 'Onett',
              0x2D: 'Green Greens', 0x2E: 'Pokémon Stadium', 0x2F: 'Rainbow Cruise', 0x30: 'Corneria', 0x31: 'Big Blue',
              0x32: 'Brinstar', 0x33: 'Bridge of Eldin'},
             {15: 'Screw Attack', 16: 'Franklin Badge', 17: 'Team Healer', 18: 'Soccer Ball', 19: 'Unira', 20: 'Spring',
              21: 'Bumper', 22: 'Banana Peel', 23: 'Green Shell', 24: 'Mr. Saturn', 25: 'Hothead', 26: 'Pitfall', 27: 'Smoke Ball',
              28: 'Freezie', 29: 'Deku Nut', 30: 'Smart Bomb', 31: 'Gooey Bomb', 32: 'Motion-Sensor Bomb', 33: 'Bob-omb',
              34: 'Cracker Launcher', 35: 'Fire Flower', 36: 'Ray Gun', 37: 'Super Scope', 38: 'Golden Hammer', 39: 'Hammer',
              40: 'Star Rod', 41: 'Lip\'s Stick', 42: 'Fan', 43: 'Home-Run Bat', 44: 'Beam Sword', 45: 'Lightning', 46: 'Timer',
              47: 'Superspicy Curry', 48: 'Bunny Hood', 49: 'Metal Box', 50: 'Super Star', 51: 'Warp Star', 52: 'Poison Mushroom',
              53: 'Super Mushroom', 54: 'Dragoon Parts', 55: 'Heart Container', 56: 'Maxim Tomato', 57: 'Food', 58: 'Sandbag',
              59: 'Blast Box', 61: 'Poké Ball', 62: 'Assist Trophy', 63: 'Smash Ball'}, ('off', 'low', 'medium', 'high'), range(1, 10), range(1, 100),
             pinned='f25c2ae49c1a35de91e0f4a44715d2c1a92ecbb5acd3240d5d036b749d202028',
             pool=tuple(range(0x11)) + tuple(range(0x13, 0x1D)) + (0x1E, 0x20, 0x22) + tuple(range(0x23, 0x2C)))

# Project M 3.6+mf runs on the same Brawl disc (projectm_files.py) and keeps Brawl's fighter, stage and item IDs. Roy and
# Mewtwo take two of the character kinds after Brawl's own (read from the game's own table, 0x80AD8258, December 22, 2026).
# Its stage select shows 41 arenas under these names, each in the slot of a Brawl stage, plus the Training Room, which is
# left out. The picture is 16:9.
PROJECT_M = Game('project-m', 'Project M', BRAWL.image_label, BRAWL.image_kinds,
                 {**dict(enumerate(BRAWL.characters)), 0x32: 'Roy', 0x33: 'Mewtwo'},
                 {0x01: 'Battlefield', 0x02: 'Final Destination', 0x03: "Delfino's Secret", 0x04: "Luigi's Mansion",
                  0x05: 'Metal Cavern', 0x06: "Bowser's Castle", 0x07: 'Kongo Jungle', 0x08: 'Rumble Falls', 0x09: 'Pirate Ship',
                  0x0B: 'Norfair', 0x0C: 'Frigate Orpheon', 0x0D: "Yoshi's Island", 0x0E: 'Halberd', 0x13: 'Lylat Cruise',
                  0x14: 'Saffron City', 0x15: 'Spear Pillar', 0x16: 'Port Town Aero Dive', 0x17: 'Infinite Glacier',
                  0x18: 'Flat Zone 2', 0x19: 'Castle Siege', 0x1C: 'Wario Land', 0x1D: 'Distant Planet', 0x1E: 'Skyworld',
                  0x1F: 'Fountain of Dreams', 0x20: 'Fourside', 0x21: 'Smashville', 0x22: 'Shadow Moses Island',
                  0x23: 'Green Hill Zone', 0x24: 'PictoChat', 0x25: 'Hanenbow', 0x29: 'Temple', 0x2A: "Yoshi's Story",
                  0x2B: 'Jungle Japes', 0x2C: 'Onett', 0x2D: 'Dreamland', 0x2E: 'Pokémon Stadium 2', 0x2F: "Peach's Castle",
                  0x30: 'Corneria', 0x31: 'Big Blue', 0x32: 'Brinstar', 0x33: 'Hyrule Castle'},
                 BRAWL.items, BRAWL.item_frequencies, BRAWL.levels, BRAWL.stocks, wide=True, pinned=BRAWL.pinned,
                 pool=(*BRAWL.pool, 0x32, 0x33))

# Smash 4 for Wii U's own IDs (sm4sh_catalog.py): fighter kinds, stage IDs and item IDs as the game numbers them. The image
# is the USA Rev 10 .wua (base game v16, no update or DLC). Only fighters on this save's character select can play.
SMASH4 = Game('smash4', 'Super Smash Bros. for Wii U', 'the Super Smash Bros. for Wii U (USA) .wua', ('.wua',),
              {kind: name for kind, (name, _) in sm4sh_catalog.FIGHTERS.items()},
              {stage: name for stage, (name, _, _) in sm4sh_catalog.STAGES.items()},
              {item: name for item, (name, _, _) in sm4sh_catalog.ITEMS.items()}, ('off', 'low', 'medium', 'high'),
              range(1, 10), range(1, 100), pinned='89698503fd84177e7f2ca08c0f229ccf7591794ed571f13623b90a7c50d87b08',
              wide=True, pool=sm4sh_catalog.POOL)

# Smash 4 for 3DS's own IDs (sm4sh3ds_catalog.py): the Wii U fighter kinds, its own stage IDs, and items numbered by their
# bit in the rules' item switch. The image is the decrypted USA Rev 11 cartridge dump (.3ds), no update or DLC. Its item
# switch has no frequency, only on and off, and its top screen is 5:3, shown as wide.
SMASH4_3DS = Game('smash4-3ds', 'Super Smash Bros. for Nintendo 3DS', 'the decrypted Super Smash Bros. for Nintendo 3DS (USA) .3ds',
                  ('.3ds', '.cci'), {kind: name for kind, (name, _) in sm4sh3ds_catalog.FIGHTERS.items()},
                  {stage: name for stage, (name, _, _) in sm4sh3ds_catalog.STAGES.items()},
                  {item: name for item, (name, _, _) in sm4sh3ds_catalog.ITEMS.items()}, ('off', 'on'),
                  range(1, 10), range(1, 100), pinned='cbfd4403f1346d80f002fe14f732b95277161b47eefa3115df0f26d2c16e6da7',
                  wide=True, pool=sm4sh3ds_catalog.POOL)

# Ultimate 13.0.5's own IDs (ultimate_catalog.py): FIGHTER_KIND for fighters, made-up IDs from 1001 for named Mii builds.
# The image is the base game NSP; Eden finds the 13.0.5 update and the DLC beside it. Its fingerprint isn't pinned: the plugin
# refuses any game version but 13.0.5 and the adapter checks what it reads.
ULTIMATE = Game('ultimate', 'Super Smash Bros. Ultimate', 'the Super Smash Bros. Ultimate base game NSP', ('.nsp', '.xci'),
                dict(ultimate_catalog.FIGHTERS), dict(ultimate_catalog.STAGES),
                {kind: name for kind, name in ultimate_catalog.ITEMS.items()}, ('off', 'low', 'medium', 'high'),
                range(1, 10), range(1, 100), wide=True, pool=ultimate_catalog.POOL)

FAKE = Game('fake', 'Test game', 'a test image', ('.fake',), ['Red One', 'Red Two', 'Blue One', 'Blue Two', 'Spare'], {1: 'Test Stage'},
            {1: 'Test Item'}, ('off', 'low'), range(1, 10), range(1, 10))

_cache = {}


def get(game_id):
    if game_id not in _cache:
        if game_id == 'melee':
            _cache[game_id] = _melee()
        elif game_id == 'ssb64':
            _cache[game_id] = SSB64
        elif game_id == 'smash-remix':
            _cache[game_id] = REMIX
        elif game_id == 'brawl':
            _cache[game_id] = BRAWL
        elif game_id == 'project-m':
            _cache[game_id] = PROJECT_M
        elif game_id == 'smash4':
            _cache[game_id] = SMASH4
        elif game_id == 'smash4-3ds':
            _cache[game_id] = SMASH4_3DS
        elif game_id == 'ultimate':
            _cache[game_id] = ULTIMATE
        elif game_id == 'fake':
            _cache[game_id] = FAKE
        else:
            raise ValueError(f'Unknown game {game_id}')
    return _cache[game_id]


def playable():
    """The games shown in the local tools, in order. The test game is only for tests."""
    installed = [get('melee')]
    if (ROOT / '.runner-local/bizhawk/app/EmuHawk.exe').is_file():
        installed += [get('ssb64'), get('smash-remix')]  # both run in the same BizHawk
    if (ROOT / '.runner-local/dolphin-2609b/app/Dolphin.exe').is_file():
        installed.append(get('brawl'))
        if (ROOT / '.runner-local/project-m/files/homebrew3.6-mf/codes/RSBE01.gct').is_file():
            installed.append(get('project-m'))  # in the same Dolphin, from its own files
    if (ROOT / '.runner-local/cemu-2.6/app/Cemu.exe').is_file():
        installed.append(get('smash4'))
    if (ROOT / '.runner-local/azahar-2127.1.1/app/azahar.exe').is_file():
        installed.append(get('smash4-3ds'))
    if (ROOT / '.runner-local/eden-8aeb5cdd3d/app/eden.exe').is_file():
        installed.append(get('ultimate'))
    return installed
