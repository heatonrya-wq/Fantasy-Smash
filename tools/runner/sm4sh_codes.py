"""Changes to Smash 4 (Wii U)'s own code for one match, as a Cemu graphic pack written before each launch: an item can only
be taken by the team that owns it, and every item taken is noted down for the runner.

Cemu compiles the game's code, so writing over it from outside is not reliable. A graphic pack's patch is put in before
the game starts. No decompilation of Smash 4 exists; the places below were found by reading the USA executable (v16,
module checksum 0x776abb2b, which Cemu checks before it patches) with Ultimate's module names as a guide:

- contact: AreaModule's note that one area touches another, which it makes on both sides. A fighter's reach for items is
  area kind 4 (what lies near, met by an item's 0x12 or 0x13) and 5 (what it runs into, met by an item's 0x11); 0 is its
  body. With the other team's item the reach never touches, and neither does the body when the item is one that works on
  touch (USED_ON_TOUCH). A mine's trigger (0x19), a bumper or a peel still works on everyone, and hits are not areas.
- take: ItemModule's "have this item", which every way of getting an item in hand ends in. It refuses the other team's.
- hurt, react: DamageModule's two listeners for a hit, one adds the damage and one keeps who did it. A Smash Ball is won by whoever breaks it, so one that belongs to a team ignores the
  other team's hits, their shots included.
- taken: the same function's successful end, noted in a ring the runner reads.
- worn: the same for "attach this item", which is how fighters come to wear one.

Only when the match has teams' Pokémon or Assist Trophies (settings['summons']), a second block and its code follow:

- queue: the game picks a character about once a second, loads it ahead (one assist, three Pokémon) and puts it in the next
  trophy or ball to appear. It picks among the two teams' own instead.
- open: the ball or trophy hands its character and its last holder over to be made. The character becomes a random one of the
  holder's team's. opened: what came of it, noted in a ring.
- pin: the end of loading a battle's items. All the teams' picks are loaded there and kept, in the ordinary items' group of
  files, because only two assists and four Pokémon have a group of their own and the game loads ahead only while one is free.

Item kinds in the battle count from 0, one less than the item switch's IDs (sm4sh_catalog.ITEMS).
"""

import struct

import sm4sh_catalog as catalog

TITLE = '0005000010144F00'
MODULE = 0x776ABB2B
PACK = 'FantasySmash'
ANYONE = 0xFF
KINDS = 312
MAGIC = 0x46534F57  # FSOW
CONTACT, TAKE, TAKEN, WORN = 0x02986A14, 0x029D079C, 0x029D0B0C, 0x029D38BC
HURT, REACT = 0x029AD6CC, 0x029AD8B0
OBJECT_OF_ID = 0x0297B658  # r4 an object ID; returns the object: of a shot, +8 its fighter's index or -1, +0x60 its fighter's object ID
OBJECTS = 0x102C06B0  # the battle object manager
ITEM_POOL, ITEM_SIZE = 0x88, 0x3B68  # in it: the items' array; each has its ID at +0 and its kind at +4

# The block the patch keeps in front of its code
REFUSED_CONTACTS, REFUSED_TAKES, TAKEN_COUNT, REFUSED_HITS = 0x04, 0x08, 0x0C, 0x14
TAKEN_RING, RING = 0x20, 32  # each 32 times (fighter's object ID, item kind, item's object ID, 0)
TOUCHES, PLACES = 0x220, 64  # for each place in the items' array (fighter's object ID, item kind, item's object ID, frame) of the last fighter on it
TEAMS, OWNERS = 0x620, 0x628
BLOCK = OWNERS + KINDS

# What each in-battle kind an item turns into or shoots belongs to, by in-battle kind (the executable's item table)
PARTS = {18: 17, 38: 37, 40: 39, 42: 41, 44: 43, 46: 45, 50: 49, 52: 51, 54: 53, 55: 53, 57: 56, 59: 58, 63: 62, 64: 62, 75: 74, 83: 82,
         85: 84, 97: 96, 103: 102, 104: 102, 106: 105, 108: 107, 110: 109}
FIGHTERS_OWN = range(112, 143)  # Mega Man's Metal Blade, Link's bomb, Peach's turnips, the Wario Bike's pieces...
STAGES_OWN = range(143, 155)
ASSISTS, POKEMON = range(155, 226), range(226, 277)


# Mushrooms, stars, food, Timer, Lightning, Warp Star, Dragoon and Daybreak parts, Bullet Bill and what fighters wear
USED_ON_TOUCH = {12, 13, 14, 17, 18, *range(19, 26), *range(93, 100), *range(101, 109), 111}
ON_TOUCH = 0x80  # in the owners table, beside the team
GRAB_REACH, RUN_INTO = 4, 5
SMASH_BALL = 101
FRAMES = 0x1042F53C  # frames since GO

QUEUE_ASSIST, QUEUE_BALL, QUEUE_MASTER, QUEUED = 0x026A4650, 0x026A4790, 0x026A47BC, 0x026A47C0
OPEN, OPENED, PIN = 0x02DA035C, 0x02DA03AC, 0x02DC192C
LOAD_AHEAD, KEEP_LOADED, AFTER_ITEMS, RANDOM = 0x02DE70B8, 0x02DE7884, 0x02DC1660, 0x02DEF034  # the last: 0 to r3, r3 included
TROPHY, BALL, MASTER_BALL = 0, 6, 7  # in-battle kinds
CAME_OUT = 3  # the game's answer when the character was made

# The second block
SUMMON_MAGIC = 0x46535355  # FSSU
OPENED_COUNT, KEPT, OPENED_RING = 0x04, 0x08, 0x20  # the ring: (last holder's object ID, the game's answer << 16 | ball or trophy, character, frame)
LISTS, LIST = 0x220, 64  # for each of SUMMON_KINDS: team 0's, team 1's and both teams' picks, each a count and up to 15 kinds
SUMMON_KINDS = {'pokemon': POKEMON, 'assist': ASSISTS}
BOTH = 2 * LIST
PICKS = LISTS + 6 * LIST  # every pick once: a count and up to 31 kinds
SUMMON_BLOCK = PICKS + 128


def item_of(kind):
    """The item ID an in-battle kind belongs to, or None for a fighter's own thing or a stage's."""
    item = PARTS.get(kind, kind) + 1
    return item if item in catalog.ITEMS else None


def is_item(kind):
    """Whether a hit by this in-battle kind is an item's doing: the items, and the helpers that come out of them."""
    return kind is not None and (item_of(kind) is not None or kind in ASSISTS or kind in POKEMON)


def owners_table(settings):
    table = bytearray([ANYONE] * KINDS)
    for item, team in (settings.get('item_owners') or {}).items():
        table[int(item) - 1] = team
    for part, whole in PARTS.items():
        table[part] = table[whole]
    for kind in USED_ON_TOUCH:
        if table[kind] != ANYONE:
            table[kind] |= ON_TOUCH
    return bytes(table)


def teams_table(settings):
    return bytes(f['team'] for f in settings['fighters']).ljust(8, b'\xff')


def owners_read(teams, owners):
    """The two tables as plain values, for the trace: each fighter's team, and each owned item with its team."""
    return {'teams': [team for team in teams if team != 0xFF], 'items': {str(kind + 1): team & 1 for kind, team in enumerate(owners) if team != ANYONE and kind + 1 in catalog.ITEMS}}


def wrong_owners(read, settings):
    """What the game's own copy of the owners has that wasn't asked for, in words. Empty when they match."""
    asked = owners_read(teams_table(settings), owners_table(settings))
    items = sorted(set(asked['items'].items()) ^ set(read['items'].items()), key=lambda pair: (int(pair[0]), pair[1]))
    wrong = [f"team-only items: the game has other owners than asked for items {', '.join(dict.fromkeys(i for i, _ in items))}"] if items else []
    if read['teams'] != asked['teams']:
        wrong.append(f"team-only items: asked teams {asked['teams']}, got {read['teams']}")
    return wrong


def summon_lists(settings):
    """[team 0's, team 1's, both teams' picks] for each of SUMMON_KINDS, as in-battle kinds."""
    lists = []
    for name, kinds in SUMMON_KINDS.items():
        teams = {int(team): sorted({int(pick) for pick in picks}) for team, picks in ((settings.get('summons') or {}).get(name) or {}).items()}
        both = sorted({pick for picks in teams.values() for pick in picks})
        if not set(teams) <= {0, 1} or not set(both) <= set(kinds) or len(both) > 15:
            raise ValueError(f"Not Smash 4's {name}: {teams}")
        lists += [teams.get(0, []), teams.get(1, []), both]
    return lists


def summon_block(settings):
    lists = summon_lists(settings)
    picks = lists[2] + lists[5]
    block = bytearray(SUMMON_BLOCK)
    struct.pack_into('>I', block, 0, SUMMON_MAGIC)
    for i, picked in enumerate(lists):
        struct.pack_into(f'>{len(picked) + 1}I', block, LISTS + LIST * i, len(picked), *picked)
    struct.pack_into(f'>{len(picks) + 1}I', block, PICKS, len(picks), *picks)
    return bytes(block)


def _check(label, item, fighter, passed):
    """Go to `passed` unless the item (its object ID in r11 or r12) belongs to the team the fighter is not on. Leaves the
    item's kind in r7 and its owners entry in r9. Uses r6 to r10."""
    return f"""
rlwinm r6, {item}, 16, 20, 31
mulli r6, r6, {ITEM_SIZE:#x}
lis r7, {OBJECTS >> 16:#x}
lwz r7, {OBJECTS & 0xFFFF:#x}(r7)
lwz r7, {ITEM_POOL:#x}(r7)
add r6, r6, r7
lwz r7, 0(r6)
cmplw r7, {item}
bne {passed}
lwz r7, 4(r6)
cmplwi r7, {KINDS}
bge {passed}
lis r8, block@ha
addi r8, r8, block@l
add r9, r8, r7
lbz r9, {OWNERS:#x}(r9)
cmplwi r9, {ANYONE:#x}
beq {passed}
rlwinm r10, {fighter}, 16, 29, 31
add r10, r8, r10
lbz r10, {TEAMS:#x}(r10)
rlwinm r6, r9, 0, 31, 31
cmplw r6, r10
beq {passed}"""


def _note(count, ring, fighter, kind, item, area):
    """Add one entry to a ring. r8 holds the block. Uses r9 and r10."""
    return f"""
lwz r9, {count:#x}(r8)
addi r10, r9, 1
stw r10, {count:#x}(r8)
rlwinm r9, r9, 4, {28 - RING.bit_length() + 1}, 27
add r9, r9, r8
stw {fighter}, {ring:#x}(r9)
stw {kind}, {ring + 4:#x}(r9)
stw {item}, {ring + 8:#x}(r9)
stw {area}, {ring + 12:#x}(r9)"""


def _rows(block):
    words = struct.unpack(f'>{len(block) // 4}I', block)
    return '\n'.join('.int ' + ', '.join(f'{w:#010x}' for w in words[i:i + 8]) for i in range(0, len(words), 8))


def _summons(settings):
    """The second block and its code."""
    return f"""summons:
{_rows(summon_block(settings))}

# a ball or trophy opens: r30 it, r26 its last holder's object ID; the character goes in r11
open:
lwz r11, 0x3ab0(r30)
lwz r9, 4(r30)
li r10, {LISTS:#x}
cmplwi r9, {BALL}
beq open_one
cmplwi r9, {MASTER_BALL}
beq open_one
li r10, {LISTS + 3 * LIST:#x}
cmplwi r9, {TROPHY}
bne open_go
open_one:
lis r8, summons@ha
addi r8, r8, summons@l
add r10, r10, r8
lwz r9, {BOTH:#x}(r10)
cmplwi r9, 0
beq open_go
stwu r1, -0x10(r1)
stw r10, 8(r1)
rlwinm r9, r26, 16, 16, 31
cmplwi r9, 8
bge open_nobody
lis r8, block@ha
addi r8, r8, block@l
add r9, r9, r8
lbz r9, {TEAMS:#x}(r9)
cmplwi r9, 2
blt open_team
open_nobody:
li r3, 1
bl {RANDOM:#x}
or r9, r3, r3
open_team:
lwz r10, 8(r1)
rlwinm r9, r9, 6, 0, 25
add r3, r9, r10
bl choose
cmplwi r3, 0
bne open_chosen
lwz r3, 8(r1)
addi r3, r3, {BOTH:#x}
bl choose
open_chosen:
or r11, r3, r3
addi r1, r1, 0x10
open_go:
lwz r0, 0(r30)
b {OPEN + 4:#x}

# one of a list, each as likely: r3 the list; 0 when it is empty. Changes r0, r3 and r6 to r12
choose:
mflr r0
stwu r1, -0x10(r1)
stw r0, 0x14(r1)
stw r3, 8(r1)
lwz r3, 0(r3)
cmplwi r3, 0
beq choose_end
addi r3, r3, -1
bl {RANDOM:#x}
lwz r9, 8(r1)
rlwinm r3, r3, 2, 0, 29
add r3, r3, r9
lwz r3, 4(r3)
choose_end:
lwz r0, 0x14(r1)
mtlr r0
addi r1, r1, 0x10
blr

# just after: r3 the game's answer
opened:
lwz r7, 4(r30)
cmplwi r7, {TROPHY}
beq opened_note
cmplwi r7, {BALL}
beq opened_note
cmplwi r7, {MASTER_BALL}
bne opened_go
opened_note:
lis r8, summons@ha
addi r8, r8, summons@l
rlwinm r6, r3, 16, 0, 15
or r7, r7, r6
lwz r11, 0x5c(r1)
lis r12, {(FRAMES + 0x8000) >> 16:#x}
lwz r12, {FRAMES - ((FRAMES + 0x8000) & ~0xFFFF)}(r12){_note(OPENED_COUNT, OPENED_RING, 'r26', 'r7', 'r11', 'r12')}
opened_go:
lwz r8, 4(r30)
b {OPENED + 4:#x}

# loading a character ahead: r3 the loader, r4 0 for an assist or 1, r5 the ball or trophy, r6 the character. r24 to r31 are done with, but r29
queue_pokemon:
li r30, {LISTS + BOTH:#x}
b queue
queue_assist:
li r30, {LISTS + 3 * LIST + BOTH:#x}
queue:
or r28, r3, r3
or r27, r4, r4
or r26, r5, r5
or r31, r6, r6
lis r8, summons@ha
addi r8, r8, summons@l
add r3, r8, r30
bl choose
cmplwi r3, 0
beq queue_go
or r31, r3, r3
queue_go:
or r3, r28, r28
or r4, r27, r27
or r5, r26, r26
or r6, r31, r31
bl {LOAD_AHEAD:#x}
b {QUEUED:#x}

# r27 to r31 are done with
pin:
lis r31, summons@ha
addi r31, r31, summons@l
lwz r30, {PICKS:#x}(r31)
addi r29, r31, {PICKS + 4:#x}
pin_next:
cmplwi r30, 0
beq pin_end
lis r3, 0x102e
lwz r3, 0x62e4(r3)
lwz r4, 0(r29)
lwz r9, 0(r3)
lwz r9, 4(r9)
mulli r10, r4, 0x28
add r9, r9, r10
lwz r10, 0x10(r9)
cmplwi r10, 0
bne pin_load
lis r10, 0x102c
lwz r10, 0x29a8(r10)
lwz r10, 0x38(r10)
stw r10, 0x10(r9)
pin_load:
bl {KEEP_LOADED:#x}
lwz r9, {KEPT:#x}(r31)
add r9, r9, r3
stw r9, {KEPT:#x}(r31)
addi r29, r29, 4
addi r30, r30, -1
b pin_next
pin_end:
bl {AFTER_ITEMS:#x}
b {PIN + 4:#x}
"""


def patch(settings):
    """The patch file: the block, then the code."""
    block = bytearray(BLOCK)
    struct.pack_into('>I', block, 0, MAGIC)
    block[TEAMS:TEAMS + 8] = teams_table(settings)
    block[OWNERS:OWNERS + KINDS] = owners_table(settings)
    code = f"""
# AreaModule: r3 the module, r4 its area, r5 the other area; +8 of an area is its owner's object ID, +0x18 its kind. r0 is the fighter's
contact:
lwz r11, 8(r4)
lwz r12, 8(r5)
lbz r0, 0x18(r4)
rlwinm r6, r11, 4, 28, 31
rlwinm r7, r12, 4, 28, 31
cmplwi r6, 4
bne contact_other
cmplwi r7, 0
bne contact_go
lbz r0, 0x18(r5)
b contact_check
contact_other:
cmplwi r6, 0
bne contact_go
cmplwi r7, 4
bne contact_go
or r6, r11, r11
or r11, r12, r12
or r12, r6, r6
contact_check:{_check('contact', 'r11', 'r12', 'contact_allowed')}
cmplwi r0, {GRAB_REACH}
beq contact_refused
cmplwi r0, {RUN_INTO}
beq contact_refused
cmplwi r0, 0
bne contact_go
cmplwi r9, {ON_TOUCH:#x}
blt contact_go
contact_refused:
lwz r9, {REFUSED_CONTACTS:#x}(r8)
addi r9, r9, 1
stw r9, {REFUSED_CONTACTS:#x}(r8)
blr
contact_allowed:
cmplwi r0, {GRAB_REACH}
beq contact_go
lis r8, block@ha
addi r8, r8, block@l
rlwinm r9, r11, 20, 22, 27
add r9, r9, r8
stw r12, {TOUCHES:#x}(r9)
stw r7, {TOUCHES + 4:#x}(r9)
stw r11, {TOUCHES + 8:#x}(r9)
lis r10, {(FRAMES + 0x8000) >> 16:#x}
lwz r10, {FRAMES - ((FRAMES + 0x8000) & ~0xFFFF)}(r10)
stw r10, {TOUCHES + 12:#x}(r9)
contact_go:
mflr r0
b {CONTACT + 4:#x}

# ItemModule: r3 the module, r5 the item
take:
cmplwi r5, 0
beq take_go
lwz r11, 0(r5)
lwz r12, 4(r3)
lwz r12, 0(r12)
rlwinm r0, r12, 4, 28, 31
cmplwi r0, 0
bne take_go
stw r6, -0x1c(r1)
stw r7, -0x10(r1)
stw r8, -0x14(r1)
stw r9, -0x18(r1){_check('take', 'r11', 'r12', 'take_allowed')}
lwz r9, {REFUSED_TAKES:#x}(r8)
addi r9, r9, 1
stw r9, {REFUSED_TAKES:#x}(r8)
li r3, 0
blr
take_allowed:
lwz r7, -0x10(r1)
lwz r8, -0x14(r1)
lwz r9, -0x18(r1)
lwz r6, -0x1c(r1)
take_go:
stwu r1, -0x70(r1)
b {TAKE + 4:#x}

# the end of the same function: r26 the module, r27 the item
taken:
lis r8, block@ha
addi r8, r8, block@l
lwz r11, 0(r27)
lwz r7, 4(r27)
lwz r12, 4(r26)
lwz r12, 0(r12)
li r0, 0{_note(TAKEN_COUNT, TAKEN_RING, 'r12', 'r7', 'r11', 'r0')}
li r3, 1
b {TAKEN + 4:#x}

# ItemModule, once an item is attached: r29 the module, r30 the item, r31 its kind
worn:
lis r8, block@ha
addi r8, r8, block@l
lwz r11, 0(r30)
lwz r12, 4(r29)
lwz r12, 0(r12)
li r0, 0{_note(TAKEN_COUNT, TAKEN_RING, 'r12', 'r31', 'r11', 'r0')}
cmplwi r31, 0x12
b {WORN + 4:#x}

# DamageModule: r3 the module, r4 what happened
hurt:
li r10, 0
lwz r9, 0x20(r4)
b hit
react:
li r10, 1
lwz r9, 0xc(r4)
# r9 the hit: +0x18 the attacker's object ID
hit:
lwz r11, 4(r3)
lwz r11, 0(r11)
rlwinm r12, r11, 4, 28, 31
cmplwi r12, 4
bne hit_go
lis r8, block@ha
addi r8, r8, block@l
lbz r12, {OWNERS + SMASH_BALL:#x}(r8)
cmplwi r12, {ANYONE:#x}
beq hit_go
rlwinm r12, r11, 16, 20, 31
mulli r12, r12, {ITEM_SIZE:#x}
lis r7, {OBJECTS >> 16:#x}
lwz r7, {OBJECTS & 0xFFFF:#x}(r7)
lwz r7, {ITEM_POOL:#x}(r7)
add r12, r12, r7
lwz r12, 4(r12)
cmplwi r12, {SMASH_BALL}
bne hit_go
lwz r9, 0x18(r9)
rlwinm r12, r9, 4, 28, 31
cmplwi r12, 0
beq hit_fighter
cmplwi r12, 4
beq hit_item
cmplwi r12, 1
bne hit_refused
stwu r1, -0x20(r1)
mflr r0
stw r0, 0x24(r1)
stw r3, 8(r1)
stw r4, 0xc(r1)
stw r10, 0x10(r1)
or r4, r9, r9
bl {OBJECT_OF_ID:#x}
or r11, r3, r3
lwz r0, 0x24(r1)
mtlr r0
lwz r3, 8(r1)
lwz r4, 0xc(r1)
lwz r10, 0x10(r1)
addi r1, r1, 0x20
cmplwi r11, 0
beq hit_refused
lwz r9, 8(r11)
cmpwi r9, 0
rlwinm r9, r9, 16, 0, 15
bge hit_fighter
lwz r9, 0x60(r11)
hit_fighter:
lis r8, block@ha
addi r8, r8, block@l
rlwinm r12, r9, 16, 29, 31
add r12, r12, r8
lbz r12, {TEAMS:#x}(r12)
b hit_team
# an item another item hit: the team that owns that one
hit_item:
rlwinm r12, r9, 16, 20, 31
mulli r12, r12, {ITEM_SIZE:#x}
add r12, r12, r7
lwz r12, 4(r12)
cmplwi r12, {KINDS}
bge hit_refused
add r12, r12, r8
lbz r12, {OWNERS:#x}(r12)
cmplwi r12, {ANYONE:#x}
beq hit_refused
rlwinm r12, r12, 0, 31, 31
hit_team:
lbz r11, {OWNERS + SMASH_BALL:#x}(r8)
rlwinm r11, r11, 0, 31, 31
cmplw r11, r12
beq hit_go
hit_refused:
cmplwi r10, 0
bne hit_ignored
lis r8, block@ha
addi r8, r8, block@l
lwz r9, {REFUSED_HITS:#x}(r8)
addi r9, r9, 1
stw r9, {REFUSED_HITS:#x}(r8)
hit_ignored:
blr
hit_go:
cmplwi r10, 0
bne react_go
stwu r1, -0x58(r1)
b {HURT + 4:#x}
react_go:
stwu r1, -0x88(r1)
b {REACT + 4:#x}
"""
    jumps = ''
    if settings.get('summons'):
        code += _summons(settings)
        jumps = (f'{QUEUE_ASSIST:#x} = b queue_assist\n{QUEUE_BALL:#x} = b queue_pokemon\n{QUEUE_MASTER:#x} = b queue_pokemon\n'
                 f'{OPEN:#x} = b open\n{OPENED:#x} = b opened\n{PIN:#x} = b pin\n')
    return (f'[FantasySmash]\nmoduleMatches = {MODULE:#x}\n.origin = codecave\nblock:\n{_rows(block)}\n{code}\n'
            f'{CONTACT:#x} = b contact\n{TAKE:#x} = b take\n{TAKEN:#x} = b taken\n{WORN:#x} = b worn\n'
            f'{HURT:#x} = b hurt\n{REACT:#x} = b react\n' + jumps)


def rules(vsync=0):
    text = (f'[Definition]\ntitleIds = {TITLE}\nname = Fantasy Smash\npath = "Fantasy Smash"\n'
            'description = Team-only items for one match\nversion = 7\ndefault = true\n')
    return text + (f'\n[Control]\nvsyncFrequency = {vsync}\n' if vsync else '')


def install(cemu, settings, vsync=0):
    """Write the pack for one match into this copy of Cemu."""
    folder = cemu / 'portable' / 'graphicPacks' / PACK
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'rules.txt').write_text(rules(vsync), encoding='utf8')
    (folder / 'patch_items.asm').write_text(patch(settings), encoding='utf8')


class Codes:
    """Reads what the patch notes down during a battle."""

    def __init__(self, memory):
        self.m, self.block, self.seen = memory, None, 0
        self.summons, self.opened_seen = None, 0

    def _before(self, place, size, magic):
        """The address of the block in front of the code that this place jumps to, or None when the patch isn't in."""
        word = self.m.u32(place)
        if word >> 26 != 18:
            return None
        offset = word & 0x03FFFFFC
        at = place + (offset - 0x04000000 if offset & 0x02000000 else offset) - size
        return at if self.m.u32(at) == magic else None

    def find(self):
        """The block's address, or None when the patch isn't in."""
        self.block = self._before(CONTACT, BLOCK, MAGIC)
        self.summons = self._before(OPEN, SUMMON_BLOCK, SUMMON_MAGIC)
        return self.block

    def wrong_summons(self, settings):
        """What the game has of the teams' Pokémon and Assist Trophies that wasn't asked for, in words."""
        if not settings.get('summons'):
            return [] if self.summons is None else ['another match\'s Pokémon and Assist Trophies are in the game']
        if self.summons is None:
            return ["the teams' Pokémon and Assist Trophies are not in the game"]
        if self.m.read(self.summons + LISTS, SUMMON_BLOCK - LISTS) != summon_block(settings)[LISTS:]:
            return ["the game has other Pokémon or Assist Trophies than asked for"]
        asked, kept = self.m.u32(self.summons + PICKS), self.m.u32(self.summons + KEPT)
        return [] if kept == asked else [f'the game loaded {kept} of {asked} Pokémon and Assist Trophies']

    def opened(self):
        """The balls and trophies opened since the last call: (frame, fighter index or None, 'pokemon' or 'assist', in-battle
        kind, whether it came out)."""
        if self.summons is None:
            return []
        total = self.m.u32(self.summons + OPENED_COUNT)
        found = [struct.unpack('>4I', self.m.read(self.summons + OPENED_RING + 16 * (i % RING), 16)) for i in range(max(self.opened_seen, total - RING), total)]
        self.opened_seen = total
        return [(frame, holder >> 16 if holder >> 16 < 4 else None, 'assist' if what & 0xFFFF == TROPHY else 'pokemon', kind, what >> 16 == CAME_OUT)
                for holder, what, kind, frame in found]

    def read_back(self):
        """(teams, owners) as the patch has them, for verify."""
        return self.m.read(self.block + TEAMS, 8), self.m.read(self.block + OWNERS, KINDS)

    def ring(self, count, ring, seen):
        total = self.m.u32(self.block + count)
        found = [struct.unpack('>4I', self.m.read(self.block + ring + 16 * (i % RING), 16)) for i in range(max(seen, total - RING), total)]
        return total, found

    def taken(self):
        """The items taken since the last call: (fighter index, in-battle kind, the item's object ID)."""
        self.seen, found = self.ring(TAKEN_COUNT, TAKEN_RING, self.seen)
        return [(fighter >> 16 & 7, kind, thing) for fighter, kind, thing, _ in found]

    def touched(self, thing):
        """(fighter index, frame) of the last fighter whose body was on this item, by its object ID, or None."""
        fighter, _, seen, frame = struct.unpack('>4I', self.m.read(self.block + TOUCHES + 16 * (thing >> 16 & PLACES - 1), 16))
        return (fighter >> 16 & 7, frame) if seen == thing else None
