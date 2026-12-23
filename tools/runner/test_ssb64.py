"""Smash 64's side of the runner without the emulator: the battle request and turning the game's counters into samples."""
from pathlib import Path
import tempfile
import json
import unittest

import ssb64_adapter

import games
import match_trace as trace
import n64_codes
from ssb64_adapter import REMIX_EXTENDED_ITEMS, REMIX_ITEM_CONTAINERS, REMIX_MAIN_SONGS, REMIX_OTHER_SONGS, RemixAdapter, request_lines, to_sample, Ssb64Adapter


def row(players):
    """players: (lives left after this one, percent, kos given to each player, damage taken from each player, self-destructs)."""
    return {'kind': 'sample', 'p': [[s, p, *kos, *taken, sd] for s, p, kos, taken, sd in players]}


QUIET = (3, 0, (0, 0, 0, 0), (0, 0, 0, 0), 0)


class Requests(unittest.TestCase):
    def test_the_request_lists_every_setting(self):
        settings = {'fighters': [{'character': 1, 'level': 9, 'team': 0}, {'character': 7, 'level': 3, 'team': 1}],
                    'stage': 6, 'stocks': 3, 'items': [4, 7], 'item_frequency': 'high'}
        lines = request_lines(settings, 'C:/x/out.jsonl', fast=True).splitlines()
        seeds = {next(line for line in request_lines(settings, 'o', fast=True).splitlines() if line.startswith('seed ')) for _ in range(3)}
        self.assertEqual(len(seeds), 3)  # matches without a seed of their own never repeat
        self.assertIn('seed 77', request_lines({**settings, 'seed': 77}, 'o', fast=True).splitlines())
        self.assertIn('stage 6', lines)
        self.assertIn('items 144', lines)  # bits 4 and 7
        self.assertIn('rate 4', lines)
        self.assertIn('fighter 7 3 1 9 0 0', lines)
        self.assertEqual(lines[-1], 'out C:/x/out.jsonl')

    def test_item_readback_and_verification(self):
        settings = dict(fighters=[], stage=1, stocks=3, items=[7, 4], item_frequency='high')
        actual = Ssb64Adapter._read(dict(fighters=[], stage=1, stocks=3, items=144, rate=4, team_attack=1))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'match.trace.jsonl'
            writer = trace.TraceWriter(path, 'ssb64', settings, actual)
            writer.end(0, 'no_contest')
            adapter = Ssb64Adapter('unused')
            self.assertEqual(adapter.verify(path, settings), [])
            self.assertEqual(len(adapter.verify(path, dict(settings, items=[], team_attack=False))), 3)

    def test_items_off_the_list_fail_the_check(self):
        settings = dict(fighters=[], stage=1, stocks=3, items=[7], item_frequency='high')
        actual = Ssb64Adapter._read(dict(fighters=[], stage=1, stocks=3, items=128, rate=4, team_attack=1))
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'match.trace.jsonl'
            writer = trace.TraceWriter(path, 'ssb64', settings, actual)
            writer.end(0, 'stocks', observedItems=[{'frame': 5, 'item': 7}, {'frame': 9, 'item': 1}, {'frame': 12, 'item': 40}])
            wrong = Ssb64Adapter('unused').verify(path, settings)
        self.assertEqual(wrong, ['item 1 appeared at frame 9 but was not on the list'])  # a barrel; kind 40 is not an item switch

    def test_remix_writes_its_settings_and_checks_them(self):
        settings = dict(fighters=[], stage=6, stocks=1, items=[7], item_frequency='medium')
        adapter = RemixAdapter('unused')
        lines = request_lines(settings, 'o', fast=False, pokes=adapter.pokes(settings)).splitlines()
        self.assertIn(f'poke {REMIX_ITEM_CONTAINERS} 1', lines)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'match.trace.jsonl'
            got = [[a, 0 if a == REMIX_ITEM_CONTAINERS else v] for a, v in adapter.pokes(settings)]  # the game kept containers on
            read = dict(fighters=[], stage=6, stocks=1, items=136, rate=3, team_attack=1, pokes=got)  # Remix keeps the egg bit
            writer = trace.TraceWriter(path, 'smash-remix', settings, Ssb64Adapter._read(read))
            writer.end(0, 'stocks', observedItems=[])
            self.assertEqual(adapter.verify(path, settings), [f'setting 0x{REMIX_ITEM_CONTAINERS:08X}: asked 1, got 0'])

    def test_remix_items_use_their_own_switches(self):
        settings = dict(fighters=[], stage=6, stocks=1, items=[7, 0x2D, 0x38, 0x39], item_frequency='high')
        adapter = RemixAdapter('unused')
        lines = request_lines(settings, 'o', fast=False, pokes=adapter.pokes(settings), item_bit=adapter.item_bit).splitlines()
        self.assertIn(f'items {(1 << 7) | (1 << 20) | (1 << 31)}', lines)  # Cloaking Device bit 20, Mr. Saturn bit 31
        self.assertIn(f'poke {REMIX_EXTENDED_ITEMS} 1', lines)  # the Stopwatch
        self.assertIn('rate 4', lines)
        read = RemixAdapter._read(dict(fighters=[], stage=6, stocks=1, items=(1 << 3) | (1 << 7) | (1 << 20) | (1 << 31), rate=4,
                                       team_attack=1, pokes=[[REMIX_EXTENDED_ITEMS, 1]]))
        self.assertEqual(read['items'], [3, 7, 0x2D, 0x38, 0x39])
        only_stopwatch = dict(settings, items=[0x39])
        self.assertIn('rate 4', request_lines(only_stopwatch, 'o', fast=False, item_bit=adapter.item_bit).splitlines())

    def test_no_items_means_no_item_rate(self):
        settings = {'fighters': [], 'stage': 0, 'stocks': 1, 'items': [], 'item_frequency': 'high'}
        self.assertIn('rate 0', request_lines(settings, 'o', fast=False).splitlines())


def run(words, base, regs, memory, random=None):
    """A tiny MIPS machine, enough for the ownership checks: where the code jumps out to, and the registers then."""
    names = {number: name for name, number in n64_codes.REG.items() if name not in ('fp',)}
    regs, at = {'zero': 0, **regs}, 0

    def step(word):
        op, rs, rt, low = word >> 26, names[word >> 21 & 31], names[word >> 16 & 31], word & 0xFFFF
        signed = low - 0x10000 if low & 0x8000 else low
        if op in (0x20, 0x21, 0x23, 0x24):
            regs[rt] = memory[regs[rs] + signed]
        elif op == 0x2B:
            memory[regs[rs] + signed] = regs[rt]
        elif word == 0x44800000:  # mtc1 zero, f0
            pass
        elif op == 0x09:
            regs[rt] = regs[rs] + signed
        elif op == 0x0B:
            regs[rt] = int(regs[rs] < low)
        elif op == 0x0D:
            regs[rt] = regs[rs] | low
        elif op == 0x0F:
            regs[rt] = low << 16
        elif word and op == 0 and word & 0x3F == 0x21:
            regs[names[word >> 11 & 31]] = regs[rs] + regs[rt]
        elif word:
            raise AssertionError(f'{word:08X}')
    while True:
        word = words[at]
        op = word >> 26
        if op == 0x02:
            step(words[at + 1])
            return (word & 0x3FFFFFF) << 2 | 0x80000000, regs
        if op == 0x03:
            assert (word & 0x3FFFFFF) << 2 | 0x80000000 == n64_codes.RANDOM and words[at + 1] == 0
            regs.update({'v0': random(regs['a0']), 'a0': 1, 't0': 1, 't8': 1, 't9': 1, 'at': 1})  # a call may change these
            at += 2
            continue
        if op in (0x01, 0x04, 0x05):
            a, b = regs[names[word >> 21 & 31]], regs.get(names[word >> 16 & 31])
            taken = a >= 0 if op == 0x01 else (a == b) == (op == 0x04)
            assert words[at + 1] == 0
            at += 1 + (word & 0xFFFF) if taken else 2
        else:
            step(word)
            at += 1


class Codes(unittest.TestCase):
    ITEM, FIGHTER, NEXT = 0x80200000, 0x80300000, 0x80210000

    def ask(self, hook, kind, team, free=True, touch=4):
        memory, changes = n64_codes.item_codes({'7': 0, '9': 1})
        address, _, new = changes[hook]
        base = (new[0] & 0x3FFFFFF) << 2 | 0x80000000
        words = [memory[a] for a in range(base, n64_codes.OWNERS, 4) if a in memory]
        flags = -1 if free else 1  # the top bit is is_allow_pickup
        ram = {self.ITEM + 0x2CE: flags, self.ITEM + 0x0C: kind, self.ITEM + 0x10: touch, self.FIGHTER + 0x0C: team, self.NEXT + 4: 0x99,
               0x80400000 + 0xB4: 0x99}
        ram.update({n64_codes.OWNERS + i: memory[n64_codes.OWNERS + i // 4 * 4] >> 24 - 8 * (i % 4) & 0xFF for i in range(n64_codes.KINDS)})
        out, _ = run(words, base, {'a1': self.ITEM, 's0': self.ITEM, 's8': self.ITEM, 'v0': self.FIGHTER, 's4': self.FIGHTER, 's7': self.FIGHTER,
                                   'a3': self.NEXT, 's1': self.NEXT, 'sp': 0x80400000, 't7': flags, 't6': int(free)}, ram)
        return out

    def test_only_the_owning_team_can_take_an_item(self):
        for hook, (take, leave) in enumerate(((0x801459DC, 0x80145BC8), (0x801363F8, 0x801364B4), (0x800E5680, 0x800E5BF4))):
            self.assertEqual(self.ask(hook, 7, 0), take)
            self.assertEqual(self.ask(hook, 7, 1), leave)
            self.assertEqual(self.ask(hook, 9, 1), take)
            self.assertEqual(self.ask(hook, 9, 0), leave)
            self.assertEqual(self.ask(hook, 21, 1), take)  # nobody owns Link's bombs
            self.assertEqual(self.ask(hook, 7, 0, free=False), leave)  # the game's own answer stands
        self.assertEqual(self.ask(2, 7, 1, touch=3), 0x800E5680)  # a thrown item still hits the other team
        self.assertEqual(n64_codes.item_codes({}), ({}, []))

    def test_a_ball_releases_one_of_its_teams_pokemon(self):
        from collections import Counter
        memory, changes = n64_codes.pokemon_codes({'0': [32, 44], '1': [33, 40, 41]})
        table = {a + i: memory[a] >> 24 - 8 * i & 0xFF for a in memory if a < n64_codes.RELEASE for i in range(4)}
        for (address, old, new), end in zip(changes, (0x8017CA6C, 0x8017CCE0)):
            self.assertEqual(old, (0x3C028019, 0x8C429450))
            base = (new[0] & 0x3FFFFFF) << 2 | 0x80000000
            words = [memory[a] for a in range(base, max(memory) + 4, 4) if a in memory]

            def release(team):
                came, sizes = Counter(), set()
                for number in range(12):
                    if sizes and number >= max(sizes):
                        break
                    ram = {self.ITEM + 0x14: team, **table}
                    out, regs = run(words, base, {'a0': 0x80500000, 't0': self.ITEM, 'sp': 0x80400000}, ram, lambda size: sizes.add(size) or number)
                    self.assertEqual((out, regs['a0'], regs['t0']), (end, 0x80500000, self.ITEM))
                    came[regs['v0'] + 31] += 1
                return came
            self.assertEqual(release(0), {32: 3, 44: 3})
            self.assertEqual(release(1), {33: 2, 40: 2, 41: 2})
            self.assertEqual(release(4), {32: 3, 44: 3, 33: 2, 40: 2, 41: 2})
        self.assertEqual(n64_codes.pokemon_codes(None), ({}, []))
        self.assertRaises(ValueError, n64_codes.pokemon_codes, {'0': [32], '1': []})
        both = n64_codes.match_codes({'item_owners': {'7': 0}, 'summons': {'pokemon': {'0': [32], '1': [33]}}})
        self.assertEqual((len(both[1]), len(both[0])), (5, len(n64_codes.item_codes({'7': 0})[0]) + len(n64_codes.pokemon_codes({0: [32], 1: [33]})[0])))

    def test_remix_chansey_lays_no_eggs_unless_they_are_listed(self):
        from ssb64_adapter import RemixAdapter, Ssb64Adapter
        remix, plain = RemixAdapter('x'), Ssb64Adapter('x')
        self.assertEqual(remix.changes({'items': [19]}), (n64_codes.NO_EGGS,))
        self.assertEqual((remix.changes({'items': [3, 19]}), plain.changes({'items': [19]})), ((), ()))
        settings = {'fighters': [], 'stage': 0, 'stocks': 1, 'items': [19], 'item_frequency': 'high'}
        line = f'change {0x8018124C} {0x31CF0008} {0x51E00039} {0x31CF0000} {0x51E00039}'
        self.assertIn(line, request_lines(settings, 'o', False, extra=remix.changes(settings)).splitlines())
        self.assertNotIn(line, request_lines(settings, 'o', False).splitlines())

    def test_handicaps_use_the_leagues_table(self):
        import struct
        numbers, rows = n64_codes.handicap_changes([{'handicap': 9}, {'handicap': 5}, {}, {'handicap': 5.1875}])
        self.assertEqual(numbers, [10, 9, 9, 13])
        self.assertEqual([address for address, _, _ in rows], [0x8012C878, 0x8012C890])
        deal, take = struct.unpack('>2f', struct.pack('>2I', *rows[1][2]))
        self.assertTrue(1.0 < deal / n64_codes.NEUTRAL[0] < 1.05 and 0.95 < take / n64_codes.NEUTRAL[1] < 1.0)

    def test_a_clock_is_a_stock_match_with_the_time_rule(self):
        settings = dict(fighters=[], stage=0, stocks=3)
        self.assertIn('rules 2', request_lines(settings, 'o', fast=False).splitlines())
        lines = request_lines({**settings, 'minutes': 8}, 'o', fast=False).splitlines()
        self.assertTrue({'rules 3', 'minutes 8'} <= set(lines))

    def test_wrong_team_pickups_and_unused_settings_fail_the_check(self):
        settings = dict(fighters=[{'character': 0, 'level': 9, 'team': 0}, {'character': 1, 'level': 9, 'team': 1, 'handicap': 7}],
                        stage=1, stocks=3, minutes=8, items=[7], item_frequency='high', item_owners={'7': 0})
        read = dict(stage=1, stocks=3, items=128, rate=4, team_attack=1, minutes=8, changes=4, fighters=[
            {'kind': 0, 'level': 9, 'team': 0, 'handicap': 9, 'costume': 0}, {'kind': 1, 'level': 9, 'team': 1, 'handicap': 11, 'costume': 2}])

        def problems(pickups, **changes):
            with tempfile.TemporaryDirectory() as folder:
                path = Path(folder) / 'match.trace.jsonl'
                writer = trace.TraceWriter(path, 'ssb64', settings, Ssb64Adapter._read({**read, **changes}))
                writer.end(0, 'stocks', observedItems=[], pickups=pickups)
                return Ssb64Adapter('unused').verify(path, settings)
        self.assertEqual(problems([[5, 0, 7]]), [])
        self.assertEqual(problems([[5, 1, 7]]), ["fighter 2 picked up the other team's item 7 at frame 5"])
        self.assertEqual(problems([], minutes=100, changes=1), ['minutes: asked 8, got 100', 'changes to the game: asked 4, got 1'])


class Samples(unittest.TestCase):
    def test_damage_is_credited_to_who_dealt_it(self):
        before = row([QUIET] * 4)
        after = row([QUIET, (3, 12, (0,) * 4, (0, 0, 12, 0), 0), QUIET, QUIET])
        self.assertEqual(to_sample(after, before)[1], {'stocks': 4, 'percent': 12, 'hitBy': 2})

    def test_how_a_fighter_was_hit_and_went(self):
        before, after = row([QUIET] * 4), row([QUIET, (3, 12, (0,) * 4, (0, 0, 12, 0), 0), QUIET, (2, 0, (0,) * 4, (0,) * 4, 1)])
        for r, last in ((before, [(0, 0, -1, 0)] * 4), (after, [(0, 0, -1, 0), (1, 1, -1, 0), (0, 0, -1, 0), (0, 0, 1, -1)])):
            for player, extra in zip(r['p'], last):
                player += extra
        fighters = to_sample(after, before)
        self.assertEqual((fighters[1]['item'], fighters[1]['down']), (True, True))
        self.assertEqual((fighters[3]['zone'], fighters[3]['edge'], fighters[3]['koBy']), ('side', 'left', -1))
        self.assertNotIn('zone', fighters[1])

    def test_the_game_says_who_scored_each_knockout(self):
        before = row([QUIET, (3, 90, (0,) * 4, (0, 0, 90, 0), 0), QUIET, QUIET])
        after = row([(3, 0, (0, 1, 0, 0), (0,) * 4, 0), (2, 0, (0,) * 4, (0, 0, 90, 0), 0), QUIET, QUIET])
        self.assertEqual(to_sample(after, before)[1]['koBy'], 0)  # player 1 hit them, but player 0 got the knockout
        sd = row([QUIET, (2, 0, (0,) * 4, (0, 0, 90, 0), 1), QUIET, QUIET])
        self.assertEqual(to_sample(sd, before)[1]['koBy'], -1)

    def test_the_tracker_follows_the_games_credit(self):
        settings = {'fighters': [{'character': c, 'level': 9, 'team': c // 2} for c in range(4)], 'stage': 0, 'stocks': 3}
        tracker = trace.Tracker(settings)
        rows = [row([QUIET] * 4),
                row([QUIET, QUIET, (3, 40, (0,) * 4, (0, 40, 0, 0), 0), QUIET]),
                row([(3, 0, (0, 0, 1, 0), (0,) * 4, 0), QUIET, (2, 0, (0,) * 4, (0, 40, 0, 0), 0), QUIET])]
        before = None
        for frame, now in enumerate(rows):
            tracker.add(frame * 10, to_sample(now, before))
            before = now
        lines = tracker.now()
        self.assertEqual(lines[0]['kos'], 1)
        self.assertEqual(lines[1]['kos'], 0)
        self.assertEqual(lines[1]['ko_assists'], 1)
        self.assertEqual(lines[1]['damage_dealt'], 40)


    def test_taking_a_teammates_life_is_not_a_fall(self):
        settings = {'fighters': [{'character': c, 'level': 9, 'team': c // 2} for c in range(4)], 'stage': 6, 'stocks': 2}
        tracker = trace.Tracker(settings)
        out = (-1, 40, (0,) * 4, (0,) * 4, 2)  # player 0 lost both lives to self-destructs
        rows = [row([(1, 0, (0,) * 4, (0,) * 4, 0), QUIET, QUIET, QUIET]),
                row([(0, 40, (0,) * 4, (0,) * 4, 1), QUIET, QUIET, QUIET]),
                row([out, QUIET, QUIET, QUIET]),
                row([(-2, 40, (0,) * 4, (0,) * 4, 2), (2, 0, (0,) * 4, (0,) * 4, 0), QUIET, QUIET]),  # takes a life from player 1
                row([(0, 0, (0,) * 4, (0,) * 4, 2), (2, 0, (0,) * 4, (0,) * 4, 0), QUIET, QUIET]),
                row([(-1, 0, (0,) * 4, (0,) * 4, 2), (2, 0, (0,) * 4, (0,) * 4, 0), (3, 0, (1, 0, 0, 0), (0,) * 4, 0), QUIET])]
        before = None
        for frame, now in enumerate(rows):
            tracker.add(frame * 10, to_sample(now, before))
            before = now
        lines = tracker.now()
        self.assertEqual((lines[0]['stocks_lost'], lines[0]['sds']), (3, 2))  # two self-destructs, then player 2's knockout
        self.assertEqual(lines[2]['kos'], 1)
        self.assertEqual((lines[1]['stocks_lost'], lines[1]['stocks']), (0, 3))


class Catalog(unittest.TestCase):
    def test_reject_other_revisions_before_launch(self):
        with tempfile.TemporaryDirectory() as folder:
            image = Path(folder) / 'other.z64'
            image.write_bytes(b'other revision')
            with self.assertRaises(ValueError):
                games.SSB64.check_image(image)

    def test_smash_64_lists_its_roster(self):
        game = games.get('ssb64')
        self.assertEqual(len(game.characters), 12)
        self.assertEqual(len(game.stages), 9)
        self.assertEqual(game.characters[11], 'Ness')


class Display(unittest.TestCase):
    def test_each_run_sets_its_own_speed_and_size(self):
        import json, tempfile
        from pathlib import Path
        from ssb64_adapter import configure, N64_SETTINGS
        with tempfile.TemporaryDirectory() as folder:
            config = Path(folder) / 'config.ini'
            config.write_text(json.dumps({'ClockThrottle': False, 'Unthrottled': True, 'CoreSettings': {}}), encoding='utf8')
            configure(config, fast=False, watched=True, fullscreen=True)
            data = json.loads(config.read_text(encoding='utf8'))
            self.assertTrue(data['ClockThrottle'])
            self.assertFalse(data['Unthrottled'])
            self.assertTrue(data['StartFullscreen'])
            self.assertEqual(data['CoreSettings'][N64_SETTINGS]['VideoSizeY'], 1080)
            configure(config, fast=True, watched=False, fullscreen=True)
            data = json.loads(config.read_text(encoding='utf8'))
            self.assertFalse(data['ClockThrottle'])
            self.assertFalse(data['StartFullscreen'])
            self.assertEqual(data['CoreSettings'][N64_SETTINGS]['VideoSizeX'], 320)


class RemixSongTests(unittest.TestCase):
    def test_a_voted_song_fills_every_slot_of_its_stage_only(self):
        with tempfile.TemporaryDirectory() as folder:
            image = Path(folder) / 'remix.z64'
            with image.open('wb') as rom:  # stage 0x2A shares its word with 0x2B, whose main song is 47
                rom.seek(REMIX_MAIN_SONGS - 0x7D800000 + 0x2A * 2)
                rom.write((55).to_bytes(2, 'big') + (48).to_bytes(2, 'big'))
            adapter = RemixAdapter(image)
            pokes = adapter.song_pokes({'stage': 0x2A, 'song': '310'})
            self.assertEqual(pokes, ((REMIX_MAIN_SONGS + 0x54, 311 << 16 | 48), (REMIX_OTHER_SONGS + 0x150, 310 << 16 | 310),
                                     (REMIX_OTHER_SONGS + 0x154, 310 << 16 | 0xFFFF)))
            self.assertEqual(adapter.song_pokes({'stage': 0x2A}), ())
            with self.assertRaises(ValueError):
                adapter.song_pokes({'stage': 0x2A, 'song': '47'})  # Ganon's Tower's song

    def test_only_the_song_the_game_reported_counts_as_played(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'Game.trace.jsonl'
            path.write_text('{"kind":"end","song":310}\n')
            self.assertEqual(RemixAdapter('unused').played_song(path, {'song': '310'}), '310')
            self.assertIsNone(RemixAdapter('unused').played_song(path, {}))
            path.write_text('{"kind":"end"}\n')
            self.assertIsNone(RemixAdapter('unused').played_song(path, {'song': '310'}))


if __name__ == '__main__':
    unittest.main()


class FreshBizHawk(unittest.TestCase):
    def test_a_fresh_bizhawk_gets_a_settings_file(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder:
            config = Path(folder) / 'config.ini'
            ssb64_adapter.configure(config, fast=False, watched=True, fullscreen=False)
            data = json.loads(config.read_text(encoding='utf8'))
            self.assertTrue(data['ClockThrottle'])
            self.assertEqual(data['CoreSettings'][ssb64_adapter.N64_SETTINGS]['VideoSizeX'], ssb64_adapter.WATCHED_SIZE[0])
            # no version: BizHawk waits on a "Mismatched version in config file" dialog instead of booting
            self.assertEqual(data['LastWrittenFrom'], ssb64_adapter.BIZHAWK_VERSION)

    def test_a_game_in_the_scoreboard_has_no_menus_or_borders(self):
        import tempfile
        from pathlib import Path
        with tempfile.TemporaryDirectory() as folder:
            config = Path(folder) / 'config.ini'
            ssb64_adapter.configure(config, fast=False, watched=True, fullscreen=False, bare=True)
            data = json.loads(config.read_text(encoding='utf8'))
            self.assertEqual((data['DispChromeMenuWindowed'], data['DispChromeStatusBarWindowed'], data['DispChromeCaptionWindowed'], data['DispChromeFrameWindowed']), (False, False, False, 0))
            ssb64_adapter.configure(config, fast=False, watched=True, fullscreen=False)
            self.assertTrue(json.loads(config.read_text(encoding='utf8'))['DispChromeMenuWindowed'])  # a Quick match window keeps its menus


class RemixFaces(unittest.TestCase):
    def test_odd_rows_are_unswapped_and_the_icon_is_cropped(self):
        import struct
        import remix_faces
        sprite = bytearray(0x44); sprite[0x30], sprite[0x31] = 2, 0  # CI4
        bitmap = struct.pack('>hhhhIhh', 8, 16, 0, 0, 0, 2, 0)
        even = bytes([0x12, 0x34, 0x56, 0x78, 0xFF, 0xFF, 0xFF, 0xFF])
        odd_as_stored = bytes([0xFF, 0xFF, 0xFF, 0xFF, 0x12, 0x34, 0x56, 0x78])
        lut = b''.join(struct.pack('>H', (i << 11) | 1) for i in range(16))
        rows = remix_faces.decode({'sprite': sprite.hex(), 'bitmaps': bitmap.hex(), 'bufs': [(even + odd_as_stored).hex()], 'lut': lut.hex()})
        self.assertEqual(rows[0], rows[1])
        self.assertEqual(len(rows[0]), 8)
        self.assertEqual([p[0] for p in rows[0]], [round(i * 255 // 31) for i in range(1, 9)])
        self.assertEqual(len(remix_faces.square(rows)), 72)
