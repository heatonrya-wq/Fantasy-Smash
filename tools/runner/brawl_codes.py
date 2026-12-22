"""Changes to Brawl's own code for one battle: an item can only be taken by the team that owns it.

The game asks "may this fighter have this item?" in three places of its fight module (sora_melee). At each, one
instruction becomes a jump to a short routine of ours that also looks the item's kind up in a table of owners:

- search: soItemSearchImpl::search, which finds the item a fighter's grab, attack or air catch would take.
- touch: BaseItem::sendTouchMessage, for items that work on contact (stars, mushrooms, curry, lightning, springs).
- chase: the CPU players' choice of a nearby item to walk to, so they don't stand over one they can't have.

Three more places only write down who took what: the fighter eating or using an item it found through search (on the
ground and in the air) and an item that attaches itself (Bunny Hood and the like). Those are never held, so the runner
would not see them otherwise.

Function names are from doldecomp/brawl and BrawlHeaders; the places were read from the module itself, which is the same
in every copy of revision 2 (its file is checked by the instructions found there). The module is loaded anew for each
battle at an address known only then, so everything here is built from where its code (text) and variables (bss) are.
"""

import struct

from brawl_items import KINDS

CAVE = 0x80001810  # 0x80001800-0x80003000 is kept free on every Wii game for cheat handlers; nothing of Brawl's is there
OWNERS = 0x80001800 + 0x400  # item kind -> owning team, a byte each
ANYONE = 0xFF
TOUCHED, TOUCH_SLOTS = OWNERS + 0x100, 16  # how many items were taken without being held, then the last 16 as (task ID, item kind)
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

SP = 1
CONDITIONS = {'beq': (12, 2), 'bne': (4, 2), 'blt': (12, 0), 'bgt': (12, 1)}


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


def branch(at, to, link=False):
    return 18 << 26 | (to - at) & 0x3FFFFFC | link


def assemble(program, base, names=()):
    """Words from a list of words, lists of words, 'label:' strings, ('b' | 'bl', target) and (condition, label)."""
    flat = []
    for step in program:
        flat.extend(step if isinstance(step, list) else [step])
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


def owners_table(owners):
    """owners: {item: team}, items by their switch bit as everywhere else."""
    table = bytearray([ANYONE] * KIND_COUNT)
    for item, team in owners.items():
        for kind in KINDS[int(item)]:
            table[kind] = team
    return bytes(table)


def item_codes(owners, text, bss):
    """[(address, bytes)] to write first, and the hooks [(address, word there now, new word)]."""
    words, names = assemble(program(text, bss), CAVE)
    assert CAVE + 4 * len(words) <= OWNERS
    memory = [(TOUCHED, bytes(4 + 8 * TOUCH_SLOTS)), (CAVE, struct.pack(f'>{len(words)}I', *words)), (OWNERS, owners_table(owners))]
    hooks = [(text + place, was, branch(text + place, names[name], returns)) for place, was, name, returns in HOOKS]
    return memory, hooks
