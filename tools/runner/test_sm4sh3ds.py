"""Smash 4 for 3DS: catalog, item switch, setup checks and the trace from the game's counters, without Azahar."""

import struct
import unittest

import games
import sm4sh3ds_catalog as catalog
import sm4sh3ds_setup as setup
import sm4sh_catalog as wiiu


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
        self.assertEqual(setup.wrong_items(read(3, [33, 71]), {'items': [33, 71]}), [])
        self.assertEqual(setup.wrong_items(read(0, []), {'items': []}), [])

    def test_wrong(self):
        self.assertIn('items switched off', setup.wrong_items(read(0, [33]), {'items': [33]}))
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


if __name__ == '__main__':
    unittest.main()
