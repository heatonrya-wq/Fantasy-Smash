"""Turn a match description into Gecko codes that configure Melee NTSC 1.02.

The codes overwrite the game's own match-setup block as a match loads, so menus only
need to start any two-player game. Slippi records the same block in the replay header,
which lets verify-replay.ts check every setting independently.
"""

import struct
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

# Knockback dealt and taken at each handicap from 1 to 9 (the game's table at 803B7930). The menus normally copy these into
# the match settings. We skip the menus, so setup_words does it. The handicap number alone only changes escape times.
HANDICAP_RATIOS = (0x803B7930, ((0.35, 2.857), (0.4, 2.5), (0.46, 2.174), (0.53, 1.887), (0.61, 1.639), (0.7, 1.429), (0.8, 1.25),
                                (0.93, 1.075), (1.07, 0.935)))

# Every place a fighter picks up, catches or (as a CPU) goes after an item: the address of its call, the function called
# and the register holding the fighter. The last is for items used by touching them, such as mushrooms.
ITEM_CHECKS = (
    (0x80094170, 0x8026B1A4, 28), (0x80094320, 0x8026B1A4, 26), (0x800A375C, 0x8026B1A4, 29),
    (0x800A5FB8, 0x8026B1A4, 26), (0x800A6240, 0x8026B1A4, 27), (0x80081A98, 0x8026BC68, 27),
)

# Character table entries for down-B, replaced with the same character's neutral-B so
# neither can transform. Tables are indexed by internal character ID.
TRANSFORM_BLOCK = (
    (0x803C171C, 0x801120E8, 'Sheik ground down-B'), (0x803C150C, 0x80112198, 'Sheik air down-B'),
    (0x803C174C, 0x8013A928, 'Zelda ground down-B'), (0x803C153C, 0x8013A9A4, 'Zelda air down-B'),
)

# Computer players get a washed-out version of their team's color. Give their damage display the full one (gm_80160854), and
# their marker the bright P1 to P4 picture a person would get instead of the faded CP (un_802FC9B4).
TEAM_COLORS = ((0x8016089C, 0x38000000, 'Red'), (0x801608B8, 0x38000001, 'Blue'), (0x802FC9FC, 0x60000000, 'Markers'))

# Each character's red, blue and green costume, from the table Team Battle's character select uses (lbl_803D51A0 in doldecomp/melee)
TEAM_COSTUMES = (
    (2, 5, 4), (2, 3, 4), (1, 2, 3), (1, 2, 3), (3, 2, 4), (1, 2, 0), (1, 2, 0), (3, 2, 0), (0, 3, 4), (1, 0, 2),
    (1, 2, 3), (0, 2, 3), (0, 3, 4), (1, 2, 3), (3, 0, 1), (1, 2, 3), (0, 4, 3), (1, 2, 0), (1, 2, 3), (1, 2, 3),
    (1, 2, 3), (1, 2, 0), (1, 2, 3), (1, 2, 3), (1, 2, 3), (1, 2, 3),
)


@dataclass
class Fighter:
    character: int
    level: int
    team: int  # 0 red, 1 blue, 2 green
    handicap: float = 9  # 5 is neutral. Parts of a step are allowed, such as 5.25
    costume: int | None = None  # its team's color unless one is asked for

    def __post_init__(self):
        if self.costume is None and 0 <= self.character < len(TEAM_COSTUMES) and 0 <= self.team <= 2:
            self.costume = TEAM_COSTUMES[self.character][self.team]


# The two songs of each stage that has a choice, main song first, from the disc's grGroundParam tables. Numbers are the game's hps_files.
STAGE_SONGS = {3: (64, 63), 9: (60, 61), 13: (34, 74), 14: (75, 1), 16: (95, 77), 19: (41, 7), 20: (43, 7), 24: (3, 55), 25: (40, 2), 31: (81, 38), 32: (78, 39)}


@dataclass
class Match:
    fighters: list
    stage: int
    items: list = field(default_factory=list)
    item_owners: dict = field(default_factory=dict)  # item -> the only team that can use it
    item_frequency: str = 'off'
    stocks: int = 4
    minutes: int = 8
    team_attack: bool = True
    delay_frames: int = 0
    seed: int | None = None
    block_transform: bool = True
    song: int | None = None  # one of the stage's own songs; None lets the game pick

    @classmethod
    def from_dict(cls, data):
        data = dict(data)
        # Accept the catalog's internal item IDs as well as names.
        data['items'] = [ITEM_NAMES.get(item, item) for item in data.get('items', [])]
        data['item_owners'] = {ITEM_NAMES.get(int(item) if str(item).isdigit() else item, item): team
                               for item, team in data.get('item_owners', {}).items()}
        if data.get('song') is not None:
            data['song'] = int(data['song'])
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
            require(fighter.costume is not None and 0 <= fighter.costume <= 5, f'Unknown costume {fighter.costume}')
        require(2 <= self.stage <= 32 and self.stage not in (21, 26), f'Unknown stage {self.stage}')
        require(1 <= self.stocks <= 99, 'Stocks run from 1 to 99')
        require(1 <= self.minutes <= 99, 'Minutes run from 1 to 99')
        require(self.delay_frames >= 0, 'The delay cannot be negative')
        require(self.seed is None or 0 <= self.seed <= 0xFFFFFFFF, 'The seed must fit in 32 bits')
        require(self.item_frequency in ITEM_FREQUENCY, f'Unknown item frequency {self.item_frequency}')
        require(self.song is None or self.song in STAGE_SONGS.get(self.stage, ()), f'Stage {self.stage} does not play song {self.song}')
        for item in self.items:
            require(item in ITEM_BITS, f'Unknown item {item}')
        for item, team in self.item_owners.items():
            require(item in self.items, f'{item} has an owner but is not in the match')
            require(team in teams, f'{item} belongs to a team that is not playing')

    def item_mask(self):
        return sum(1 << ITEM_BITS[item] for item in set(self.items))


def float_word(value):
    return struct.unpack('>I', struct.pack('>f', value))[0]


def knockback_ratios(handicap):
    """Knockback dealt and taken. Between two whole steps, each ratio changes by an even percentage."""
    table, low = HANDICAP_RATIOS[1], int(handicap)
    part = handicap - low
    if not part:
        return table[low - 1]
    return tuple(below * (above / below) ** part for below, above in zip(table[low - 1], table[low]))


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
        attack, defense = knockback_ratios(fighter.handicap)
        words += [
            (base + 0x00, fighter.character << 24 | 1 << 16 | match.stocks << 8 | fighter.costume),
            (base + 0x04, 0x00FF0000),
            (base + 0x08, int(fighter.handicap) << 24 | fighter.team << 16 | 0x7800),
            (base + 0x0C, 0x40000400 | fighter.level),
            (base + 0x10, 0), (base + 0x14, 0),
            (base + 0x18, float_word(attack)), (base + 0x1C, float_word(defense)), (base + 0x20, 0x3F800000),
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


def item_check_ops(match, function, fighter):
    """Ask the game's own question about an item (r3), but answer no if it belongs to the other team."""
    owned = [(team, ITEM_BITS[item]) for item, owner in match.item_owners.items() for team in {f.team for f in match.fighters} if team != owner]
    ops = [0x8083002C, 0x80840010,               # r4 = item->kind
           0x88A0061B | fighter << 16,           # r5 = fighter->team
           0x54A5402E,                           # r5 = team << 8
           0x7CA52214]                           # r5 += r4 (a kind above 255 would look like another team's)
    for position, (team, kind) in enumerate(owned):
        ops.append(0x2C050000 | team << 8 | kind)                 # cmpwi r5, team << 8 | kind
        remaining = 2 * (len(owned) - position) - 1 + 5
        ops.append(0x41820000 | 4 * remaining)                    # beq blocked
    ops += load_r12(function) + [0x7D8903A6, 0x4E800421]          # mtctr r12; bctrl
    return ops + [0x48000008, 0x38600000]                         # b done; blocked: li r3, 0


def song_ops(match):
    """Where the game picks between a stage's two songs (Ground_801C24F8), answer for it.

    Bit 2 of r4 asks for a random pick, bit 6 for the second song, bits 0 and 1 name the first and the second. The low-time
    version of a song follows the same choice.
    """
    choice = 1 + STAGE_SONGS[match.stage].index(match.song)
    return [0x708C0004, 0x41820010,            # andi. r12, r4, 4; beq past the change
            0x39800047, 0x7C846078,            # r4 &= ~0x47
            0x60840000 | choice,               # r4 |= choice
            0x7C0802A6]                        # the instruction the hook replaced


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
    codes.append(('Fantasy Smash: Team Colors', [f'04{address & 0xFFFFFF:06X} {value:08X} #{note}' for address, value, note in TEAM_COLORS]))
    if match.item_owners:
        codes.append(('Fantasy Smash: Team Items',
                      [line for address, function, fighter in ITEM_CHECKS for line in hook(address, item_check_ops(match, function, fighter))]))
    if match.song is not None:
        codes.append(('Fantasy Smash: Stage Song', hook(0x801C24F8, song_ops(match))))
    if match.block_transform:
        codes.append(('Fantasy Smash: Block Transform',
                      [f'04{address & 0xFFFFFF:06X} {value:08X} #{note}' for address, value, note in TRANSFORM_BLOCK]))
    return codes


def skip_drawing_code():
    """Skip the main loop's draw call during a match (VS mode, scene 2). The menus need it.

    This doubles the speed. Hit sparks use random numbers when drawn, so the same seed plays out differently.
    """
    ops = [0x3C608047, 0x60639D30, 0x88630003,  # r3 = current scene
           0x2C030002, 0x41820014]              # cmpwi r3, 2; beq past the call
    return 'Fantasy Smash: Skip Drawing', hook(0x801A5044, [*ops, *load_r12(0x80390FC0), 0x7D8903A6, 0x4E800421])


def install(ini_path, match, draw=True):
    """Add and enable the codes in the Dolphin profile that libmelee generated."""
    text = ini_path.read_text()
    codes = gecko_codes(match) + ([] if draw else [skip_drawing_code()])
    if text.count('[Gecko_Enabled]') != 1:
        raise ValueError(f'Unexpected Gecko settings file: {ini_path}')
    enabled = ''.join(f'$Optional: {name}\n' for name, _ in codes)
    text = text.replace('[Gecko_Enabled]\n', '[Gecko_Enabled]\n' + enabled)
    text = text.rstrip('\n') + '\n\n' + '\n\n'.join('\n'.join([f'$Optional: {name} [Fantasy Smash]', *lines]) for name, lines in codes) + '\n'
    ini_path.write_text(text)
