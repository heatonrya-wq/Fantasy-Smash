"""Small ARM routines the runner adds to Smash 4 for 3DS while it runs (never to the game file): they keep each team to its own
items and write down what each fighter picked up, which way it was launched and how it went off the stage.

The game's own symbols (static.crs in its romfs names every function of the main program) gave the places; addresses are for the
USA Rev 11 dump. The routines sit in the unused end of the code's last page and their tables in the unused end of the data's.

- HAND: ItemPickTransactorImpl::check and pickup ask whether a wall is in the way of an item. Another team's item answers yes, so
  neither the button prompt nor the pickup finds it.
- AREA: the fighter's area module, which takes the items used by standing on them, doesn't find another team's.
- TOUCH: Item::send_touch_message, used by every item taken by touching it, is not accepted by the other team.
- CHASE: a computer player going over the items it could fetch skips the other team's.
- TOOK: every pickup, by hand or touch, goes in a list with the fighter and the item's kind.
- LAUNCH: DamageTransactorImpl::setup_damage_status_normal, each time something is hit: by what, and its launch's upward speed.
- GONE: the fighter's own check of the blast zones, when it finds the fighter outside: 0 top, 1 bottom, 2 left, 3 right.
"""

import struct

CAVE, CAVE_END = 0xB61140, 0xB62000
DATA, DATA_END = 0xD4B500, 0xD4C000
OWNERS, ANYONE = DATA, 0xFF  # a byte for each item kind: the team that may take it
KINDS = 0x140
TOUCHER = DATA + KINDS
TOOK, GONE, LAUNCH = DATA + 0x150, DATA + 0x460, DATA + 0x570  # each a count, then its newest entries over the oldest
TOOK_SLOTS, GONE_SLOTS, LAUNCH_SLOTS = 32, 16, 32  # powers of two
ENTRY = 16
FIGHTER_MANAGER, FRAMES = 0xC6B554, 0xC6C084
FIND_ITEM, RAY = 0x3CB858, 0x74D08C

HOOKS = {  # address: (the instruction there, the routine, whether it is called or jumped to)
    0x65DD0C: (0xEB03BCDE, 'hand', True), 0x65DDD8: (0xEB03BCAB, 'hand', True),
    0x5F9A68: (0xEBF7477A, 'area', True), 0x5F9BCC: (0xEBF74721, 'area', True),
    0x747284: (0xE5940000, 'touch', False), 0x747350: (0xE5DD0018, 'touched', False),
    0x65DDF8: (0xE3100020, 'took', False), 0x7D7238: (0xE1D464DA, 'chase', False),
    0x962D0C: (0xE35B0000, 'launch', False), 0x7842F8: (0xE1A00004, 'gone', False),
}
CONDITIONS = {'': 14, 'eq': 0, 'ne': 1, 'lt': 11, 'ge': 10, 'hs': 2, 'lo': 3}
SP, LR, PC = 13, 14, 15


class Code:
    """Just enough of an ARM assembler for the routines below. Registers are numbers."""

    def __init__(self, base):
        self.base, self.words, self.labels, self.jumps, self.literals = base, [], {}, [], []

    def label(self, name):
        self.labels[name] = self.base + 4 * len(self.words)

    def put(self, word, when=''):
        self.words.append(CONDITIONS[when] << 28 | word)

    def mov(self, d, m, when=''):
        self.put(0x01A00000 | d << 12 | m, when)

    def movi(self, d, value, when=''):
        self.put(0x03A00000 | d << 12 | value, when)

    def cmpi(self, n, value):
        self.put(0x03500000 | n << 16 | value)

    def cmni(self, n, value):
        self.put(0x03700000 | n << 16 | value)

    def cmp(self, n, m):
        self.put(0x01500000 | n << 16 | m)

    def add(self, d, n, m, shift=0):
        self.put(0x00800000 | n << 16 | d << 12 | shift << 7 | m)

    def addi(self, d, n, value):
        self.put(0x02800000 | n << 16 | d << 12 | value)

    def andi(self, d, n, value):
        self.put(0x02000000 | n << 16 | d << 12 | value)

    def ldr(self, d, n, at=0, byte=False, when=''):
        self.put(0x05900000 | byte << 22 | n << 16 | d << 12 | at, when)

    def str(self, d, n, at=0, byte=False):
        self.put(0x05800000 | byte << 22 | n << 16 | d << 12 | at)

    def ldrx(self, d, n, m, shift=0, byte=False):
        self.put(0x07900000 | byte << 22 | n << 16 | d << 12 | shift << 7 | m)

    def const(self, d, value):
        self.literals.append((len(self.words), value))
        self.put(0x059F0000 | d << 12)

    def push(self, *registers):
        self.put(0x092D0000 | sum(1 << r for r in registers))

    def pop(self, *registers, when=''):
        self.put(0x08BD0000 | sum(1 << r for r in registers), when)

    def jump(self, to, when='', link=False):
        self.jumps.append((len(self.words), to))
        self.put(0x0B000000 if link else 0x0A000000, when)

    def call(self, to):
        self.jump(to, link=True)

    def done(self):
        for at, value in self.literals:
            self.words[at] |= 4 * (len(self.words) - at - 2)
            self.words.append(value)
        for at, to in self.jumps:
            self.words[at] |= offset(self.base + 4 * at, self.labels.get(to, to))
        return struct.pack(f'<{len(self.words)}I', *self.words)


def offset(at, to):
    return (to - at - 8) // 4 & 0xFFFFFF


def program():
    """The routines' bytes and where each starts."""
    c = Code(CAVE)
    # r0 = a fighter's battle object ID -> r0 = its team, or -1 when it is no fighter
    c.label('team')
    c.push(4, 5, 6, LR)
    c.const(4, FIGHTER_MANAGER)
    c.ldr(4, 4)
    c.addi(4, 4, 0x24)
    c.movi(5, 0)
    c.label('entry')
    c.ldrx(6, 4, 5, 2)
    c.cmpi(6, 0)
    c.jump('next', 'eq')
    c.put(0x02860000 | 12 << 12 | 0xED7)  # add r12, r6, #0xD70
    c.ldr(1, 6, 0xD68)
    c.label('fighter')
    c.cmpi(1, 0)
    c.jump('next', 'eq')
    c.put(0x02400000 | 1 << 16 | 1 << 12 | 1)  # sub r1, r1, #1
    c.ldrx(2, 12, 1, 2)
    c.cmpi(2, 0)
    c.jump('fighter', 'eq')
    c.ldr(3, 2, 4)
    c.cmp(3, 0)
    c.jump('fighter', 'ne')
    c.ldr(0, 6, 0x1C)
    c.pop(4, 5, 6, PC)
    c.label('next')
    c.addi(5, 5, 1)
    c.cmpi(5, 4)
    c.jump('entry', 'ne')
    c.put(0x03E00000)  # mvn r0, #0
    c.pop(4, 5, 6, PC)

    # r0 = a fighter's object ID, r1 = an item kind -> r0 = 1 when the item is another team's, else 0
    c.label('refused')
    c.push(4, LR)
    c.cmpi(1, 0xD05)  # KINDS, 0x140, as ARM writes it
    c.jump('free', 'hs')
    c.const(2, OWNERS)
    c.ldrx(4, 2, 1, byte=True)
    c.cmpi(4, ANYONE)
    c.jump('free', 'eq')
    c.call('team')
    c.cmni(0, 1)
    c.jump('free', 'eq')
    c.cmp(0, 4)
    c.movi(0, 1, 'ne')
    c.pop(4, PC, when='ne')
    c.label('free')
    c.movi(0, 0)
    c.pop(4, PC)

    # r0 = list, r1, r2, r3 = the entry's words after the frame, r12 = its slots less one
    c.label('note')
    c.push(4, 5, 6, LR)
    c.const(4, FRAMES)
    c.ldr(4, 4)
    c.ldr(5, 0)
    c.put(0x00000000 | 5 << 16 | 6 << 12 | 12)  # and r6, r5, r12
    c.add(6, 0, 6, 4)
    c.str(4, 6, 16)
    c.str(1, 6, 20)
    c.str(2, 6, 24)
    c.str(3, 6, 28)
    c.addi(5, 5, 1)
    c.str(5, 0)  # the count last, so a reader never sees a half-written entry
    c.pop(4, 5, 6, PC)

    c.label('hand')  # in place of the ray check: r0 = the fighter's modules, r1 = the item
    c.push(0, 1, 2, LR)
    c.ldr(1, 1, 8)
    c.ldr(0, 0, 4)
    c.call('refused')
    c.cmpi(0, 0)
    c.pop(0, 1, 2, LR)
    c.jump(RAY, 'eq')
    c.movi(0, 1)
    c.put(0x012FFF10 | LR)  # bx lr

    c.label('area')  # in place of finding the item: r7 + 8 = the fighter's modules
    c.push(4, LR)
    c.call(FIND_ITEM)
    c.put(0x01B00000 | 4 << 12)  # movs r4, r0
    c.pop(4, PC, when='eq')
    c.ldr(1, 4, 8)
    c.ldr(0, 7, 8)
    c.ldr(0, 0, 4)
    c.call('refused')
    c.cmpi(0, 0)
    c.mov(0, 4, 'eq')
    c.movi(0, 0, 'ne')
    c.pop(4, PC)

    c.label('touch')  # r2 = who touches, r5 = the item, r4 = the message's receiver
    c.const(3, TOUCHER)
    c.str(2, 3)
    c.push(2, 3)
    c.ldr(1, 5, 8)
    c.mov(0, 2)
    c.call('refused')
    c.pop(2, 3)
    c.cmpi(0, 0)
    c.ldr(0, 4, when='eq')
    c.jump(0x747288, 'eq')
    c.movi(0, 0)
    c.str(0, SP, 0x18, byte=True)  # not accepted
    c.jump(0x747320)

    c.label('touched')  # r5 = the item, unless it wasn't accepted
    c.ldr(0, SP, 0x18, byte=True)
    c.cmpi(0, 0)
    c.jump(0x747354, 'eq')
    c.const(1, TOUCHER)
    c.ldr(1, 1)
    c.ldr(2, 5, 8)
    c.ldr(3, 5, 4)
    c.const(0, TOOK)
    c.movi(12, TOOK_SLOTS - 1)
    c.call('note')
    c.ldr(0, SP, 0x18, byte=True)
    c.jump(0x747354)

    c.label('took')  # r5 = the fighter's modules, r4 = the item, r0 = kept
    c.push(0, 1)
    c.ldr(1, 5, 4)
    c.ldr(2, 4, 8)
    c.ldr(3, 4, 4)
    c.const(0, TOOK)
    c.movi(12, TOOK_SLOTS - 1)
    c.call('note')
    c.pop(0, 1)
    c.put(0x03100020)  # tst r0, #0x20
    c.jump(0x65DDFC)

    c.label('chase')  # r4 = something the computer player could go for, r5 + 8 -> its player number
    c.ldr(1, 4, 10, byte=True)
    c.cmpi(1, 4)  # an item
    c.jump('fine', 'ne')
    c.push(0, 1)
    c.ldr(1, 4, 4)
    c.ldr(0, 5, 8)
    c.ldr(0, 0)
    c.put(0x01A00800)  # lsl r0, r0, #16: the player's fighter's object ID
    c.call('refused')
    c.cmpi(0, 0)
    c.pop(0, 1)
    c.jump(0x7D7224, 'ne')
    c.label('fine')
    c.put(0x01D464DA)  # ldrsb r6, [r4, #0x4a]
    c.jump(0x7D723C)

    c.label('launch')  # r8 = who is hit, r4 = the damage (+0x2C the object that hit), sp + 0x64 = the launch's upward speed
    c.ldr(1, 8, 4)
    c.ldr(2, 4, 0x2C)
    c.ldr(3, SP, 0x64)
    c.const(0, LAUNCH)
    c.movi(12, LAUNCH_SLOTS - 1)
    c.call('note')
    c.cmpi(11, 0)
    c.jump(0x962D10)

    c.label('gone')  # r7 = the fighter, r4 = the side it is off, or -1
    c.cmni(4, 1)
    c.jump('inside', 'eq')
    c.ldr(1, 7, 4)
    c.mov(2, 4)
    c.ldr(3, 7, 12)
    c.const(0, GONE)
    c.movi(12, GONE_SLOTS - 1)
    c.call('note')
    c.label('inside')
    c.mov(0, 4)
    c.jump(0x7842FC)
    return c.done(), c.labels


def owner_table(owners):
    """The table for {item kind: team}."""
    table = bytearray([ANYONE]) * KINDS
    for kind, team in owners.items():
        table[kind] = team
    return bytes(table)


def install(rpc, owners):
    """Puts the routines in the running game. The hooks go in last, once what they jump to is there. Raises ValueError when the
    game's code is not what the hooks expect."""
    code, labels = program()
    for at, (there, _, _) in HOOKS.items():
        if rpc.u32(at) != there:
            raise ValueError(f'the code at {at:#x} is not the expected game code')
    rpc.write(DATA, owner_table(owners) + bytes(LAUNCH + 16 + ENTRY * LAUNCH_SLOTS - DATA - KINDS))
    rpc.write(CAVE, code)
    for at, (_, name, called) in HOOKS.items():
        rpc.write(at, struct.pack('<I', (0xEB000000 if called else 0xEA000000) | offset(at, labels[name])))


def installed(rpc, owners):
    """Whether the routines, the hooks and this table are all in the game."""
    code, labels = program()
    hooks = all(rpc.u32(at) == (0xEB000000 if called else 0xEA000000) | offset(at, labels[name]) for at, (_, name, called) in HOOKS.items())
    return hooks and rpc.read(CAVE, len(code)) == code and rpc.read(OWNERS, KINDS) == owner_table(owners)


def entries(rpc, at, slots, seen):
    """The list's entries after the first `seen`, oldest first, as four words each, and its new count. Entries that were already
    written over are lost."""
    raw = rpc.read(at, 16 + ENTRY * slots)
    count, = struct.unpack_from('<I', raw)
    return [struct.unpack_from('<4I', raw, 16 + ENTRY * (k % slots)) for k in range(max(seen, count - slots), count)], count
