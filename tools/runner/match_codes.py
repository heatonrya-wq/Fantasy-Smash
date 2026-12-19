"""Turn a match description into Gecko codes that configure Melee NTSC 1.02.

The codes overwrite the game's own match-setup block as a match loads, so menus only
need to start any two-player game. Slippi records the same block in the replay header,
which lets verify-replay.ts check every setting independently.
"""

from dataclasses import dataclass, field

# External character IDs, as used by Slippi and the API catalog.
ZELDA, SHEIK = 18, 19

# Item switch bits. Each bit number is the item's internal ID.
ITEM_BITS = {
    'capsule': 0, 'box': 1, 'barrel': 2, 'egg': 3, 'party-ball': 4, 'barrel-cannon': 5, 'bob-omb': 6, 'mr-saturn': 7,
    'heart-container': 8, 'maxim-tomato': 9, 'starman': 10, 'home-run-bat': 11, 'beam-sword': 12, 'parasol': 13,
    'green-shell': 14, 'red-shell': 15, 'ray-gun': 16, 'freezie': 17, 'food': 18, 'motion-sensor-bomb': 19,
    'flipper': 20, 'super-scope': 21, 'star-rod': 22, 'lip-s-stick': 23, 'fan': 24, 'fire-flower': 25,
    'super-mushroom': 26, 'poison-mushroom': 27, 'hammer': 28, 'warp-star': 29, 'screw-attack': 30, 'bunny-hood': 31,
    'metal-box': 32, 'cloaking-device': 33, 'poke-ball': 34,
}
ITEM_NAMES = {bit: name for name, bit in ITEM_BITS.items()}
ITEM_FREQUENCY = {'off': 0xFF, 'very_low': 0, 'low': 1, 'medium': 2, 'high': 3, 'very_high': 4}

# Character table entries for down-B, replaced with the same character's neutral-B so
# neither can transform. Tables are indexed by internal character ID.
TRANSFORM_BLOCK = (
    (0x803C171C, 0x801120E8, 'Sheik ground down-B'), (0x803C150C, 0x80112198, 'Sheik air down-B'),
    (0x803C174C, 0x8013A928, 'Zelda ground down-B'), (0x803C153C, 0x8013A9A4, 'Zelda air down-B'),
)


@dataclass
class Fighter:
    character: int
    level: int
    team: int  # 0 red, 1 blue, 2 green
    handicap: int = 9
    costume: int = 0


@dataclass
class Match:
    fighters: list
    stage: int
    items: list = field(default_factory=list)
    item_frequency: str = 'off'
    stocks: int = 4
    minutes: int = 8
    team_attack: bool = True
    delay_frames: int = 0
    seed: int | None = None
    block_transform: bool = True

    @classmethod
    def from_dict(cls, data):
        data = dict(data)
        # Accept the catalog's internal item IDs as well as names.
        data['items'] = [ITEM_NAMES.get(item, item) for item in data.get('items', [])]
        match = cls(fighters=[Fighter(**fighter) for fighter in data.pop('fighters')], **data)
        match.validate()
        return match

    def validate(self):
        def require(ok, message):
            if not ok:
                raise ValueError(message)
        require(len(self.fighters) == 4, 'A doubles match needs four fighters')
        teams = [fighter.team for fighter in self.fighters]
        require(len(set(teams)) == 2 and all(teams.count(team) == 2 for team in teams), 'Fighters must form two teams of two')
        for fighter in self.fighters:
            require(0 <= fighter.character <= 25, f'Unknown character {fighter.character}')
            require(1 <= fighter.level <= 9, 'CPU levels run from 1 to 9')
            require(1 <= fighter.handicap <= 9, 'Handicaps run from 1 to 9')
            require(0 <= fighter.team <= 2, f'Unknown team {fighter.team}')
            require(0 <= fighter.costume <= 5, f'Unknown costume {fighter.costume}')
        require(2 <= self.stage <= 32 and self.stage not in (21, 26), f'Unknown stage {self.stage}')
        require(1 <= self.stocks <= 99, 'Stocks run from 1 to 99')
        require(1 <= self.minutes <= 99, 'Minutes run from 1 to 99')
        require(self.delay_frames >= 0, 'The delay cannot be negative')
        require(self.seed is None or 0 <= self.seed <= 0xFFFFFFFF, 'The seed must fit in 32 bits')
        require(self.item_frequency in ITEM_FREQUENCY, f'Unknown item frequency {self.item_frequency}')
        for item in self.items:
            require(item in ITEM_BITS, f'Unknown item {item}')

    def item_mask(self):
        return sum(1 << ITEM_BITS[item] for item in set(self.items))


def setup_words(match):
    """Offset/value pairs for the match-setup block, based on a recorded doubles game."""
    mask = match.item_mask()
    words = [
        (0x00, 0x3200864C | (0x00010000 if match.team_attack else 0)),
        (0x04, 0xC3000000),
        (0x08, 0x01000000 | ITEM_FREQUENCY[match.item_frequency]),
        (0x0C, 0xFF6E0000 | match.stage),
        (0x10, match.minutes * 60),
        (0x20, mask >> 32),
        (0x24, mask & 0xFFFFFFFF),
    ]
    for index, fighter in enumerate(match.fighters):
        base = 0x60 + 0x24 * index
        words += [
            (base + 0x00, fighter.character << 24 | 1 << 16 | match.stocks << 8 | fighter.costume),
            (base + 0x04, 0x00FF0000),
            (base + 0x08, fighter.handicap << 24 | fighter.team << 16 | 0x7800),
            (base + 0x0C, 0x40000400 | fighter.level),
            (base + 0x10, 0), (base + 0x14, 0),
            (base + 0x18, 0x3F800000), (base + 0x1C, 0x3F800000), (base + 0x20, 0x3F800000),
        ]
    return words


def load_r12(value):
    return [0x3D800000 | value >> 16, 0x618C0000 | value & 0xFFFF]


def hook(address, ops):
    """A Gecko C2 code that runs ops in place of the instruction at address."""
    ops = list(ops)
    if len(ops) % 2 == 0:
        ops.append(0x60000000)
    ops.append(0)
    return [f'C2{address & 0xFFFFFF:06X} {len(ops) // 2:08X}',
            *(f'{ops[i]:08X} {ops[i + 1]:08X}' for i in range(0, len(ops), 2))]


def preload_ops(match):
    """Queue the real fighters and stage for loading, then make the call the hook replaced.

    The game reads these files while the menus are open. A fighter that was not queued
    hangs the match as it loads.
    """
    ops = [0x3C608043, 0x6063207C]  # r3 = preload table
    ops += load_r12(match.stage) + [0x9183000C]
    for index, fighter in enumerate(match.fighters):
        entry = 0x10 + 8 * index
        ops += load_r12(fighter.character) + [0x91830000 | entry]
        ops += load_r12(fighter.costume) + [0x99830000 | entry + 4]
    return ops + load_r12(0x80018254) + [0x7D8903A6, 0x4E800421]  # mtctr r12; bctrl


def gecko_codes(match):
    """Return (name, lines) for each code."""
    ops = []
    for offset, value in setup_words(match):
        ops += load_r12(value) + [0x919F0000 | offset]  # r31 holds the block
    if match.seed is not None:
        ops += load_r12(match.seed) + [0x3D60804D, 0x918B5F90]
    ops.append(0x93C10018)  # the instruction the hook replaced
    codes = [
        ('Fantasy Smash: Match Setup', hook(0x8016E744, ops)),
        ('Fantasy Smash: Preload Fighters', hook(0x80266BB4, preload_ops(match)) + hook(0x8025BBBC, preload_ops(match))),
    ]
    if match.block_transform:
        codes.append(('Fantasy Smash: Block Transform',
                      [f'04{address & 0xFFFFFF:06X} {value:08X} #{note}' for address, value, note in TRANSFORM_BLOCK]))
    return codes


def install(ini_path, match):
    """Add and enable the codes in the Dolphin profile that libmelee generated."""
    text = ini_path.read_text()
    codes = gecko_codes(match)
    if text.count('[Gecko_Enabled]') != 1:
        raise ValueError(f'Unexpected Gecko settings file: {ini_path}')
    enabled = ''.join(f'$Optional: {name}\n' for name, _ in codes)
    text = text.replace('[Gecko_Enabled]\n', '[Gecko_Enabled]\n' + enabled)
    text = text.rstrip('\n') + '\n\n' + '\n\n'.join('\n'.join([f'$Optional: {name} [Fantasy Smash]', *lines]) for name, lines in codes) + '\n'
    ini_path.write_text(text)
