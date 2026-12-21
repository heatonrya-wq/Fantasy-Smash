"""Every game the runner can play, and what the local tools need to show and check for each.

Catalog IDs are the game's own internal IDs, as in the site's catalog (apps/api/src/seed/catalog.ts).
Adapters using fixed addresses pin the game image to the tested revision.
"""

import hashlib
from dataclasses import dataclass, field
from pathlib import Path

import remix_catalog

ROOT = Path(__file__).resolve().parents[2]


def sha256(path):
    digest = hashlib.sha256()
    with open(path, 'rb') as file:
        for block in iter(lambda: file.read(1 << 20), b''):
            digest.update(block)
    return digest.hexdigest()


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
    return installed
