"""Brawl's side of the runner without the emulator: the catalog, turning the game's counters into samples, the settings
written to memory, and the check of what the game read back."""
import struct
import tempfile
import unittest
from pathlib import Path

import games
import match_trace as trace
from brawl_adapter import BrawlAdapter, Game, configure, to_sample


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

    def u32(self, address):
        return struct.unpack('>I', self.read(address, 4))[0]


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
        self.assertEqual(read['fighters'], settings['fighters'])
        self.assertEqual(self.m.u8(0x90180F29) & 0x03, 0x02)  # bits that are not the rule or the player count are kept
        self.assertEqual(self.m.u8(0x9017F362) & 0x07, 1)  # the rules menu's copy says stock too
        self.assertEqual(self.m.u8(0x9017F364), 2)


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

    def test_items_are_refused_until_supported(self):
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


class Display(unittest.TestCase):
    def test_watched_and_hidden_runs_set_their_own_speed_and_graphics(self):
        with tempfile.TemporaryDirectory() as folder:
            ini = Path(folder) / 'Dolphin.ini'
            configure(ini, fast=True, watched=False, fullscreen=False)
            text = ini.read_text()
            self.assertIn('EmulationSpeed = 0.0', text)
            self.assertIn('GFXBackend = Null', text)
            configure(ini, fast=False, watched=True, fullscreen=False)
            text = ini.read_text()
            self.assertIn('EmulationSpeed = 1.0', text)
            self.assertIn('GFXBackend = D3D', text)
            self.assertIn('RenderWindowWidth = 1600', text)
            self.assertIn('InternalResolution = 3', (Path(folder) / 'GFX.ini').read_text())


if __name__ == '__main__':
    unittest.main()
