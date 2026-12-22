"""Changes to Smash 64's own code and tables that a match needs: items only their team can pick up, a team's own Pokemon, and
fighters' handicaps.

Smash Remix keeps all of this original code at the same addresses, so both games use the same changes. Addresses and
structures are from ssb-decomp-re (US ROM), checked against both ROMs. The code goes in memory neither game touches, seen
empty through whole battles in both. The game loads its battle code from the cartridge for each battle, so match.lua writes
each change where it finds the original words, before the battle uses them."""

import math
import struct

from match_codes import knockback_ratios

CAVE = 0x807FF000  # our code; its item table is at CAVE + 0x200
OWNERS = CAVE + 0x200  # one byte per item kind: the team that may take it, or ANYONE
KINDS, ANYONE = 0x80, 0xFF
POKEMON = {32 + i: name for i, name in enumerate(  # item kinds, nITKindMBallMonsterStart on
    'Onix Snorlax Goldeen Meowth Charizard Beedrill Blastoise Chansey Starmie Hitmonlee Koffing Clefairy Mew'.split())}
PICKS = CAVE + 0x280  # one byte per chance: team 0's Pokemon, then team 1's, each team's list repeated to the same length
RELEASE = CAVE + 0x300  # the code that chooses between them
RANDOM = 0x80018994  # syUtilsRandIntRange(range): 0 up to range - 1
HANDICAPS = 0x8012C830  # dFTCommonDataHandicapTable: knockback dealt and taken for handicap 1 up, as floats
FIRST_ROW = 10  # handicaps 10 to 13 are the 1P game's, so a VS battle has them free for its four fighters
ROW_WORDS = ((0x3F000000, 0x40A00000), (0x3F0CCCCD, 0x40800000), (0x3F19999A, 0x40555555), (0x3F266666, 0x4036DB6E))
NEUTRAL = (1.09, 0.9174312)  # handicap 9, what the game uses when handicap is off

REG = {name: number for number, name in enumerate(
    'zero at v0 v1 a0 a1 a2 a3 t0 t1 t2 t3 t4 t5 t6 t7 s0 s1 s2 s3 s4 s5 s6 s7 t8 t9 k0 k1 gp sp s8 ra'.split())}


def _i(op, rs, rt, value):
    return op << 26 | REG[rs] << 21 | (rt if isinstance(rt, int) else REG[rt]) << 16 | value & 0xFFFF


def lh(to, offset, base):
    return _i(0x21, base, to, offset)


def lw(to, offset, base):
    return _i(0x23, base, to, offset)


def lbu(to, offset, base):
    return _i(0x24, base, to, offset)


def sw(value, offset, base):
    return _i(0x2B, base, value, offset)


def call(address):
    return 0x03 << 26 | (address & 0x0FFFFFFF) >> 2


def jump(address):
    return 0x02 << 26 | (address & 0x0FFFFFFF) >> 2


def assemble(program):
    """Machine words from instructions, labels (str) and branches ((op, rs, rt, label)), each branch given an empty delay slot."""
    labels, at = {}, 0
    for line in program:
        if isinstance(line, str):
            labels[line] = at
        else:
            at += 2 if isinstance(line, tuple) else 1
    words = []
    for line in program:
        if isinstance(line, tuple):
            op, rs, rt, label = line
            words += [_i(op, rs, rt, labels[label] - len(words) - 1), 0]
        elif isinstance(line, int):
            words.append(line)
    return words


BEQ, BNE, BGEZ = 0x04, 0x05, 0x01


def ownership(item, fighter, touch, skip, skip_to, carry_on):
    """Leaves the item out when another team owns it. item and fighter are the registers holding the two structures."""
    return ([lw('t7', 0x10, item), _i(0x09, 'zero', 't8', 4), (BNE, 't7', 't8', 'allowed')] if touch else []) + [
        lw('t8', 0x0C, item),               # its kind
        _i(0x0B, 't8', 'at', KINDS),        # sltiu: is it a kind the table covers?
        (BEQ, 'at', 'zero', 'allowed'),
        _i(0x0F, 'zero', 't9', OWNERS >> 16),
        _i(0x0D, 't9', 't9', OWNERS),
        REG['t9'] << 21 | REG['t8'] << 16 | REG['t9'] << 11 | 0x21,  # addu t9, t9, t8
        lbu('t9', 0, 't9'),                 # the team that owns it
        _i(0x0B, 't9', 'at', 4),
        (BEQ, 'at', 'zero', 'allowed'),     # nobody owns it
        lbu('t8', 0x0C, fighter),           # the fighter's team
        (BEQ, 't8', 't9', 'allowed'),
        'skip', jump(skip_to), skip,
        'allowed', jump(carry_on), 0]


# Each hook replaces two instructions, the game's own test and its delay slot, so the program starts with that test.
HOOKS = (
    # ftCommonGetFindItem: which item a fighter's grab reaches. a1 item, v0 fighter
    (0x801459D0, (0x84AF02CE, 0x05E3007C), [lh('t7', 0x2CE, 'a1'), (BGEZ, 't7', 1, 'skip')]
     + ownership('a1', 'v0', False, lw('a3', 4, 'a3'), 0x80145BC8, 0x801459DC)),
    # ftComputerCheckFindItem: which item a CPU walks to. s0 item, s4 fighter
    (0x801363F0, (0x05E30030, 0x8E310004), [(BGEZ, 't7', 1, 'skip')] + ownership('s0', 's4', False, lw('s1', 4, 's1'), 0x801364B4, 0x801363F8)),
    # ftMainSearchHitItem: items taken by touch (type 4), such as the Starman. A thrown item still hits. s8 item, s7 fighter
    (0x800E5678, (0x51C0015E, 0x8FAD00B4), [(BEQ, 't6', 'zero', 'skip')] + ownership('s8', 's7', True, lw('t5', 0xB4, 'sp'), 0x800E5BF4, 0x800E5680)),
)


def item_codes(owners):
    """({address: word} for our memory, [(address, original words, new words)] in the game's code) that keep items to their
    teams. owners: {item kind: team}. Nothing at all when no item has an owner."""
    owners = {int(kind): int(team) for kind, team in (owners or {}).items()}
    if not owners:
        return {}, []
    table = bytes(owners.get(kind, ANYONE) for kind in range(KINDS))
    memory = {OWNERS + i: word for i, word in zip(range(0, KINDS, 4), struct.unpack(f'>{KINDS // 4}I', table))}
    changes, at = [], CAVE
    for address, old, program in HOOKS:
        words = assemble(program)
        memory.update({at + 4 * i: word for i, word in enumerate(words)})
        changes.append((address, old, (jump(at), 0)))
        at += 4 * len(words)
    assert at <= OWNERS
    return memory, changes


# itMBallOpenProcUpdate and itMBallOpenAirProcUpdate: where an opening ball reads dITManagerForceMonsterKind, the Pokemon it must
# release (kind - 31), or 0 for the game's own draw. t0 is the ball, a0 its object. The original reads it into v0.
OPENINGS, FORCED = (0x8017CA64, 0x8017CCD8), (0x3C028019, 0x8C429450)


def pokemon_codes(teams):
    """As item_codes, for {team: [Pokemon's item kinds]}: a ball releases one of its team's Pokemon, each as likely as the
    others. A ball nobody opened draws from both teams, each team as likely as the other."""
    teams = {int(team): [int(kind) for kind in picks] for team, picks in (teams or {}).items()}
    if not teams:
        return {}, []
    if sorted(teams) != [0, 1] or not all(teams.values()) or any(kind not in POKEMON for picks in teams.values() for kind in picks):
        raise ValueError('both teams need Pokemon the game can release')
    length = math.lcm(*map(len, teams.values()))
    table = bytes(teams[team][i % len(teams[team])] - 31 for team in (0, 1) for i in range(length))
    table += bytes(-len(table) % 4)
    assert len(table) <= RELEASE - PICKS
    memory = {PICKS + i: word for i, word in zip(range(0, len(table), 4), struct.unpack(f'>{len(table) // 4}I', table))}
    changes, at = [], RELEASE
    for address in OPENINGS:
        words = assemble([
            sw('a0', 0x48, 'sp'), sw('t0', 0x44, 'sp'),  # the caller's own slots for these two
            _i(0x09, 'zero', 'a0', length), _i(0x09, 'zero', 't8', 0),
            lbu('t9', 0x14, 't0'),               # the ball's team, that of the fighter who threw it
            (BEQ, 't9', 'zero', 'draw'),
            _i(0x09, 'zero', 't8', length), _i(0x09, 'zero', 'at', 1),
            (BEQ, 't9', 'at', 'draw'),
            _i(0x09, 'zero', 'a0', 2 * length), _i(0x09, 'zero', 't8', 0),  # nobody's: the whole table
            'draw', sw('t8', 0x40, 'sp'), call(RANDOM), 0,
            lw('t8', 0x40, 'sp'), _i(0x0F, 'zero', 't9', PICKS >> 16), _i(0x0D, 't9', 't9', PICKS),
            REG['t9'] << 21 | REG['t8'] << 16 | REG['t9'] << 11 | 0x21, REG['t9'] << 21 | REG['v0'] << 16 | REG['t9'] << 11 | 0x21,
            lbu('v0', 0, 't9'), lw('a0', 0x48, 'sp'), lw('t0', 0x44, 'sp'),
            0x44800000,                          # mtc1 zero, f0: the game goes on to use it as 0.0
            jump(address + 8), 0])
        memory.update({at + 4 * i: word for i, word in enumerate(words)})
        changes.append((address, FORCED, (jump(at), 0)))
        at += 4 * len(words)
    return memory, changes


# itMLuckyMakeEggProcUpdate: Chansey, and Clefairy when it copies Chansey, lay eggs while the egg switch is on. This makes the
# game's own test of that switch fail.
NO_EGGS = (0x8018124C, (0x31CF0008, 0x51E00039), (0x31CF0000, 0x51E00039))


def match_codes(settings):
    """All of a match's code changes but the handicaps."""
    items, pokemon = item_codes(settings.get('item_owners')), pokemon_codes((settings.get('summons') or {}).get('pokemon'))
    return {**items[0], **pokemon[0]}, items[1] + pokemon[1]


def handicap_changes(fighters):
    """(each fighter's handicap number in the game, the table rows they need). The league's steps are Melee's, with 5 as
    neutral, and may be fractions, so each fighter gets a row with its own knockback dealt and taken."""
    neutral, numbers, changes = knockback_ratios(5), [], []
    for i, fighter in enumerate(fighters):
        handicap = fighter.get('handicap', 5)
        if handicap == 5:
            numbers.append(9)
            continue
        ratios = [game * ours / even for game, ours, even in zip(NEUTRAL, knockback_ratios(handicap), neutral)]
        numbers.append(FIRST_ROW + i)
        changes.append((HANDICAPS + 8 * (FIRST_ROW + i - 1), ROW_WORDS[i], struct.unpack('>2I', struct.pack('>2f', *ratios))))
    return numbers, changes
