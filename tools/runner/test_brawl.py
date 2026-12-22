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
        self.assertEqual(read['fighters'], [{**f, 'costume': 0, 'knockback_taken': 1.0} for f in settings['fighters']])
        self.assertEqual(self.m.u8(0x90180F29) & 0x03, 0x02)  # bits that are not the rule or the player count are kept
        self.assertEqual(self.m.u8(0x9017F362) & 0x07, 1)  # the rules menu's copy says stock too
        self.assertEqual(self.m.u8(0x9017F364), 2)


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

    def test_the_catalog_has_no_containers_or_collectibles(self):
        items = games.get('brawl').items
        self.assertEqual(len(items), 48)
        for bit in (12, 13, 14, 60):  # CD, trophy, sticker, containers
            self.assertNotIn(bit, items)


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
