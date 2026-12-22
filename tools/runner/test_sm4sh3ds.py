"""Smash 4 for 3DS: catalog, item switch, setup checks and the trace from the game's counters, without Azahar."""

import json
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import games
import sm4sh3ds_adapter
import sm4sh3ds_catalog as catalog
import sm4sh3ds_codes as codes
import sm4sh3ds_setup as setup
import sm4sh_catalog as wiiu
from sm4sh3ds_adapter import Sm4sh3dsAdapter


class Catalog(unittest.TestCase):
    def test_tables_agree(self):
        self.assertEqual(len(catalog.FIGHTERS), 48)  # the base game without the Mii Fighters
        self.assertFalse(set(catalog.FIGHTERS) & wiiu.MIIS)
        self.assertEqual(sorted(catalog.KIND_UI), sorted(catalog.FIGHTERS))
        self.assertLessEqual(set(catalog.LEAGUE), set(catalog.POOL))
        self.assertEqual(len(catalog.LEAGUE), 39)
        self.assertEqual(len(catalog.STAGES), 28)
        self.assertEqual(sorted(tile for _, _, tile in catalog.STAGES.values()), list(range(28)))
        self.assertEqual(len(catalog.STAGE_TILES), 28)
        self.assertEqual(len(catalog.CELLS), 71)
        self.assertEqual(len(catalog.ITEMS), 70)  # every cell but Containers
        self.assertNotIn(catalog.CONTAINERS, catalog.ITEMS)
        self.assertEqual(catalog.ITEMS[71][1], 'smash-ball')
        self.assertEqual(catalog.ITEMS[33][1], 'fire-flower')
        self.assertNotIn(0, catalog.ITEMS)

    def test_registered(self):
        game = games.get('smash4-3ds')
        self.assertEqual(game.fighter_ids, list(catalog.POOL))
        self.assertEqual(game.characters[19], 'Mr. Game & Watch')
        self.assertEqual(game.stages[40], 'Duck Hunt')
        self.assertEqual(game.items[71], 'Smash Ball')
        self.assertTrue(game.wide)

    def test_switch(self):
        data = catalog.switch([33, 71])
        self.assertEqual(data, bytes.fromhex('0000000002000000' '80ffffff'))  # bit 33 in byte 4, bit 71 in byte 8, 72 to 95 always on
        self.assertEqual(catalog.items_on(data), ({33, 71}, False))
        self.assertEqual(catalog.items_on(catalog.switch([]))[0], set())


def read(items_on, items, containers=False):
    data = bytearray(catalog.switch(items))
    if containers:
        data[0] |= 1 << catalog.CONTAINERS
    return {'items_on': items_on, 'item_switch': bytes(data).hex()}


class Items(unittest.TestCase):
    def test_match(self):
        self.assertEqual(setup.wrong_items(read(2, [33, 71]), {'items': [33, 71]}), [])
        self.assertEqual(setup.wrong_items(read(3, [33, 71]), {'items': [33, 71], 'item_frequency': 'high'}), [])
        self.assertEqual(setup.wrong_items(read(0, []), {'items': []}), [])

    def test_wrong(self):
        self.assertIn('item frequency: asked 2, got 0', setup.wrong_items(read(0, [33]), {'items': [33]}))
        self.assertIn('items on but not asked for: Bob-omb', setup.wrong_items(read(3, [33, 37]), {'items': [33]}))
        self.assertIn('items asked for but off: Fire Flower', setup.wrong_items(read(3, [71]), {'items': [33, 71]}))
        self.assertIn('containers are on', setup.wrong_items(read(3, [33], containers=True), {'items': [33]}))


class Objects(unittest.TestCase):
    def test_found_by_their_heap_block(self):
        heap = bytearray(0x10000)
        for player, at in enumerate((0x100, 0x2000, 0x4000, 0x8000)):
            struct.pack_into('<II', heap, at, catalog_chunk := setup.CHUNK, setup.OBJECT_SIZE)
            struct.pack_into('<i', heap, at + 0xC + 8, player)
        struct.pack_into('<II', heap, 0x9000, setup.CHUNK, 0x20)  # another kind of block

        class Rpc:
            def read(self, address, size):
                at = address - setup.HEAP[0]
                return bytes(heap[at:at + size]) if at < len(heap) else bytes(size)
        found = setup.fighter_objects(Rpc())
        self.assertEqual(found, {k: setup.HEAP[0] + at + 0xC for k, at in enumerate((0x100, 0x2000, 0x4000, 0x8000))})


class Memory:
    """The game's memory, for the parts that only read and write it."""
    def __init__(self, words=()):
        self.bytes = {}
        for at, word in dict(words).items():
            self.write(at, struct.pack('<I', word))

    def write(self, at, data):
        self.bytes.update({at + k: b for k, b in enumerate(data)})

    def read(self, at, size):
        return bytes(self.bytes.get(at + k, 0) for k in range(size))

    def u32(self, at):
        return struct.unpack('<I', self.read(at, 4))[0]


SETTINGS = {'fighters': [{'character': 3, 'level': 9, 'team': 0}, {'character': 8, 'level': 9, 'team': 0},
                         {'character': 5, 'level': 9, 'team': 1}, {'character': 3, 'level': 9, 'team': 1}],
            'stage': 1, 'stocks': 4, 'items': [33, 71], 'item_frequency': 'high', 'team_attack': False, 'minutes': 2.5}


class Rules(unittest.TestCase):
    def test_written(self):
        memory = Memory()
        setup.Setup(memory, lambda: True).set_rules(SETTINGS)
        self.assertEqual(memory.read(setup.RULES + setup.TEAM_ATTACK, 2), bytes([0, 3]))  # whole minutes; the clock gets the rest
        for at in (setup.RULES + setup.ITEMS_ON, setup.MENU_ITEMS):  # the battle takes its items from the second
            self.assertEqual(memory.read(at, 1), b'\3')
        self.assertEqual(memory.read(setup.RULES + setup.ITEM_BITS, 12), catalog.switch([33, 71]))
        self.assertEqual(catalog.menu_switch([33])[0], 0)
        self.assertEqual(memory.read(setup.MENU_ITEMS + 4, 12), catalog.menu_switch([33, 71]))
        self.assertEqual(memory.read(setup.MENU_ITEMS + 4, 1), b'\1')  # the Smash Ball
        setup.Setup(memory, lambda: True).set_rules({'stocks': 4})
        self.assertEqual(memory.read(setup.RULES + setup.TEAM_ATTACK, 2), bytes([1, 0]))
        self.assertEqual(memory.read(setup.MENU_ITEMS, 1), b'\0')

    def test_frequency(self):
        rate = lambda name: setup.frequency({'items': [33], 'item_frequency': name})
        self.assertEqual([rate(n) for n in ('off', 'very_low', 'low', 'medium', 'high', 'very_high')], [0, 1, 1, 2, 3, 3])
        self.assertEqual(setup.frequency({'items': [], 'item_frequency': 'high'}), 0)
        self.assertLessEqual(set(games.get('smash4-3ds').item_frequencies), set(setup.FREQUENCIES))

    def test_object_kinds(self):
        self.assertEqual(sorted(catalog.OBJECT_KINDS.values()), sorted(catalog.ITEMS))
        self.assertLess(max(catalog.OBJECT_KINDS), codes.KINDS)

    def test_costumes(self):
        self.assertEqual(sorted(catalog.TEAM_COSTUMES), sorted(catalog.FIGHTERS))
        self.assertTrue(all(red != blue and 0 <= red < 8 and 0 <= blue < 8 for red, blue in catalog.TEAM_COSTUMES.values()))
        self.assertEqual(setup.costumes(SETTINGS['fighters']), [0, 3, 2, 2])

    def test_clock(self):
        memory = Memory({setup.MELEE + 0x4C: 7200})
        game = setup.Setup(memory, lambda: True)
        game.exact_time(2.5)  # not the match's time yet
        self.assertEqual(memory.u32(setup.MELEE + 0x4C), 7200)
        memory.write(setup.MELEE + 0x4C, struct.pack('<I', 10800))
        game.exact_time(2.5)
        self.assertEqual(memory.u32(setup.MELEE + 0x4C), 9000)
        self.assertFalse(game.clock_is_set())
        for at, value in ((setup.CLOCK, 0x31000000), (0x31000000 + setup.LEFT, 8990), (0x31000000 + setup.GONE_BY, 10)):
            memory.write(at, struct.pack('<I', value))
        self.assertTrue(game.clock_is_set())
        self.assertEqual((game.time_left(), game.clock_total()), (8990, 9000))


class Codes(unittest.TestCase):
    def test_fits(self):
        code, labels = codes.program()
        self.assertLessEqual(codes.CAVE + len(code), codes.CAVE_END)
        self.assertLessEqual({name for _, name, _ in codes.HOOKS.values()}, set(labels))
        self.assertLessEqual(codes.OWNERS + codes.KINDS, codes.TOUCHER)
        ends = [at + 16 + codes.ENTRY * slots for at, slots in ((codes.TOOK, codes.TOOK_SLOTS), (codes.GONE, codes.GONE_SLOTS), (codes.LAUNCH, codes.LAUNCH_SLOTS))]
        self.assertLessEqual(ends[0], codes.GONE)
        self.assertLessEqual(ends[1], codes.LAUNCH)
        self.assertLessEqual(ends[2], codes.DATA_END)

    def test_installed(self):
        memory = Memory({at: there for at, (there, _, _) in codes.HOOKS.items()})
        self.assertFalse(codes.installed(memory, {5: 1}))
        codes.install(memory, {5: 1})
        self.assertTrue(codes.installed(memory, {5: 1}))
        self.assertFalse(codes.installed(memory, {5: 0}))
        self.assertEqual(memory.read(codes.OWNERS + 4, 3), bytes([255, 1, 255]))
        at, labels = 0x65DD0C, codes.program()[1]
        word = memory.u32(at)
        self.assertEqual((word >> 24, at + 8 + 4 * (word & 0xFFFFFF)), (0xEB, labels['hand']))
        with self.assertRaises(ValueError):  # the hooks are there already: this isn't the game's own code
            codes.install(memory, {5: 1})

    def test_lists(self):
        memory = Memory({codes.TOOK: 3})
        for k in range(3):
            memory.write(codes.TOOK + 16 + 16 * k, struct.pack('<4I', k, 1, 2, 3))
        self.assertEqual(codes.entries(memory, codes.TOOK, 32, 1), ([(1, 1, 2, 3), (2, 1, 2, 3)], 3))
        memory.write(codes.TOOK, struct.pack('<I', 40))  # more than fit since the last look: the newest 32
        self.assertEqual(len(codes.entries(memory, codes.TOOK, 32, 3)[0]), 32)


class Details(unittest.TestCase):
    def test_hit_and_knockout(self):
        sample = [{'hitBy': 2}, {'hitBy': 2}, {'hitBy': None}, {'hitBy': None, 'koBy': 0}]
        gone = [None, None, None, (2, 999)]
        got = Sm4sh3dsAdapter._details(sample, 1000, [(990, True, True), (900, True, True), (990, True, True), None], gone, [0] * 4)
        self.assertEqual(got[0], {'hitBy': 2, 'item': True, 'down': True})
        self.assertEqual(got[1], {'hitBy': 2})  # that launch was long ago
        self.assertEqual(got[2], {'hitBy': None})
        self.assertEqual(got[3], {'hitBy': None, 'koBy': 0, 'zone': 'side', 'edge': 'left'})
        self.assertEqual(gone, [None] * 4)

    def test_gave_a_stock_stays_marked(self):
        got = Sm4sh3dsAdapter._details([{'hitBy': None, 'gaveStock': True}], 1000, [None], [None], [0])
        self.assertEqual(got, [{'hitBy': None, 'gaveStock': True}])

    def test_over_the_top(self):
        for frame, depth, zone in ((998, 0, 'top'), (870, -347, 'star'), (857, 0, 'screen')):
            got = Sm4sh3dsAdapter._details([{'hitBy': None, 'koBy': 1}], 1000, [None], [(0, frame)], [depth])
            self.assertEqual((got[0]['zone'], got[0]['edge']), (zone, None))


class Hangs(unittest.TestCase):
    def test_a_hung_azahar_ends_the_battle(self):
        adapter = Sm4sh3dsAdapter('game.3ds')
        adapter.settings = {'fighters': [{'team': 0}, {'team': 0}, {'team': 1}, {'team': 1}]}
        adapter._alive = lambda: True

        def silent():
            raise TimeoutError('Azahar did not answer')
        adapter.counters = silent
        with mock.patch.object(sm4sh3ds_adapter, 'STALL_SECONDS', 0.3):
            adapter._follow()
        self.assertIn('stopped responding', str(adapter.error))
        self.assertTrue(adapter.done)


class Verify(unittest.TestCase):
    def check(self, settings=(), read=(), end=()):
        settings = {**SETTINGS, **dict(settings)}
        found = {'stage': 1, 'stocks': 4, 'team_attack': False, 'minutes': 2.5, 'rule': 1, 'teams': 1, 'items_on': 3, 'items': [33, 71],
                 'item_switch': catalog.switch([33, 71]).hex(), 'item_owners': 0,
                 'fighters': [{'character': f['character'], 'level': 9, 'team': f['team'], 'costume': c, 'costume_asked': c, 'knockback_taken': 1.0}
                              for f, c in zip(settings['fighters'], (0, 3, 2, 2))], **dict(read)}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'Game.trace.jsonl'
            path.write_text('\n'.join(json.dumps(line) for line in (
                {'kind': 'start', 'version': 1, 'settings': settings, 'read': found},
                {'kind': 'end', 'frame': 9, 'reason': 'time', 'pickups': [], 'itemLocks': True, 'knockbackTaken': [1.0] * 4, **dict(end)})), encoding='utf8')
            adapter = Sm4sh3dsAdapter.__new__(Sm4sh3dsAdapter)
            return adapter.verify(path, settings)

    def test_match(self):
        self.assertEqual(self.check(), [])
        self.assertEqual(self.check({'item_owners': {'33': 0, '71': 1}}, {'item_owners': 2}, {'pickups': [[5, 0, 33], [6, 2, 71]]}), [])

    def test_a_cursor_that_ignores_light_pushes_still_arrives(self):
        for lightest, shortest in ((0.5, 1), (0.3, 3)):  # the stick strength and the frames it takes to move it
            place, stick = [45.0, 183.0], [None]

            class Rpc:
                read = staticmethod(lambda at, size: struct.pack('<2f', *place))
                hold = staticmethod(lambda stick_=None, **more: stick.__setitem__(0, more.get('stick', stick_)))
                release = staticmethod(lambda: stick.__setitem__(0, None))

            def pause(seconds):
                frames = round(seconds * 60)
                if stick[0] and frames >= shortest:
                    for axis, way in ((0, 1), (1, -1)):
                        if abs(stick[0][axis]) >= lightest:
                            place[axis] += way * stick[0][axis] * 4 * frames
            menus = setup.Setup.__new__(setup.Setup)
            menus.r, menus.cursor, menus.check, menus.pause = Rpc, 0, lambda: None, pause
            menus.goto(36, 200, seconds=2)
            self.assertLess(abs(place[1] - 200), 16)

    def test_a_lost_handicap_is_put_back(self):
        kept = {1000 * k + setup.KNOCKBACK: v for k, v in enumerate((0.97, 1.0, 1.0, 1.03))}
        adapter = Sm4sh3dsAdapter.__new__(Sm4sh3dsAdapter)
        adapter.entries, adapter.ratios, adapter.put_back = [0, 1000, 2000, 3000], [0.97, 0.97, 1.03, 1.03], []
        adapter.rpc = mock.Mock(f32=kept.get, write=lambda at, raw: kept.__setitem__(at, struct.unpack('<f', raw)[0]))
        for frame in (60, 61):
            adapter._keep_handicaps(frame, [[4], [0], [2], [1]])  # the second fighter is out
        self.assertEqual(adapter.put_back, [[60, 2, 1.0]])
        self.assertAlmostEqual(kept[2000 + setup.KNOCKBACK], 1.03, 5)

    def test_every_setting_is_checked(self):
        self.assertIn('team_attack', self.check(read={'team_attack': True})[0])
        self.assertIn('minutes', self.check(read={'minutes': 3})[0])
        self.assertIn('item frequency', self.check(read={'items_on': 2})[0])
        self.assertIn('items in the battle', self.check(read={'items': [33]})[0])
        self.assertIn('knockback', self.check(end={'knockbackTaken': [1, 1, 1.2, 1]})[0])
        self.assertEqual(self.check(end={'knockbackTaken': [1, 1, None, None]}), [])  # those two are out
        uneven = [{**f, 'handicap': 9 if f['team'] == 0 else 1} for f in SETTINGS['fighters']]
        self.assertEqual(len(self.check({'fighters': uneven})), 4)
        self.assertIn("other team's item 71", self.check({'item_owners': {'33': 0, '71': 1}}, {'item_owners': 2}, {'pickups': [[6, 0, 71]]})[0])
        self.assertIn('not in force', self.check({'item_owners': {'33': 0}}, {'item_owners': 1}, {'itemLocks': False})[0])
        wrong = json.loads(json.dumps([{'character': f['character'], 'level': 9, 'team': f['team'], 'costume': 5, 'costume_asked': 0} for f in SETTINGS['fighters']]))
        self.assertIn('costume', self.check(read={'fighters': wrong})[0])


if __name__ == '__main__':
    unittest.main()
