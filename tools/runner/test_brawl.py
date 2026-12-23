"""Brawl's side of the runner without the emulator: the catalog, turning the game's counters into samples, the settings
written to memory, and the check of what the game read back."""
import struct
import tempfile
import unittest
from pathlib import Path

import brawl_codes
import brawl_items
import brawl_songs
import games
import match_trace as trace
from brawl_adapter import CHANGE, COUNT_ZEROS, NOP, OTHER_FORM, SAME_FORM, BrawlAdapter, Game, configure, item_switch, pick_song, to_sample, torn_down


def row(stocks, percent=0.0, kos=(0, 0, 0, 0), sds=0, taken=(0, 0, 0, 0)):
    """One fighter's counters: stocks, percent, stocks taken from each slot, self-destructs, damage taken from each slot."""
    return [stocks, percent, *kos, sds, *taken]


QUIET = [row(3) for _ in range(4)]


class Samples(unittest.TestCase):
    def test_first_sample_has_no_credit(self):
        fighters = to_sample(QUIET, None)
        self.assertEqual([f['stocks'] for f in fighters], [3, 3, 3, 3])
        self.assertTrue(all(f['hitBy'] is None and 'koBy' not in f for f in fighters))

    def test_damage_is_credited_to_whoever_dealt_it(self):
        after = [row(3), row(3), row(3, 12.5, taken=(0, 12.5, 0, 0)), row(3)]
        fighters = to_sample(after, QUIET)
        self.assertEqual(fighters[2]['hitBy'], 1)
        self.assertEqual(fighters[2]['percent'], 12.5)

    def test_a_knockout_goes_to_the_player_the_game_credits(self):
        before = [row(3), row(3), row(3, 90, taken=(0, 0, 0, 90)), row(3)]
        after = [row(3), row(3), row(2, 0, taken=(0, 0, 0, 90)), row(3, kos=(0, 0, 1, 0))]
        self.assertEqual(to_sample(after, before)[2]['koBy'], 3)

    def test_a_self_destruct_is_nobodys_knockout(self):
        after = [row(2, sds=1), row(3), row(3), row(3)]
        self.assertEqual(to_sample(after, QUIET)[0]['koBy'], -1)

    def test_a_battle_being_cleared_away_is_not_a_knockout(self):
        before = [row(3, 40, taken=(0, 0, 40, 0)), row(1), row(2), row(1)]
        self.assertTrue(torn_down([row(0), row(0), row(0), row(0)], before, 3))
        self.assertTrue(torn_down([row(3, 40), row(0), row(2), row(0)], before, 3))  # damage already counted is gone
        self.assertFalse(torn_down([row(2, 0, taken=(0, 0, 40, 0)), row(1), row(2, kos=(1, 0, 0, 0)), row(0, sds=1)], before, 3))
        self.assertFalse(torn_down(before, None, 3))

    def test_the_fighters_modules_say_how_a_knockout_happened(self):
        before = [row(3), row(3), row(3, 90, taken=(0, 0, 0, 90)), row(3)]
        after = [row(3), row(3), row(2, 0, taken=(0, 0, 0, 95)), row(3, kos=(0, 0, 1, 0))]
        seen = {'held': None, 'item': True, 'down': True, 'zone': ('side', 'left'), 'task': 1}
        fighter = to_sample(after, before, [None, None, seen, None])[2]
        self.assertEqual({k: fighter[k] for k in ('hitBy', 'item', 'down', 'koBy', 'zone', 'edge')},
                         {'hitBy': 3, 'item': True, 'down': True, 'koBy': 3, 'zone': 'side', 'edge': 'left'})

    def test_the_tracker_scores_a_traced_match(self):
        settings = {'fighters': [{'character': c, 'level': 9, 'team': i // 2} for i, c in enumerate((0, 19, 4, 15))], 'stage': 1, 'stocks': 1}
        rows = [[row(1) for _ in range(4)],
                [row(1), row(1), row(1, 40, taken=(40, 0, 0, 0)), row(1)],  # Mario hits Zero Suit Samus
                [row(1, kos=(0, 0, 1, 0)), row(1), row(0, 0, taken=(40, 0, 0, 0)), row(1, 30, taken=(0, 30, 0, 0))],  # KOs her; Marth hits Sheik
                [row(1, kos=(0, 0, 1, 1)), row(1), row(0, 0, taken=(40, 0, 0, 0)), row(0, 0, taken=(0, 30, 0, 0))]]  # Mario KOs Sheik
        with tempfile.TemporaryDirectory() as folder:
            writer = trace.TraceWriter(Path(folder) / 'Game.trace.jsonl', 'brawl', settings, {}, measures=())
            before = None
            for frame, now in enumerate(rows):
                writer.sample(frame * 60, to_sample(now, before))
                before = now
            stats = writer.end(240, 'stocks')
        self.assertEqual(stats['winnerTeam'], 0)
        self.assertEqual([line['kos'] for line in stats['lines']], [2, 0, 0, 0])
        self.assertEqual([line['ko_assists'] for line in stats['lines']], [0, 1, 0, 0])  # Marth's 30 on Sheik before Mario's KO
        self.assertEqual(stats['lines'][0]['damage_dealt'], 40)


class TeamItems(unittest.TestCase):
    def test_the_patch_fits_and_jumps_back_into_the_game(self):
        text, bss = 0x8070AA14, 0x80B84DC0
        memory, hooks = brawl_codes.item_codes({44: 0, 50: 1}, text, bss)
        table = dict(memory)[brawl_codes.OWNERS]
        self.assertEqual([table[kind] for kind in brawl_items.KINDS[44] + brawl_items.KINDS[50]], [0, 1])
        self.assertEqual(sum(owner != brawl_codes.ANYONE for owner in table), 2)
        code = dict(memory)[brawl_codes.CAVE]
        for address, was, new in hooks:
            to = address + ((new & 0x3FFFFFC) ^ 0x2000000) - 0x2000000
            self.assertEqual(new >> 26, 18)
            self.assertTrue(brawl_codes.CAVE <= to < brawl_codes.CAVE + len(code))
            self.assertIn(was, struct.unpack(f'>{len(code) // 4}I', code))  # the instruction it replaced still runs


class FakeMemory:
    """Enough of DolphinMemory for the settings writer: one flat byte array."""

    def __init__(self):
        self.ram = {}

    def read(self, address, size):
        return bytes(self.ram.get(address + i, 0) for i in range(size))

    def write(self, address, data):
        for i, byte in enumerate(data):
            self.ram[address + i] = byte

    def u8(self, address):
        return self.read(address, 1)[0]

    def u16(self, address):
        return struct.unpack('>H', self.read(address, 2))[0]

    def s32(self, address):
        return struct.unpack('>i', self.read(address, 4))[0]

    def u32(self, address):
        return struct.unpack('>I', self.read(address, 4))[0]


class Assists(unittest.TestCase):
    def helped(self, by, teams=(0, 0, 1, 1)):
        """Who gets an assist when fighter 0 has hit the last fighter and then `by` gets the knockout (-1: nobody)."""
        n, tracker = len(teams), trace.Tracker({'fighters': [{'character': i, 'team': team} for i, team in enumerate(teams)]})
        last = lambda **now: [{'stocks': 2, 'percent': 0, 'hitBy': None}] * (n - 1) + [{'stocks': 2, 'percent': 0, 'hitBy': None, **now}]
        tracker.add(1, last())
        tracker.add(60, last(percent=20, hitBy=0))
        tracker.add(90, last(stocks=1, percent=20, koBy=by))
        return [line['ko_assists'] for line in tracker.lines]

    def test_an_assist_needs_a_partners_knockout(self):
        self.assertEqual(self.helped(1), [1, 0, 0, 0])
        self.assertEqual(self.helped(0), [0] * 4)
        self.assertEqual(self.helped(-1), [0] * 4)  # a self-destruct
        self.assertEqual(self.helped(2), [0] * 4)  # knocked out by their own partner
        self.assertEqual(self.helped(-1, (0, 1)), [0, 0])


class Settings(unittest.TestCase):
    def setUp(self):
        self.m = FakeMemory()
        self.m.write(0x805A00E0, struct.pack('>I', 0x90181300))
        self.m.write(0x90181300 + 0x08, struct.pack('>I', 0x90180F20))
        self.m.write(0x90181300 + 0x1C, struct.pack('>I', 0x9017F360))
        self.m.write(0x90180F28, bytes([0x00, 0x02, 0x80, 0x0C]))  # time rule, as a fresh save leaves it
        self.m.write(0x90180F28 + 0x28, b'\xff' * 16)

    def test_settings_are_written_where_brawl_reads_them(self):
        settings = {'stage': 0x21, 'stocks': 2, 'team_attack': False,
                    'fighters': [{'character': c, 'level': 7, 'team': i // 2} for i, c in enumerate((0x2B, 0x22, 0x2A, 0x27))]}
        game = Game(self.m)
        game.write_settings(settings)
        read = game.read_settings()
        self.assertEqual(read['stage'], 0x21)
        self.assertEqual(read['stocks'], 2)
        self.assertEqual(read['rule'], 1)
        self.assertFalse(read['team_attack'])
        self.assertEqual(read['item_switch'], '00' * 16)
        self.assertEqual(read['fighters'], [{**f, 'costume': 0, 'knockback_taken': 1.0} for f in settings['fighters']])
        self.assertEqual(self.m.u8(0x90180F29) & 0x03, 0x02)  # bits that are not the rule or the player count are kept
        self.assertEqual(self.m.u8(0x9017F362) & 0x07, 1)  # the rules menu's copy says stock too
        self.assertEqual(self.m.u8(0x9017F364), 2)

    def test_one_against_one_leaves_the_other_places_empty(self):
        players = 0x90180F20 + 0x98
        for slot in range(7):
            self.m.write(players + slot * 0x5C, bytes([0x3E, 3]) if slot > 3 else bytes([0x05, 1]))
        settings = {'stage': 0x21, 'stocks': 2, 'fighters': [{'character': 0x2B, 'level': 9, 'team': 0}, {'character': 0x22, 'level': 7, 'team': 1}]}
        game = Game(self.m)
        game.write_settings(settings)
        self.assertEqual(self.m.u8(0x90180F29) >> 2 & 7, 2)
        self.assertEqual([self.m.read(players + slot * 0x5C, 2) for slot in (2, 3)], [bytes([0x3E, 3])] * 2)
        self.assertEqual([f['character'] for f in game.read_settings()['fighters']], [0x2B, 0x22])
        self.m.write(players + 4 * 0x5C, bytes([0x3E, 1]))
        with self.assertRaises(Exception):
            game.write_settings(settings)


class Forms(unittest.TestCase):
    def module(self, m, module_id, text, at):
        """One loaded module in the OS list whose .text starts at text."""
        m.write(0x800030C8, struct.pack('>I', at))
        m.write(at, struct.pack('>I', module_id))
        m.write(at + 0x10, struct.pack('>I', at + 0x40))
        m.write(at + 0x40 + 8, struct.pack('>I', text | 1))

    def call(self, m, at, target):
        m.write(at, struct.pack('>I', 18 << 26 | ((target - at) & 0x3FFFFFC) | 1))

    def test_only_the_expected_calls_are_switched_off(self):
        m = FakeMemory()
        self.module(m, 104, 0x81000000, 0x80F00000)
        for offset in (0x9AE8, 0x1AF44):
            m.write(0x81000000 + offset - 0x10, struct.pack('>II', COUNT_ZEROS, OTHER_FORM))
        self.call(m, 0x81000000 + 0x9AE8, CHANGE)
        self.call(m, 0x81000000 + 0x1AF44, CHANGE + 4)  # some other call: a different game version
        self.assertEqual(Game(m).lock_forms(), 1)
        self.assertEqual(m.u32(0x81000000 + 0x9AE8 - 0x10), NOP)  # the current form is not flipped
        self.assertEqual(m.u32(0x81000000 + 0x9AE8 - 0xC), SAME_FORM)  # the call stays; it asks for the current form
        self.assertEqual(m.u32(0x81000000 + 0x1AF44 - 0xC), OTHER_FORM)
        self.assertEqual(Game(m).lock_forms(), 1)  # already locked

    def test_a_skipped_call_is_put_back(self):
        m = FakeMemory()
        self.module(m, 94, 0x81000000, 0x80F00000)
        m.write(0x81000000 + 0x9200 - 0x10, struct.pack('>II', NOP, SAME_FORM))
        m.write(0x81000000 + 0x9200, struct.pack('>I', NOP))
        self.assertEqual(Game(m).lock_forms(), 1)
        self.assertEqual(m.u32(0x81000000 + 0x9200) >> 26, 18)

    def test_the_active_form_is_read_from_the_entry(self):
        m = FakeMemory()
        m.write(0x80600000 + 0x0A, b'\x01')
        m.write(0x80600000 + 0x30, struct.pack('>IIII', 0x18, 0, 0x03, 0))
        self.assertEqual(Game(m).forms([0x80600000]), [0x03])

    def test_a_form_change_fails_the_check(self):
        settings = {'stage': 1, 'stocks': 3, 'fighters': []}
        read = {'stage': 1, 'stocks': 3, 'rule': 1, 'team_attack': True, 'item_switch': '00' * 16, 'fighters': []}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'Game.trace.jsonl'
            trace.TraceWriter(path, 'brawl', settings, read).end(0, 'stocks', formChanges=[{'frame': 900, 'slot': 2, 'from': 24, 'to': 3}])
            self.assertEqual(BrawlAdapter('unused').verify(path, settings), ['fighter 3 changed form at frame 900'])
            trace.TraceWriter(path, 'brawl', settings, read).end(0, 'stocks', formChanges=[{'frame': 900, 'slot': 2, 'from': 24, 'to': 3, 'back': 1100}])
            self.assertEqual(BrawlAdapter('unused').verify(path, settings), [])

    def test_item_bits_count_from_the_top_of_the_first_byte(self):
        self.assertEqual(item_switch([0, 63]).hex(), '8000000000000001' + '00' * 8)

    def test_poke_balls_and_assist_trophies_bring_their_characters(self):
        switch = item_switch([61, 62])
        self.assertEqual(switch[:8].hex(), '0000000000000006')
        self.assertEqual(switch[8:12].hex(), '3fffffff')  # every Pokémon
        self.assertEqual(switch[12:].hex(), '07ffffff')  # every Assist Trophy character

    def test_teams_own_pokemon_are_the_only_ones_on(self):
        switch = item_switch([61, 62], {'pokemon': {'0': [98], '1': [133]}, 'assist': {'0': [134, 171], '1': [176]}})
        self.assertEqual(switch[8:].hex(), '20000001' + '04800001')
        self.assertEqual(item_switch([61, 62], {'pokemon': {'0': [98], '1': []}})[8:].hex(), '00000001' + '07ffffff')
        self.assertEqual(item_switch([15], {'pokemon': {'0': [98]}})[8:], bytes(8))

    def test_the_catalog_has_no_containers_or_collectibles(self):
        items = games.get('brawl').items
        self.assertEqual(len(items), 48)
        for bit in (12, 13, 14, 60):  # CD, trophy, sticker, containers
            self.assertNotIn(bit, items)


class Processor:
    """Runs the routines of brawl_codes.py: just the PowerPC instructions they use. calls: {address: function(processor)} for the game's own."""

    def __init__(self, memory, calls):
        self.m, self.calls = memory, calls
        self.r, self.lr, self.ctr, self.cr = [0] * 32, 0, 0, (False, False, False)
        self.r[1] = 0x80600000

    def run(self, address, **registers):
        for name, value in registers.items():
            self.r[int(name[1:])] = value & 0xFFFFFFFF
        kept, outside = self.r[14:], self.lr
        self.lr = 0
        self._go(address)
        self.lr = outside
        return kept

    def _go(self, pc):
        signed = lambda value, bits=32: (value & (1 << bits) - 1) - ((value >> bits - 1 & 1) << bits)  # noqa: E731
        r = self.r
        for _ in range(100000):
            if pc == 0:
                return
            if pc in self.calls:
                self.calls[pc](self)
                pc = self.lr
                continue
            word = self.m.u32(pc)
            op, t, a, b, imm = word >> 26, word >> 21 & 31, word >> 16 & 31, word >> 11 & 31, signed(word, 16)
            at, following = (r[a] if a else 0) + imm & 0xFFFFFFFF, pc + 4
            if op in (14, 15):
                r[t] = (r[a] if a else 0) + (imm << 16 if op == 15 else imm) & 0xFFFFFFFF
            elif op == 24:
                r[a] = r[t] | word & 0xFFFF
            elif op == 32:
                r[t] = self.m.u32(at)
            elif op == 34:
                r[t] = self.m.u8(at)
            elif op in (36, 37):
                self.m.write(at, struct.pack('>I', r[t]))
                if op == 37:
                    r[a] = at
            elif op in (46, 47):
                for n in range(t, 32):
                    if op == 46:
                        r[n] = self.m.u32(at + 4 * (n - t))
                    else:
                        self.m.write(at + 4 * (n - t), struct.pack('>I', r[n]))
            elif op in (10, 11):
                x, y = (r[a], word & 0xFFFF) if op == 10 else (signed(r[a]), imm)
                self.cr = (x < y, x > y, x == y)
            elif op == 21:
                first, last = word >> 6 & 31, word >> 1 & 31
                turned = r[t] << b | r[t] >> 32 - b
                r[a] = turned & sum(1 << 31 - n for n in range(first, last + 1)) & 0xFFFFFFFF
            elif op == 18:
                if word & 1:
                    self.lr = following
                following = pc + signed(word & 0x3FFFFFC, 26) & 0xFFFFFFFF
            elif op == 16:
                if self.cr[a] == (t == 12):
                    following = pc + signed(word & 0xFFFC, 16)
            elif word == 0x4E800020:
                following = self.lr
            elif word == 0x4E800421:
                self.lr, following = following, self.ctr
            else:
                kind = word >> 1 & 0x3FF
                assert op == 31, hex(word)
                if kind == 0:
                    x, y = signed(r[a]), signed(r[b])
                    self.cr = (x < y, x > y, x == y)
                elif kind == 87:
                    r[t] = self.m.u8((r[a] if a else 0) + r[b] & 0xFFFFFFFF)
                elif kind == 266:
                    r[t] = r[a] + r[b] & 0xFFFFFFFF
                elif kind == 444:
                    r[a] = r[t] | r[b]
                elif word == 0x7D8903A6:
                    self.ctr = r[12]
                elif kind == 339:
                    r[t] = self.lr
                elif kind == 467:
                    self.lr = r[t]
                else:
                    raise AssertionError(hex(word))
            pc = following
        raise AssertionError('The routine never ends')


class Summons(unittest.TestCase):
    """The routines that decide what a Poké Ball or Assist Trophy brings out, run against a small stand-in for the game."""
    TEXT, BSS, MANAGER, LIST, BALL, FIGHTERS = 0x8070AA00, 0x80B84DC0, 0x90000000, 0x90200000, 0x90100000, {101: 0, 102: 0, 103: 1, 104: 1}
    PICKS = {'pokemon': {'0': [98, 99], '1': [105, 133]}, 'assist': {'0': [134, 136], '1': [171, 176]}}

    def setUp(self):
        import random
        self.random, self.m = random.Random(1), FakeMemory()
        memory, hooks = brawl_codes.item_codes(None, self.TEXT, self.BSS, self.PICKS)
        for address, data in memory:
            self.m.write(address, data)
        self.names = {name: brawl_codes.CAVE + 4 * index for name, index in self.labels().items()}
        self.loaded, self.throwing_out, self.pokemon, self.made, self.asked = set(), 0, [], [], []
        c, text = brawl_codes, self.TEXT
        self.m.write(self.MANAGER + c.POKEMON, struct.pack('>I', self.LIST))  # the list's own functions
        for offset, function in ((0x10, 1), (0x14, 2)):
            self.m.write(self.LIST + offset, struct.pack('>I', function * 4))
        self.field(c.NEXT_ASSIST, -1)

        def answer(function):
            def call(p):
                p.r[3] = function(p) & 0xFFFFFFFF
                for n in (0, *range(4, 13)):
                    p.r[n] = 0xDEAD0000 + n  # a call may change any of these
            return call

        def at(p):
            self.m.write(0x90300000, struct.pack('>i', self.pokemon[p.r[4]]))
            return 0x90300000

        def load(p):
            second = self.word(c.SECOND)
            self.asked.append((p.r[4], second))
            return p.r[4] in self.loaded or self.room

        def swap(p):
            self.field(c.NEXT_ASSIST, -1)
            self.swapped = p.r[4]
            return 0

        def open_lot(p):
            self.lot = [p.r[n] for n in range(5, 11)] + [self.m.read(p.r[4], 8), self.m.read(p.r[6], 12), self.m.read(p.r[7], 12)]
            self.make(self.field(c.NEXT_ASSIST))
            return 3
        self.room, self.swapped = True, None
        self.cpu = Processor(self.m, {
            4: answer(at), 8: answer(lambda p: len(self.pokemon)), c.RANDOM: answer(lambda p: self.random.randrange(p.r[3])),
            text + c.READY: answer(lambda p: p.r[4] in self.loaded), text + c.LOAD: answer(load), text + c.SWAP: answer(swap),
            text + c.CAN_MAKE: answer(lambda p: self.field(c.NEXT_ASSIST) == p.r[4]), text + c.OPEN_LOT: answer(open_lot),
            self.names['team_of_task']: answer(lambda p: self.FIGHTERS.get(p.r[3], -1))})

    def labels(self):
        steps = brawl_codes.program(self.TEXT, self.BSS) + brawl_codes.summon_program(self.TEXT, True)
        names = brawl_codes.assemble(steps, brawl_codes.CAVE)[1]
        return {name: (address - brawl_codes.CAVE) // 4 for name, address in names.items()}

    def field(self, offset, value=None):
        if value is not None:
            self.m.write(self.MANAGER + offset, struct.pack('>i', value))
        return self.m.s32(self.MANAGER + offset)

    def word(self, offset):
        return self.m.u32(brawl_codes.STATE + offset)

    def make(self, kind):
        self.m.write(0x90400000 + brawl_codes.ITEM_KIND, struct.pack('>i', kind))
        kept = self.cpu.r[14:]
        self.cpu.run(self.names['made'], r14=0x90400000)
        self.assertEqual(self.cpu.r[3], 0x90400000)
        self.cpu.r[14:] = kept

    def open(self, kind, task):
        """An opening as the game does it. Returns the number the game is told to make, or -1 for what it is pointed at."""
        self.m.write(self.BALL + brawl_codes.ITEM_KIND, struct.pack('>i', kind))
        self.m.write(self.BALL + 0x8CC, struct.pack('>i', -1))
        for n in range(0x10, 0x80, 4):
            self.m.write(self.cpu.r[1] + n, struct.pack('>I', 0x5000 + n))
        kept = self.cpu.run(self.names['open'], r3=self.MANAGER, r28=self.BALL, r29=kind, r30=task, r31=55)
        self.assertEqual((self.cpu.r[14:], self.cpu.r[3], self.cpu.r[1]), (kept, self.MANAGER, 0x80600000))
        return self.m_signed(self.cpu.r[10])

    @staticmethod
    def m_signed(value):
        return struct.unpack('>i', struct.pack('>I', value))[0]

    def close(self, result):
        self.cpu.run(self.names['close'], r3=result)
        self.assertEqual((self.cpu.r[3], self.cpu.cr[2]), (result, result == 2))

    def openings(self):
        count = self.m.u32(brawl_codes.OPENED)
        return [struct.unpack('>4i', self.m.read(brawl_codes.OPENED + 4 + 16 * (n % brawl_codes.OPEN_SLOTS), 16))[1:] for n in range(count)]

    def test_a_poke_ball_brings_out_one_of_its_openers_team(self):
        self.pokemon, self.loaded = [105, 98, 133, 99], {98, 99, 105, 133}
        for task, team in self.FIGHTERS.items():
            out = []
            for _ in range(60):
                self.assertEqual(self.open(brawl_codes.POKE_BALL, task), -1)
                out.append(self.pokemon[self.field(brawl_codes.NEXT_POKEMON)])
            self.assertEqual(set(out), set(self.PICKS['pokemon'][str(team)]))
            self.assertGreater(min(out.count(kind) for kind in set(out)), 15)
        seen = set()
        for _ in range(60):  # nobody's: either team's
            self.open(brawl_codes.POKE_BALL, -1)
            seen.add(self.pokemon[self.field(brawl_codes.NEXT_POKEMON)])
        self.assertEqual(seen, {98, 99, 105, 133})

    def test_one_that_is_still_loading_gives_way_to_the_teams_other(self):
        self.pokemon, self.loaded = [105, 98, 99], {98, 105}
        for _ in range(20):
            self.assertEqual(self.open(brawl_codes.POKE_BALL, 101), -1)
            self.assertEqual(self.field(brawl_codes.NEXT_POKEMON), 1)
        self.loaded = {105}
        self.assertIn(self.open(brawl_codes.POKE_BALL, 101), (98, 99))  # not loaded, so the game brings out nothing
        self.close(1)
        self.assertEqual(self.openings()[-1], (101, 0x2A, -1))

    def test_other_items_open_as_always(self):
        self.pokemon, self.loaded = [105, 98], {98, 105}
        self.field(brawl_codes.NEXT_POKEMON, 1)
        self.assertEqual(self.open(0x0B, 103), -1)
        self.assertEqual(self.field(brawl_codes.NEXT_POKEMON), 1)
        self.close(3)
        self.assertEqual(self.openings(), [])

    def test_what_came_out_is_written_down_once(self):
        self.pokemon, self.loaded = [105], {105}
        self.make(98)  # not from an opening
        self.open(brawl_codes.POKE_BALL, 103)
        self.make(105)
        self.make(105)  # what it makes itself
        self.close(3)
        self.assertEqual(self.openings(), [(103, 0x2A, 105)])

    def test_an_assist_trophy_brings_out_its_openers_team(self):
        self.loaded = {134, 136, 171, 176}
        for task, team in self.FIGHTERS.items():
            out = []
            for _ in range(60):
                self.assertEqual(self.open(brawl_codes.TROPHY, task), -1)
                out.append(self.field(brawl_codes.NEXT_ASSIST))
            self.assertEqual(set(out), set(self.PICKS['assist'][str(team)]))
            self.assertGreater(min(out.count(kind) for kind in set(out)), 15)

    def test_a_late_assist_trophy_character_comes_out_of_the_same_spot(self):
        self.field(brawl_codes.NEXT_ASSIST, 134)
        self.loaded = {134}
        kind = self.open(brawl_codes.TROPHY, 103)
        self.assertIn(kind, (171, 176))
        self.close(1)
        self.assertEqual(self.openings(), [])
        self.tick()
        self.assertEqual(self.asked, [(kind, 1)])  # asked for in the second heap
        self.assertEqual((self.openings(), self.field(brawl_codes.NEXT_ASSIST)), ([], 134))
        self.loaded.add(kind)
        self.tick()
        self.assertEqual(self.openings(), [(103, 0, kind)])
        words = lambda start, count: struct.pack(f'>{count}I', *(0x5000 + start + 4 * n for n in range(count)))  # noqa: E731
        self.assertEqual([self.lot[0], *self.lot[3:]], [0, 55, 103, 0xFFFFFFFF, words(0x10, 2), words(0x58, 3), words(0x70, 3)])
        self.tick()
        self.assertEqual(len(self.openings()), 1)

    def tick(self):
        self.m.write(self.MANAGER + 0x10C8, struct.pack('>I', self.LIST))
        kept = self.cpu.run(self.names['tick'], r28=self.MANAGER, r31=self.throwing_out)
        self.assertEqual((self.cpu.r[14:], self.cpu.r[12]), (kept, self.LIST))

    def test_with_no_room_the_loaded_one_is_swapped_out(self):
        self.field(brawl_codes.NEXT_ASSIST, 134)
        self.loaded, self.room = {134}, False
        kind = self.open(brawl_codes.TROPHY, 104)
        self.close(1)
        self.tick()
        self.assertEqual(self.swapped, kind)
        self.cpu.run(self.names['draw_assist'], r3=self.MANAGER)
        self.assertEqual(self.cpu.r[3], kind)

    def test_one_that_cannot_come_is_drawn_again(self):
        self.field(brawl_codes.NEXT_ASSIST, 134)
        self.loaded = {134}
        self.open(brawl_codes.TROPHY, 104)
        self.close(1)
        for _ in range(brawl_codes.WAIT):
            self.tick()
        self.assertEqual(self.word(brawl_codes.NEXT + 4), 0)
        self.loaded |= {171, 176}
        self.tick()
        self.assertIn(self.openings()[0][2], (171, 176))

    def test_both_teams_next_are_loaded_ahead(self):
        self.cpu.run(self.names['draw_assist'], r3=self.MANAGER)
        first = self.cpu.r[3]
        self.assertIn(first, (134, 136, 171, 176))
        self.field(brawl_codes.NEXT_ASSIST, first)
        self.tick()
        self.assertEqual(self.asked, [])  # one at a time
        self.loaded = {first}
        self.tick()
        self.assertEqual({kind < 140 for kind, _ in self.asked}, {True, False})
        self.field(brawl_codes.ASSISTS_OUT, 1)
        self.asked = []
        self.tick()
        self.assertEqual(self.asked, [])  # not while one is out
        for second, heap in ((0, 0x23), (1, 6)):
            self.m.write(brawl_codes.STATE + brawl_codes.SECOND, struct.pack('>I', second))
            self.cpu.run(self.names['free_heap'])
            self.assertEqual(self.cpu.r[3], heap)
            kept = self.cpu.r[29]
            self.cpu.run(self.names['file_heap'])
            self.assertEqual(self.cpu.r[29], heap)
            self.cpu.r[29] = kept

    def test_only_the_teams_missing_pokemon_are_loaded(self):
        for _ in range(4):
            self.cpu.run(self.names['draw_pokemon'], r3=self.MANAGER)
            self.pokemon.append(self.m_signed(self.cpu.r[3]))
        self.assertEqual(sorted(self.pokemon), [98, 99, 105, 133])
        self.assertEqual({kind < 100 for kind in self.pokemon[:2]}, {True, False})  # the teams in turn
        self.cpu.run(self.names['draw_pokemon'], r3=self.MANAGER)
        self.assertEqual(self.m_signed(self.cpu.r[3]), -1)

    def test_nothing_is_changed_without_picks(self):
        text, bss = self.TEXT, self.BSS
        self.assertEqual(brawl_codes.hooks_for({44: 0}, None), brawl_codes.HOOKS)
        only = {'pokemon': self.PICKS['pokemon']}
        names = [hook[2] for hook in brawl_codes.hooks_for(None, only)]
        self.assertEqual(names, ['open', 'close', 'made', 'draw_pokemon'])
        memory, hooks = brawl_codes.item_codes({44: 0}, text, bss, self.PICKS)
        self.assertEqual(len(hooks), 15)
        for address, was, new in hooks:
            to = address + ((new & 0x3FFFFFC) ^ 0x2000000) - 0x2000000
            self.assertTrue(brawl_codes.CAVE <= to < brawl_codes.CAVE_END)


class Boot(unittest.TestCase):
    def test_the_safety_screen_is_moved_on_only_while_it_waits(self):
        m = FakeMemory()
        game = Game(m)
        game.scenes = {'scStrap': 0x90FF5820}
        m.write(0x805B8BA0 + 4, struct.pack('>I', 0x90FF5820))
        m.write(0x90FF5820 + 0x28, struct.pack('>I', 4))  # still setting up
        self.assertFalse(game.skip_safety_screen())
        m.write(0x90FF5820 + 0x28, struct.pack('>I', 5))
        self.assertTrue(game.skip_safety_screen())
        self.assertEqual(m.u32(0x90FF5820 + 0x28), 6)
        m.write(0x805B8BA0 + 4, struct.pack('>I', 0x90000000))  # another scene
        m.write(0x90FF5820 + 0x28, struct.pack('>I', 5))
        self.assertFalse(game.skip_safety_screen())


class Checks(unittest.TestCase):
    def test_verify_reports_what_the_game_did_not_take(self):
        settings = {'stage': 1, 'stocks': 3, 'fighters': [{'character': 0, 'level': 9, 'team': 0}]}
        read = {'stage': 2, 'stocks': 3, 'rule': 0, 'team_attack': True, 'item_switch': '00' * 16,
                'fighters': [{'character': 0, 'level': 9, 'team': 0}]}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'Game.trace.jsonl'
            trace.TraceWriter(path, 'brawl', settings, read).end(0, 'no_contest')
            wrong = BrawlAdapter('unused').verify(path, settings)
        self.assertEqual(wrong, ['stage: asked 1, got 2', 'rule: asked stock, got 0'])

    def test_verify_reports_another_teams_pokemon(self):
        fighters = [{'character': 0, 'level': 9, 'team': i // 2} for i in range(4)]
        settings = {'stage': 1, 'stocks': 3, 'fighters': fighters, 'items': [61], 'summons': {'pokemon': {'0': [98], '1': [133]}}}
        read = {'stage': 1, 'stocks': 3, 'rule': 1, 'team_attack': True, 'item_switch': item_switch([61], settings['summons']).hex(), 'fighters': fighters}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'Game.trace.jsonl'
            trace.TraceWriter(path, 'brawl', settings, read).end(0, 'stocks', itemLocks=4, summons=[[9, 0, 'pokemon', 98], [20, 3, 'pokemon', 98]])
            wrong = BrawlAdapter('unused').verify(path, settings)
        self.assertEqual(len(wrong), 1)
        self.assertIn('pokemon 98 came out for fighter 4', wrong[0])

    def test_the_catalog_lists_every_pokemon_and_assist_trophy(self):
        import re
        text = (Path(__file__).resolve().parents[2] / 'apps/api/src/seed/summons/brawl.ts').read_text(encoding='utf8')
        for kind, bits in brawl_items.SUMMON_BITS.items():
            self.assertEqual({int(n) for n in re.findall(rf"\[(\d+), '{kind}'", text)}, set(bits))

    def test_items_off_the_catalog_are_refused(self):
        with self.assertRaises(Exception):
            BrawlAdapter('unused').setup_match({'items': [1], 'fighters': [{}] * 4}, tempfile.gettempdir())


class Catalog(unittest.TestCase):
    def test_the_pool_is_the_39_fighters(self):
        brawl = games.get('brawl')
        names = [brawl.characters[i] for i in brawl.fighter_ids]
        self.assertEqual(len(names), 39)
        for name in ('Sheik', 'Zero Suit Samus', 'Charizard', 'Squirtle', 'Ivysaur', 'Sonic', 'Ice Climbers'):
            self.assertIn(name, names)
        for name in ('Popo', 'Nana', 'Charizard (Trainer)'):
            self.assertNotIn(name, names)
        self.assertEqual(brawl.characters[0x13], 'Marth')
        self.assertEqual(brawl.stages[0x21], 'Smashville')
        self.assertIsNone(games.get('ssb64').pool)


class Songs(unittest.TestCase):
    def test_every_league_stage_has_its_own_songs(self):
        self.assertEqual(set(brawl_songs.SONGS), set(games.get('brawl').stages))
        for _, songs in brawl_songs.SONGS.values():
            self.assertEqual(len({s[0] for s in songs}), len({s[1] for s in songs}))
            self.assertGreater(sum(s[2] for s in songs), 0)

    def test_the_voted_song_or_one_of_the_stages_own(self):
        self.assertEqual(pick_song({'stage': 6, 'song': '10022'}), 6 << 24 | 0x2726)  # Luigi Circuit on Mario Circuit
        with self.assertRaises(Exception):
            pick_song({'stage': 6, 'song': '9980'})  # Battlefield's
        own = {s[0] for s in brawl_songs.SONGS[6][1]}
        self.assertTrue(all(pick_song({'stage': 6}) & 0xFFFFFF in own for _ in range(50)))


class Display(unittest.TestCase):
    def test_watched_and_hidden_runs_set_their_own_speed_and_graphics(self):
        with tempfile.TemporaryDirectory() as folder:
            ini = Path(folder) / 'Dolphin.ini'
            ini.write_text('[General]\nGDBPort = 2345\n')
            configure(ini, fast=True, watched=False, fullscreen=False)
            text = ini.read_text()
            self.assertNotIn('GDBPort', text)
            self.assertIn('EmulationSpeed = 0.0', text)
            self.assertIn('GFXBackend = Null', text)
            configure(ini, fast=False, watched=True, fullscreen=False)
            text = ini.read_text()
            self.assertIn('EmulationSpeed = 1.0', text)
            self.assertIn('GFXBackend = D3D', text)
            self.assertIn('RenderWindowWidth = 1600', text)
            self.assertIn('InternalResolution = 3', (Path(folder) / 'GFX.ini').read_text())

class Faces(unittest.TestCase):
    def test_every_league_fighter_has_a_portrait(self):
        import re
        import brawl_faces
        catalog = (Path(__file__).resolve().parents[2] / 'apps/api/src/seed/brawlCatalog.ts').read_text(encoding='utf8')
        fighters = re.findall(r'\[\d+, "([a-z0-9-]+)", "', catalog.split('BRAWL_STAGES')[0])
        self.assertEqual(len(fighters), 39)
        self.assertEqual(set(fighters), set(brawl_faces.PORTRAITS))
        self.assertTrue(all((brawl_faces.FACES / f'{slug}.png').exists() for slug in fighters))


if __name__ == '__main__':
    unittest.main()
