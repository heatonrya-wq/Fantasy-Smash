"""Changes to Brawl's own code for one battle: an item can only be taken by the team that owns it, and a Poké Ball or Assist
Trophy brings out one of the opener's team's own characters.

The game asks "may this fighter have this item?" in three places of its fight module (sora_melee). At each, one
instruction becomes a jump to a short routine of ours that also looks the item's kind up in a table of owners:

- search: soItemSearchImpl::search, which finds the item a fighter's grab, attack or air catch would take.
- touch: BaseItem::sendTouchMessage, for items that work on contact (stars, mushrooms, curry, lightning, springs).
- chase: the CPU players' choice of a nearby item to walk to, so they don't stand over one they can't have.

Three more places only write down who took what: the fighter eating or using an item it found through search (on the
ground and in the air) and an item that attaches itself (Bunny Hood and the like). Those are never held, so the runner
would not see them otherwise.

The game decides what comes out at the moment of opening (BaseItem's lot creation), from what it has loaded ahead: up to five
Pokémon in a list, taken in turn, and one Assist Trophy character. So:

- load: the game draws the next Pokémon or Assist Trophy character to load. It gets one of the two teams' own that is missing.
- tick: once a frame. Loads the other team's Assist Trophy character beside the first, and brings out one that was not ready.
- open: just before the opening. Points the game at a loaded one of the opener's team's own, each equally likely. Nobody's
  item draws a team at random.
- made and close: write down what the game made, for the runner's record.

An Assist Trophy character that isn't loaded when its trophy opens comes out of the same spot as soon as it is.

Function names are from doldecomp/brawl and BrawlHeaders; the places were read from the module itself, which is the same
in every copy of revision 2 (its file is checked by the instructions found there). The module is loaded anew for each
battle at an address known only then, so everything here is built from where its code (text) and variables (bss) are.
"""

import struct

from brawl_items import KINDS

# 0x80001800-0x80003000 is kept free on every Wii game for cheat handlers; nothing of Brawl's is there. Project M's own handler
# is at its start, up to 0x80002340 (projectm_files.py), so everything here comes after that.
OWNERS = 0x80002340  # item kind -> owning team, a byte each
ANYONE = 0xFF
TOUCHED, TOUCH_SLOTS = OWNERS + 0x100, 16  # how many items were taken without being held, then the last 16 as (task ID, item kind)
PICKS, MOST_PICKS = 0x800024D0, 15  # how many, then the item kinds: team 0's Pokémon, team 1's, team 0's Assist Trophies, team 1's
STATE = PICKS + 0x40  # words, below
OPENED, OPEN_SLOTS = STATE + 0x50, 8  # how many openings, then the last 8 as (frame, opener's task ID, item kind, kind made or -1)
CAVE, CAVE_END = OPENED + 4 + 16 * OPEN_SLOTS, 0x80003000
KIND_COUNT = 0x100

GET_ITEM_MANAGER, ITEM_FROM_CONTACT = 0x2A1718, 0x2A88C4  # itManager::getInstance, and the item behind a contact's ID
ENTRY_FROM_TASK, ENTITY = 0x10B29C, 0x119110  # ftManager::getEntryIdFromTaskId(task, out) and ftEntryManager::getEntity(entry)
FIGHTER_MANAGER = 0x2E68  # g_ftManager in the module's bss
ITEM_KIND = 0x8C0  # BaseItem's itKind
TASK_ID = 0x28  # gfTask

# place in the text, the instruction there
SEARCH, SEARCH_WAS = 0xBE5DC, 0x8803000C  # lbz r0,0xC(r3): what the fighter's reach is touching; 3 is an item
TOUCH, TOUCH_WAS = 0x28FE5C, 0x9421FFC0  # stwu r1,-0x40(r1): the start of the function
CHASE, CHASE_WAS, CHASE_NEXT = 0x1F475C, 0x88830056, 0x1F4748  # lbz r4,0x56(r3): how much the CPU wants it; next candidate
USE, USE_AIR, USE_WAS = 0xBE978, 0xBE998, 0x818C0030  # lwz r12,0x30(r12): the item module's useItem, about to be called
ATTACH, ATTACH_WAS = 0xBE9F0, 0x818C0034  # lwz r12,0x34(r12): its attachItem
# place, instruction there, our routine, whether it returns by itself (bl)
HOOKS = ((SEARCH, SEARCH_WAS, 'search', False), (TOUCH, TOUCH_WAS, 'touch', False), (CHASE, CHASE_WAS, 'chase', False),
         (USE, USE_WAS, 'use', True), (USE_AIR, USE_WAS, 'use', True), (ATTACH, ATTACH_WAS, 'attach', True))

# summons. GET_KIND and the rest are itManager's own functions; the offsets after them are its fields
READY, CAN_MAKE, LOAD, SWAP, OPEN_LOT = 0x2A55CC, 0x2A5EE0, 0x2A3F4C, 0x2A4FF8, 0x2AA70C  # isCompItemKindArchive, whether
# an item may be made now, preloadItemKindArchive, preloadAssist, and the opening
RANDOM = 0x8003FC7C  # main's random whole number below r3
FRAME_COUNTER = 0x805A084C  # counts every frame since boot
NEXT_ASSIST, ASSISTS_OUT, POKEMON, NEXT_POKEMON = 0x10BC, 0x10C0, 0x10C8, 0x1160
POKE_BALL, TROPHY = 0x2A, 0x00  # item kinds
MANY, WAIT = 0x1388, 180  # "every variation"; frames an Assist Trophy character may be late before another is drawn
OPEN, OPEN_WAS = 0x28F008, 0x815C08CC  # lwz r10,0x8CC(r28)
CLOSE, CLOSE_WAS = 0x28F028, 0x2C030002  # cmpwi r3,2: how the opening went; 3 is one made
MADE, MADE_WAS = 0x2A6F98, 0x7DC37378  # mr r3,r14: the end of making an item
TICK, TICK_WAS = 0x2A2D14, 0x819C10C8  # lwz r12,0x10C8(r28), in itManager's own frame
DRAW = 0x2A9E50  # getLotOneItemKind
DRAW_ASSIST, SPARE_ASSIST, DRAW_POKEMON = 0x2A2CD0, 0x2A2ACC, 0x2A2DB4  # its three calls that choose what to load
WATCH_HOOKS = ((OPEN, OPEN_WAS, 'open', True), (CLOSE, CLOSE_WAS, 'close', True), (MADE, MADE_WAS, 'made', True))
# An Assist Trophy character's files go in a heap with room for one. The second one's go in the heap for online play, which is
# empty in a battle and three times as big.
FREE, FREE_WAS = 0x2A45A0, 0x38600023  # li r3,0x23: the heap whose free space is checked before loading
HEAP, HEAP_WAS = 0x2B1FEC, 0x3BA00023  # li r29,0x23: the heap the files are read into
ASSIST_HEAP, ONLINE_HEAP = 0x23, 0x06
ASSIST_HOOKS = ((TICK, TICK_WAS, 'tick', True), (FREE, FREE_WAS, 'free_heap', True), (HEAP, HEAP_WAS, 'file_heap', True), (DRAW_ASSIST, None, 'draw_assist', True), (SPARE_ASSIST, None, 'spare_assist', True))
POKEMON_HOOKS = ((DRAW_POKEMON, None, 'draw_pokemon', True),)
# STATE's words: the item kind being opened + 1, its team, whether an Assist Trophy character is late, for how many frames, whose
# turn it is to load, each team's next Assist Trophy character (0 is not drawn yet), then the opening's own arguments and
# whether the second Assist Trophy character is being loaded
OPENING, TEAM, LATE, LATE_FOR, TURN, NEXT, SHEET, PLACE, TOWARD, OWNER, TEAM_OWNER, SECOND = 0, 4, 8, 12, 16, 20, 28, 36, 48, 60, 64, 68

SP = 1
CONDITIONS = {'beq': (12, 2), 'bne': (4, 2), 'blt': (12, 0), 'bgt': (12, 1), 'bge': (4, 0)}


def _d(op, rt, ra, value):
    return op << 26 | rt << 21 | ra << 16 | value & 0xFFFF


def lwz(rt, offset, ra):
    return _d(32, rt, ra, offset)


def lbz(rt, offset, ra):
    return _d(34, rt, ra, offset)


def stw(rs, offset, ra):
    return _d(36, rs, ra, offset)


def stwu(rs, offset, ra):
    return _d(37, rs, ra, offset)


def stmw(rs, offset, ra):
    return _d(47, rs, ra, offset)


def lmw(rt, offset, ra):
    return _d(46, rt, ra, offset)


def lfs(frt, offset, ra):
    return _d(48, frt, ra, offset)


def stfs(frs, offset, ra):
    return _d(52, frs, ra, offset)


def addi(rt, ra, value):
    return _d(14, rt, ra, value)


def li(rt, value):
    return addi(rt, 0, value)


def address(rt, value):
    """Two instructions that put a whole address in a register."""
    return [_d(15, rt, 0, value >> 16), _d(24, rt, rt, value)]  # lis, ori


def mr(ra, rs):
    return 31 << 26 | rs << 21 | ra << 16 | rs << 11 | 444 << 1


def lbzx(rt, ra, rb):
    return 31 << 26 | rt << 21 | ra << 16 | rb << 11 | 87 << 1


def extsb(ra, rs):
    return 31 << 26 | rs << 21 | ra << 16 | 954 << 1


def add(rt, ra, rb):
    return 31 << 26 | rt << 21 | ra << 16 | rb << 11 | 266 << 1


def rlwinm(ra, rs, shift, first, last):
    return 21 << 26 | rs << 21 | ra << 16 | shift << 11 | first << 6 | last << 1


def cmpwi(ra, value):
    return _d(11, 0, ra, value)


def cmplwi(ra, value):
    return _d(10, 0, ra, value)


def cmpw(ra, rb):
    return 31 << 26 | ra << 16 | rb << 11


MFLR, MTLR, BLR = 0x7C0802A6, 0x7C0803A6, 0x4E800020  # to and from r0
MTCTR, BCTRL = 0x7D8903A6, 0x4E800421  # r12 to the count register, and a call to it


def enter(first, extra=0):
    """Start of a routine that keeps registers first to 31, with room for more bytes at 8(SP)."""
    size = 8 + extra + 4 * (32 - first) + 15 & ~15
    return [stwu(SP, -size, SP), MFLR, stw(0, size + 4, SP), stmw(first, size - 4 * (32 - first), SP)]


def leave(first, extra=0):
    size = 8 + extra + 4 * (32 - first) + 15 & ~15
    return [lmw(first, size - 4 * (32 - first), SP), lwz(0, size + 4, SP), MTLR, addi(SP, SP, size), BLR]


def method(offset):
    """Call the object in r3's own function."""
    return [lwz(12, 0, 3), lwz(12, offset, 12), MTCTR, BCTRL]


def branch(at, to, link=False):
    return 18 << 26 | (to - at) & 0x3FFFFFC | link


def assemble(program, base, names=()):
    """Words from a list of words, lists of words, 'label:' strings, ('b' | 'bl', target) and (condition, label)."""
    flat = []

    def add_steps(steps):
        for step in steps:
            if isinstance(step, list):
                add_steps(step)
            else:
                flat.append(step)
    add_steps(program)
    names, at = dict(names), base
    for step in flat:
        if isinstance(step, str):
            names[step[:-1]] = at
        else:
            at += 4
    words = []
    for step in flat:
        if isinstance(step, str):
            continue
        at = base + 4 * len(words)
        if isinstance(step, tuple):
            to = names.get(step[1], step[1])
            if step[0] in ('b', 'bl'):
                step = branch(at, to, step[0] == 'bl')
            else:
                bo, bi = CONDITIONS[step[0]]
                step = 16 << 26 | bo << 21 | bi << 16 | (to - at) & 0xFFFC
        words.append(step)
    return words, names


def program(text, bss):
    manager = bss + FIGHTER_MANAGER
    return [
        # r3 = the fighter's task ID -> its team, or -1 for anything that isn't a fighter
        'team_of_task:', stwu(SP, -0x20, SP), MFLR, stw(0, 0x24, SP), mr(4, 3),
        address(3, manager), lwz(3, 0, 3), addi(5, SP, 8), ('bl', text + ENTRY_FROM_TASK),
        cmpwi(3, 0), ('blt', 'team_done'), ('bl', 'team_of_entry'),
        'team_done:', lwz(0, 0x24, SP), MTLR, addi(SP, SP, 0x20), BLR,
        # r3 = the fighter's entry ID -> its team
        'team_of_entry:', stwu(SP, -0x10, SP), MFLR, stw(0, 0x14, SP),
        mr(4, 3), address(3, manager), lwz(3, 0, 3), lwz(3, 0x154, 3), ('bl', text + ENTITY),
        lwz(3, 0x28, 3), lwz(3, 0, 3), lwz(3, 4, 3),  # its ftOwner's data: the player's number, then the team
        lwz(0, 0x14, SP), MTLR, addi(SP, SP, 0x10), BLR,
        # r3 = team, r4 = item kind -> 1 when the item belongs to another team
        'refused:', cmpwi(3, 0), ('blt', 'free'), cmplwi(4, KIND_COUNT - 1), ('bgt', 'free'),
        address(5, OWNERS), lbzx(5, 5, 4), cmplwi(5, ANYONE), ('beq', 'free'), cmpw(5, 3), ('beq', 'free'), li(3, 1), BLR,
        'free:', li(3, 0), BLR,

        # r3 = the contact, r26 = the fighter's modules. r0 = 3 lets the game go on with it
        'search:', SEARCH_WAS, cmplwi(0, 3), ('bne', 'search_back'),
        stwu(SP, -0x20, SP), stw(3, 0x10, SP), lwz(4, 4, 3), stw(4, 0x14, SP),
        ('bl', text + GET_ITEM_MANAGER), lwz(4, 0x14, SP), ('bl', text + ITEM_FROM_CONTACT), cmpwi(3, 0), ('beq', 'search_yes'),
        lwz(4, ITEM_KIND, 3), stw(4, 0x14, SP), lwz(3, 8, 26), lwz(3, TASK_ID, 3), ('bl', 'team_of_task'),
        lwz(4, 0x14, SP), ('bl', 'refused'), cmpwi(3, 0), ('beq', 'search_yes'), li(0, 0), ('b', 'search_end'),
        'search_yes:', li(0, 3),
        'search_end:', lwz(3, 0x10, SP), addi(SP, SP, 0x20),
        'search_back:', ('b', text + SEARCH + 4),

        # r3 = the item, r4 = the task ID of who touched it, r5 and f1 pass through. Returns 0 (nothing happened) when refused
        'touch:', stwu(SP, -0x30, SP), MFLR, stw(0, 0x34, SP), stw(3, 8, SP), stw(4, 0xC, SP), stw(5, 0x10, SP), stfs(1, 0x14, SP),
        mr(3, 4), ('bl', 'team_of_task'), lwz(4, 8, SP), lwz(4, ITEM_KIND, 4), ('bl', 'refused'), stw(3, 0x18, SP),
        lwz(3, 8, SP), lwz(4, 0xC, SP), lwz(5, 0x10, SP), lfs(1, 0x14, SP), lwz(0, 0x34, SP), MTLR, lwz(0, 0x18, SP),
        addi(SP, SP, 0x30), cmpwi(0, 0), ('bne', 'touch_no'),
        address(11, TOUCHED), lwz(12, 0, 11), addi(0, 12, 1), stw(0, 0, 11), rlwinm(12, 12, 3, 25, 28), add(11, 11, 12),  # 25-28: 16 slots
        stw(4, 4, 11), lwz(0, ITEM_KIND, 3), stw(0, 8, 11), TOUCH_WAS, ('b', text + TOUCH + 4),
        'touch_no:', li(3, 0), BLR,

        # r3 = r23 = the candidate, r31 = the CPU player
        'chase:', stwu(SP, -0x20, SP), lbz(3, 0x42, 31), extsb(3, 3), ('bl', 'team_of_entry'), lwz(4, 4, 23), ('bl', 'refused'),
        addi(SP, SP, 0x20), cmpwi(3, 0), ('bne', 'chase_no'), mr(3, 23), CHASE_WAS, ('b', text + CHASE + 4),
        'chase_no:', ('b', text + CHASE_NEXT),

        # r4 = the item, r27 = the fighter's modules. r3, r4, r5 and r12 go on to the game's call, which sets the link register anew
        'use:', USE_WAS, ('b', 'record'),
        'attach:', ATTACH_WAS,
        'record:', lwz(6, 8, 27), lwz(6, TASK_ID, 6), lwz(7, ITEM_KIND, 4), address(8, TOUCHED), lwz(9, 0, 8), addi(0, 9, 1),
        stw(0, 0, 8), rlwinm(9, 9, 3, 25, 28), add(8, 8, 9), stw(6, 4, 8), stw(7, 8, 8), BLR,
    ]


def summon_program(text, picks):
    """The routines for openings. picks is False when the runner only wants to see what the game brings out by itself."""
    def ready(manager, kind):
        return [mr(3, manager), mr(4, kind), li(5, 0), li(6, 1), ('bl', text + READY), cmpwi(3, 0)]

    def load(manager, kind):
        return [li(0, 1), stw(0, SECOND, 29), mr(3, manager), mr(4, kind), li(5, MANY), li(6, 1), li(7, 1), ('bl', text + LOAD),
                li(0, 0), stw(0, SECOND, 29), cmpwi(3, 0)]
    size = 0x30  # of open's stack frame: the game's own is above it
    arguments = [step for start, to, count in ((0x10, SHEET, 2), (0x58, PLACE, 3), (0x70, TOWARD, 3)) for n in range(count)
                 for step in (lwz(0, size + start + 4 * n, SP), stw(0, to + 4 * n, 26))]
    choose = [
        mr(3, 30), ('bl', 'team_of_task'), cmplwi(3, 1), ('bgt', 'open_nobody'), ('b', 'open_team'),
        'open_nobody:', li(3, 2), ('bl', RANDOM),
        'open_team:', stw(3, TEAM, 26), mr(27, 3), rlwinm(5, 27, 4, 0, 27), cmpwi(24, TROPHY), ('beq', 'open_trophy'),
        address(4, PICKS), lbzx(0, 4, 5), cmpwi(0, 0), ('beq', 'open_back'),
        lwz(4, 8, SP), ('bl', 'point_at_pokemon'), cmpwi(3, 0), ('beq', 'open_back'), stw(3, 0xC, SP), ('b', 'open_back'),
        'open_trophy:', address(4, PICKS + 0x20), lbzx(0, 4, 5), cmpwi(0, 0), ('beq', 'open_back'),
        lwz(4, 8, SP), ('bl', 'point_at_assist'), cmpwi(3, 0), ('beq', 'open_back'), stw(3, 0xC, SP),
        li(0, 1), stw(0, LATE, 26), li(0, 0), stw(0, LATE_FOR, 26),
    ]
    return [
        # r3 = the item manager, r28 = the item, r29 = its kind, r30 = whose it is, r31 = who made it. r10 = -1 lets the game
        # bring out what it is pointed at; a kind that isn't loaded makes the game bring out nothing
        'open:', enter(24, 8), stw(3, 8, SP), lwz(10, 0x8CC, 28), stw(10, 0xC, SP), mr(24, 29),
        cmpwi(24, POKE_BALL), ('beq', 'open_ours'), cmpwi(24, TROPHY), ('bne', 'open_back'),
        'open_ours:', lwz(0, ITEM_KIND, 28), cmpw(0, 24), ('bne', 'open_back'),
        address(26, STATE), addi(0, 24, 1), stw(0, OPENING, 26), stw(31, OWNER, 26), stw(30, TEAM_OWNER, 26), arguments,
        *(choose if picks else []),
        'open_back:', lwz(3, 8, SP), lwz(10, 0xC, SP), leave(24, 8),

        # r3 = how the opening went
        'close:', address(11, STATE), lwz(12, OPENING, 11), cmpwi(12, 0), ('beq', 'close_end'), li(8, 0), stw(8, OPENING, 11),
        lwz(0, LATE, 11), cmpwi(0, 0), ('bne', 'close_end'), li(8, -1), ('b', 'note'),
        # r14 = the new item
        'made:', MADE_WAS, address(11, STATE), lwz(12, OPENING, 11), cmpwi(12, 0), ('beq', 'close_end'), li(8, 0), stw(8, OPENING, 11),
        lwz(8, ITEM_KIND, 3),
        # r8 = what came out, r11 = STATE, r12 = the opened item's kind + 1. r3 passes through
        'note:', address(10, OPENED), lwz(9, 0, 10), addi(0, 9, 1), stw(0, 0, 10), rlwinm(9, 9, 4, 25, 27), add(10, 10, 9),  # 25-27: 8 slots
        address(9, FRAME_COUNTER), lwz(9, 0, 9), stw(9, 4, 10), lwz(9, TEAM_OWNER, 11), stw(9, 8, 10), addi(12, 12, -1), stw(12, 0xC, 10),
        stw(8, 0x10, 10),
        'close_end:', CLOSE_WAS, BLR,
        *(_choosers(text, ready, load) if picks else []),
    ]


def _choosers(text, ready, load):
    list_size = [addi(3, 31, POKEMON), method(0x14)]

    def listed(at):
        return [addi(3, 31, POKEMON), mr(4, at), method(0x10), lwz(0, 0, 3)]
    return [
        # r3 = team, r4 = the item manager -> 0 once the game's next Pokémon is one of the team's, or a kind that isn't loaded
        'point_at_pokemon:', enter(24), mr(31, 4), address(30, PICKS), rlwinm(3, 3, 4, 0, 27), add(30, 30, 3), lbz(29, 0, 30),
        mr(3, 29), ('bl', RANDOM), mr(28, 3), mr(27, 29),
        'pokemon_next:', add(4, 30, 28), lbz(26, 1, 4), li(25, 0),
        'pokemon_look:', list_size, cmpw(25, 3), ('bge', 'pokemon_other'), listed(25), cmpw(0, 26), ('beq', 'pokemon_found'),
        addi(25, 25, 1), ('b', 'pokemon_look'),
        'pokemon_found:', ready(31, 26), ('beq', 'pokemon_other'), stw(25, NEXT_POKEMON, 31), li(3, 0), ('b', 'pokemon_end'),
        'pokemon_other:', addi(28, 28, 1), cmpw(28, 29), ('blt', 'pokemon_in'), li(28, 0),
        'pokemon_in:', addi(27, 27, -1), cmpwi(27, 0), ('bgt', 'pokemon_next'), mr(3, 26),
        'pokemon_end:', leave(24),

        # r3 = team -> its next Assist Trophy character, drawn now if it has none yet. 0 when the team has none at all
        'next_assist:', enter(30), address(30, STATE + NEXT), rlwinm(31, 3, 2, 0, 29), add(30, 30, 31), lwz(3, 0, 30), cmpwi(3, 0), ('bne', 'next_end'),
        address(4, PICKS + 0x20), rlwinm(5, 31, 2, 0, 27), add(31, 4, 5), lbz(3, 0, 31), cmpwi(3, 0), ('beq', 'next_end'),
        ('bl', RANDOM), add(4, 31, 3), lbz(3, 1, 4), stw(3, 0, 30),
        'next_end:', leave(30),

        # r3 = team, r4 = the item manager -> 0 once the game's next Assist Trophy character is the team's, or the kind it waits for
        'point_at_assist:', enter(29), mr(31, 4), mr(29, 3), ('bl', 'next_assist'), mr(30, 3), ready(31, 30), ('beq', 'assist_not'),
        lwz(0, ASSISTS_OUT, 31), cmpwi(0, 0), ('bgt', 'assist_not'), stw(30, NEXT_ASSIST, 31),
        mr(3, 31), mr(4, 30), li(5, 0), li(6, 1), ('bl', text + CAN_MAKE), cmpwi(3, 0), ('beq', 'assist_not'),
        mr(3, 29), ('bl', 'draw_again'), li(3, 0), ('b', 'assist_end'),
        'assist_not:', mr(3, 30),
        'assist_end:', leave(29),
        # r3 = team
        'draw_again:', address(4, STATE + NEXT), rlwinm(5, 3, 2, 0, 29), add(4, 4, 5), li(0, 0), stw(0, 0, 4), BLR,

        # r28 = the item manager, r31 = how many loaded kinds are being thrown out, which must finish before another is loaded
        'tick:', enter(26), address(29, STATE), lwz(0, LATE, 29), cmpwi(0, 0), ('beq', 'tick_load'),
        lwz(3, TEAM, 29), mr(4, 28), ('bl', 'point_at_assist'), cmpwi(3, 0), ('bne', 'tick_wait'),
        stw(3, LATE, 29), li(0, TROPHY + 1), stw(0, OPENING, 29),
        mr(3, 28), addi(4, 29, SHEET), li(5, TROPHY), addi(6, 29, PLACE), addi(7, 29, TOWARD), lwz(8, OWNER, 29), lwz(9, TEAM_OWNER, 29), li(10, -1),
        ('bl', text + OPEN_LOT), ('bl', 'close'), ('b', 'tick_end'),
        'tick_wait:', mr(27, 3), lwz(4, LATE_FOR, 29), addi(4, 4, 1), stw(4, LATE_FOR, 29), cmpwi(4, WAIT), ('blt', 'tick_ask'),
        li(0, 0), stw(0, LATE_FOR, 29), lwz(3, TEAM, 29), ('bl', 'draw_again'), ('b', 'tick_end'),
        'tick_ask:', cmpwi(31, 0), ('bgt', 'tick_end'), lwz(0, ASSISTS_OUT, 28), cmpwi(0, 0), ('bgt', 'tick_end'),
        lwz(4, NEXT_ASSIST, 28), cmpwi(4, 0), ('blt', 'tick_end'),  # the game is about to load it by itself
        load(28, 27), ('bne', 'tick_end'), mr(3, 28), mr(4, 27), ('bl', text + SWAP), ('b', 'tick_end'),
        'tick_load:', cmpwi(31, 0), ('bgt', 'tick_end'), lwz(0, ASSISTS_OUT, 28), cmpwi(0, 0), ('bgt', 'tick_end'),
        lwz(26, NEXT_ASSIST, 28), cmpwi(26, 0), ('blt', 'tick_end'), ready(28, 26), ('beq', 'tick_end'), li(27, 0),
        'tick_team:', mr(3, 27), ('bl', 'next_assist'), cmpwi(3, 0), ('beq', 'tick_other'), mr(26, 3), load(28, 26),
        'tick_other:', addi(27, 27, 1), cmpwi(27, 2), ('blt', 'tick_team'),
        'tick_end:', TICK_WAS, leave(26),

        # -> r3 = the Assist Trophy character to load first: a late one's team first, otherwise a team at random
        'draw_assist:', enter(31), address(31, STATE), lwz(3, TEAM, 31), lwz(0, LATE, 31), cmpwi(0, 0), ('bne', 'draw_team'), li(3, 2), ('bl', RANDOM),
        'draw_team:', ('bl', 'next_assist'), cmpwi(3, 0), ('bne', 'draw_done'), li(3, -1),
        'draw_done:', li(4, 0), leave(31),
        'spare_assist:', li(3, -1), BLR,
        'free_heap:', address(11, STATE), lwz(12, SECOND, 11), li(3, ONLINE_HEAP), cmpwi(12, 0), ('bne', 'free_end'), FREE_WAS,
        'free_end:', BLR,
        'file_heap:', address(11, STATE), lwz(12, SECOND, 11), li(29, ONLINE_HEAP), cmpwi(12, 0), ('bne', 'file_end'), HEAP_WAS,
        'file_end:', BLR,

        # r3 = the item manager -> r3 = one of the teams' own Pokémon that isn't loaded, the teams in turn, or -1
        'draw_pokemon:', enter(26), mr(31, 3), address(30, STATE), li(29, 2 * MOST_PICKS),
        'load_next:', lwz(28, TURN, 30), addi(5, 28, 1), cmpwi(5, 2 * MOST_PICKS), ('blt', 'load_turn'), li(5, 0),
        'load_turn:', stw(5, TURN, 30), rlwinm(3, 28, 4, 27, 27), rlwinm(28, 28, 31, 1, 31), address(4, PICKS), add(4, 4, 3),
        lbz(0, 0, 4), cmpw(28, 0), ('bge', 'load_other'), add(4, 4, 28), lbz(27, 1, 4), li(26, 0),
        'load_look:', list_size, cmpw(26, 3), ('bge', 'load_take'), listed(26), cmpw(0, 27), ('beq', 'load_other'), addi(26, 26, 1), ('b', 'load_look'),
        'load_other:', addi(29, 29, -1), cmpwi(29, 0), ('bgt', 'load_next'), li(27, -1),
        'load_take:', mr(3, 27), li(4, 0), leave(26),
    ]


def owners_table(owners):
    """owners: {item: team}, items by their switch bit as everywhere else."""
    table = bytearray([ANYONE] * KIND_COUNT)
    for item, team in owners.items():
        for kind in KINDS[int(item)]:
            table[kind] = team
    return bytes(table)


def picks_table(summons):
    """summons: {'pokemon' | 'assist': {team: [item kinds]}}."""
    table = bytearray(0x40)
    for row, kind in enumerate(('pokemon', 'assist')):
        for team, picks in ((summons or {}).get(kind) or {}).items():
            at = 0x20 * row + 0x10 * int(team)
            assert len(picks) <= MOST_PICKS
            table[at:at + 1 + len(picks)] = bytes([len(picks), *picks])
    return bytes(table)


def hooks_for(owners, summons):
    """The places changed for a battle. summons may be an empty dict: then the openings are only written down."""
    chosen = summons or {}
    return ((HOOKS if owners else ()) + (WATCH_HOOKS if summons is not None else ()) + (ASSIST_HOOKS if chosen.get('assist') else ())
            + (POKEMON_HOOKS if chosen.get('pokemon') else ()))


def item_codes(owners, text, bss, summons=None):
    """[(address, bytes)] to write first, and the hooks [(address, word there now, new word)]."""
    steps = program(text, bss) + (summon_program(text, bool(summons)) if summons is not None else [])
    words, names = assemble(steps, CAVE)
    assert CAVE + 4 * len(words) <= CAVE_END
    memory = [(TOUCHED, bytes(4 + 8 * TOUCH_SLOTS)), (PICKS, picks_table(summons) + bytes(OPENED + 4 - STATE)),
              (CAVE, struct.pack(f'>{len(words)}I', *words)), (OWNERS, owners_table(owners or {}))]
    hooks = [(text + place, branch(text + place, text + DRAW, True) if was is None else was, branch(text + place, names[name], returns))
             for place, was, name, returns in hooks_for(owners, summons)]
    return memory, hooks
