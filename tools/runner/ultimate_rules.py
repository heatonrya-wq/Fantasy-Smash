"""Writes a match's rules into the ruleset the Ultimate save used last, before Eden starts.

The menus open on that ruleset (ultimate_setup.py), so nothing has to be changed on screen. The save keeps its rulesets in
save_data/system_data.bin, uncompressed and without a checksum (found December 21, 2026: the game loads an edited file and
shows the new settings), 0x88 bytes apart from RECORDS:
  +0x10 the rules in RULES: +0x14 u16 seconds on the clock, +0x16 u8 stocks, +0x1D u8 team attack,
        +0x1F u8 final smash meter (the game's own word for it: rule_charge_final, read at 0x17406b8 of its code)
  +0x28 u32 item frequency, +0x2C 28 bytes of item switch, one bit an item (bit i is byte i // 8, 1 << i % 8), in
  ultimate_catalog.SWITCH's order. Bits past its end are always 1.
  +0x48, +0x4C u32: counters from when it was made and last used; the largest is the one used last.
Only the runner's own copy of the save is ever written. The first time, the file is kept as system_data.before-league.bin.
"""

import os
import shutil
import struct
from pathlib import Path

import ultimate_catalog as catalog
import ultimate_eden
from adapter import GameFailed

RECORDS, STRIDE, COUNT = 0x3B8, 0x88, 32
SECONDS, STOCKS, TEAM_ATTACK, METER, FREQUENCY, SWITCH, USED = 0x14, 0x16, 0x1D, 0x1F, 0x28, 0x2C, 0x4C
SWITCH_BYTES = 28
RULES_AT = 0x10
# A stock ruleset set up by hand for the league: no spirits, handicap off. The final smash meter is on only when a match asks.
RULES = bytes.fromhex('00010000e00104050000020000010a000001010000010001')
# The game has four frequencies; the league's outer two become the nearest.
FREQUENCIES = {'off': 0, 'very_low': 1, 'low': 1, 'medium': 2, 'high': 3, 'very_high': 3}
MINUTES = 8


def paths(eden=ultimate_eden.EDEN):
    """Every save's system_data.bin in the runner's Eden (one a user profile)."""
    return sorted(Path(ultimate_eden.user(eden), 'nand', 'user', 'save').glob(f'*/*/{ultimate_eden.TITLE}/save_data/system_data.bin'))


def last_used(data):
    """Where the ruleset used last starts."""
    if len(data) < RECORDS + COUNT * STRIDE or struct.unpack_from('<I', data)[0] != len(data):
        raise GameFailed("The Ultimate save's rulesets are not where the runner expects them")
    at = max((RECORDS + i * STRIDE for i in range(COUNT)), key=lambda at: struct.unpack_from('<I', data, at + USED)[0])
    if not struct.unpack_from('<I', data, at + USED)[0]:
        raise GameFailed('The Ultimate save has no ruleset yet: start one Smash battle in it first')
    return at


def switch(items):
    """The item switch with only these item kinds on. Containers and everything unlisted stay off."""
    mask = bytearray(b'\xff' * SWITCH_BYTES)
    mask[-2] = 0x7F  # as the game writes it
    for bit, kind in enumerate(catalog.SWITCH):
        if kind is None or kind not in items:
            mask[bit // 8] &= ~(1 << bit % 8) & 0xFF
    return bytes(mask)


def record(settings):
    """The match's rules, from RULES_AT to the end of the item switch."""
    items = set(settings.get('items') or [])
    if (settings.get('summons') or {}).get('pokemon'):
        items.discard(catalog.MASTER_BALL)  # teams' legendaries come out of Poké Balls
    data = bytearray(RULES)
    struct.pack_into('<HB', data, SECONDS - RULES_AT, settings.get('minutes', MINUTES) * 60, settings['stocks'])
    data[TEAM_ATTACK - RULES_AT] = int(settings.get('team_attack', True))
    data[METER - RULES_AT] = int(bool(settings.get('final_smash_meter')))
    return bytes(data) + struct.pack('<I', FREQUENCIES[settings.get('item_frequency', 'off')] if items else 0) + switch(items)


def write(settings, eden=ultimate_eden.EDEN):
    """Puts the match's rules in every profile's last-used ruleset. Eden must be closed."""
    files = paths(eden)
    if not files:
        raise GameFailed('The runner has no Ultimate save (tools/runner/README.md, Ultimate)')
    rules = record(settings)
    for path in files:
        data = bytearray(path.read_bytes())
        at = last_used(data) + RULES_AT
        if data[at:at + len(rules)] == rules:
            continue
        data[at:at + len(rules)] = rules
        kept = path.with_name('system_data.before-league.bin')
        if not kept.exists():
            shutil.copy2(path, kept)
        fresh = path.with_name('system_data.new')
        fresh.write_bytes(data)
        os.replace(fresh, path)


# Where the running game keeps the rules, counted from the start of its code, on version 13.0.5 (found December 23, 2026 by
# searching all its memory after a battle). MENU has the ruleset the menus use, as in the save. BATTLE has those of the match,
# with BETWEEN more bytes before the item frequency. Never search the whole memory in a launch that plays on: from then on Eden
# draws only about 5 frames a second until it is closed.
MENU, BATTLE, BETWEEN = 't+530559c', 't+530a974', 20


def change(link, before, after):
    """Changes the rules inside the running game, for another match in the same launch."""
    old, new = record(before), record(after)
    if link.peek(MENU, len(old)) != old:
        raise GameFailed("The last match's rules are not where Ultimate keeps them")
    link.send('poke', MENU, new.hex())
    if link.peek(MENU, len(new)) != new:
        raise GameFailed("Ultimate did not take the new match's rules")
    # The battle's copy is filled as the stage select opens, which is before this: a start that never goes back there would
    # play by the last match's rules (seen December 23, 2026).
    size = len(RULES)
    if battle_problems(link, before):
        raise GameFailed("The last battle's rules are not where Ultimate keeps them")
    link.send('poke', BATTLE, new[:size].hex())
    link.send('poke', f't+{int(BATTLE[2:], 16) + size + BETWEEN:x}', new[size:].hex())


def battle_problems(link, settings):
    """Rules the running battle does not have."""
    rules, size = record(settings), len(RULES)
    found = link.peek(BATTLE, len(rules) + BETWEEN) or b''
    return [] if found[:size] + found[size + BETWEEN:] == rules else ["the battle's rules are not the match's"]


def problems(settings, eden=ultimate_eden.EDEN):
    """Rules the save no longer has once the battle is on: another ruleset was picked, or the game changed this one."""
    rules, wrong = record(settings), []
    for path in paths(eden):
        data = path.read_bytes()
        at = last_used(data) + RULES_AT
        if data[at:at + len(rules)] != rules:
            wrong.append("the save's last ruleset is not the match's")
    return wrong
