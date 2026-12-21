"""The Ultimate catalog: 96 fighters, the Mii builds, and the website's copy matching the runner's."""

import unittest

import export_ultimate_catalog
import ultimate_catalog as cat


class UltimateCatalog(unittest.TestCase):
    def test_ninety_six_fighters_in_thirty_two_trios(self):
        self.assertEqual(len(cat.POOL), 96)
        self.assertEqual(len(cat.POOL) % 3, 0)
        self.assertEqual(len([i for i in cat.POOL if i < 1000]), 89)  # SmashWiki's count

    def test_kinds(self):
        names = {n: i for i, n in cat.FIGHTERS.items()}
        self.assertEqual(names['Mario'], 0)
        self.assertEqual(names['Squirtle'], 0x24)  # PZENIGAME, the Trainer's
        self.assertEqual(names['Ice Climbers'], 0x4B)  # POPO
        self.assertEqual((names['Pyra'], names['Mythra']), (0x5A, 0x5B))
        self.assertEqual(names['Sora'], 0x5D)

    def test_mii_builds(self):
        self.assertEqual(len(cat.MII_BUILDS), 10)
        for fighter, build in cat.MII_BUILDS.items():
            self.assertIn(build['kind'], (cat.MII_BRAWLER, cat.MII_SWORDFIGHTER, cat.MII_GUNNER))
            self.assertRegex(build['specials'], r'^[123]{4}$')
            self.assertEqual(cat.fighter_kind(fighter), build['kind'])
        specials = [(b['kind'], b['specials']) for b in cat.MII_BUILDS.values()]
        self.assertEqual(len(set(specials)), len(specials), 'two Miis of a class share specials')
        self.assertEqual(cat.fighter_kind(0x00), 0x00)

    def test_stages_and_items(self):
        self.assertEqual(len(cat.STAGES), 115)
        self.assertEqual(cat.STAGES[0], (0, 'Battlefield'))
        self.assertEqual(cat.ITEMS[104], 'Smash Ball')
        for container in (1, 2, 3, 4, 5):
            self.assertNotIn(container, cat.ITEMS)
        self.assertGreaterEqual(len(cat.ITEMS) - len(cat.ALWAYS_ON), 32 * 2 + 2)  # two per team and two on waivers

    def test_website_copy_is_current(self):
        with open(export_ultimate_catalog.OUT, encoding='utf8') as f:
            self.assertEqual(f.read(), export_ultimate_catalog.render(), 'run export_ultimate_catalog.py')


if __name__ == '__main__':
    unittest.main()
