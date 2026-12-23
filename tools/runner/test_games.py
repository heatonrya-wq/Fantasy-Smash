"""The shared parts every game uses: traces, stats from them, setting checks and the game list. No emulator."""
import tempfile
import unittest
from pathlib import Path

import games
import remix_catalog
import match_trace as trace
from adapter import GameFailed


def settings(stocks=3):
    return {'fighters': [{'character': c, 'level': 9, 'team': c // 2, 'handicap': 5} for c in range(4)],
            'stage': 1, 'stocks': stocks, 'items': [], 'item_frequency': 'off', 'seed': 7}


class Traces(unittest.TestCase):
    def play(self, **options):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        folder = Path(temp.name)
        image = folder / 'test.fake'
        image.write_bytes(b'test')
        adapter = games.get('fake').adapter(image, **options)
        adapter.launch()
        adapter.setup_match(settings(), folder)
        return adapter, folder, list(adapter.follow(folder))

    def test_a_match_becomes_stat_lines(self):
        adapter, folder, states = self.play()
        recording = adapter.wait_for_end()
        stats = adapter.extract_stats(recording)
        self.assertEqual(stats['winnerTeam'], 1)
        red, blue = stats['lines'][:2], stats['lines'][2:]
        self.assertEqual([l['stocks_lost'] for l in red], [3, 3])
        self.assertEqual(sum(l['sds'] for l in red), 1)  # the fourth knockout came too long after the last hit
        self.assertEqual(sum(l['kos'] for l in blue), 5)
        self.assertEqual(sum(l['damage_dealt'] for l in blue), sum(l['damage_taken'] for l in red))
        self.assertTrue(all(l['shutout'] and l['game_win'] for l in blue))
        self.assertEqual(len(stats['events']), 6)
        self.assertEqual(stats['unmeasured'], ['spike_kos', 'blast_zone'])
        self.assertEqual(adapter.verify(recording, settings()), [])
        self.assertEqual(trace.finished(folder), recording)

    def test_live_states_match_the_recording(self):
        adapter, _, states = self.play()
        self.assertFalse(states[0]['done'])
        self.assertTrue(states[-1]['done'])
        self.assertEqual(states[-1]['lines'], adapter.extract_stats(adapter.wait_for_end())['lines'])
        self.assertTrue(all({'stocks', 'percent'} <= set(line) for line in states[0]['lines']))

    def test_an_unfinished_trace_is_not_a_result(self):
        adapter, folder, _ = self.play(fail=True)
        with self.assertRaises(GameFailed):
            adapter.wait_for_end()
        self.assertIsNone(trace.finished(folder))

    def test_spikes_items_and_how_a_fighter_went(self):
        def play(hit, lost, measures=('item', 'zone', 'spike'), wait=30):
            tracker = trace.Tracker(settings(2), 60, measures)
            still = {'stocks': 2, 'percent': 0}
            tracker.add(0, [still] * 4)
            tracker.add(60, [{'stocks': 2, 'percent': 20, **hit}, still, still, still])
            tracker.add(60 + wait, [{'stocks': 1, 'percent': 0, **lost}, still, still, still])
            event = tracker.events[0]
            by = tracker.lines[event['killer']] if event['killer'] is not None else {'spike_kos': 0, 'item_kos': 0}
            return event['spike'], event['itemKo'], event['blastZone'], event['screenKo'], by['spike_kos'], by['item_kos']
        down = {'hitBy': 2, 'down': True}
        self.assertEqual(play(down, {'zone': 'bottom', 'koBy': 2}), (True, False, 'bottom', False, 1, 0))
        self.assertEqual(play(down, {'zone': 'bottom'}, wait=61)[0], False)  # too long after the hit
        self.assertEqual(play(down, {'zone': 'side'})[0], False)
        self.assertEqual(play(down, {'zone': 'bottom', 'koBy': 3})[0], False)  # another fighter's hit
        self.assertEqual(play({'hitBy': 1, 'down': True}, {'zone': 'bottom'})[0], False)  # a partner's
        self.assertEqual(play({'hitBy': 2, 'item': True}, {'zone': 'screen', 'koBy': 2}), (False, True, 'star', True, 0, 1))
        self.assertEqual(play({**down, 'item': True}, {'zone': 'bottom'}, measures=()), (False, False, None, False, 0, 0))  # never guessed

    def test_items_belong_to_their_team(self):
        match = {**settings(), 'item_owners': {'7': 0, '9': 1}}
        end = {'pickups': [[10, 0, 7], [20, 2, 9], [30, 3, 7], [40, 1, 50]]}
        self.assertEqual(trace.wrong_pickups(end, match), ["fighter 4 picked up the other team's item 7 at frame 30"])
        self.assertEqual(trace.wrong_pickups(None, match), [])
        self.assertEqual(trace.wrong_pickups(end, match, {(1, 7)}), [])  # one of its own fighters brought it

    def test_summons_belong_to_the_team_that_opened_them(self):
        import service
        job = {'summons': [{'kind': 'pokemon', 'internal_id': 5, 'owner': 'home'}, {'kind': 'pokemon', 'internal_id': 6, 'owner': 'away'},
                           {'kind': 'pokemon', 'internal_id': 7, 'owner': None}]}
        settings = {'fighters': [{'team': team} for team in (0, 0, 1, 1)], **service.summons(job)}
        self.assertEqual(settings['summons'], {'pokemon': {'0': [5], '1': [6]}})
        came = lambda *summons: trace.wrong_summons({'summons': [list(one) for one in summons]}, settings)
        self.assertEqual(came((1, 0, 'pokemon', 5), (2, 3, 'pokemon', 6), (3, 0, 'pokemon', 7), (4, None, 'pokemon', 6), (5, 0, 'assist', 9)), [])
        self.assertEqual(came((8, 1, 'pokemon', 6)), ['pokemon 6 came out for fighter 2 at frame 8, but is not one of theirs'])
        self.assertEqual(service.summons({}), {})

    def test_settings_the_game_did_not_use(self):
        start = {'read': {'stage': 2, 'fighters': [{'character': 0, 'level': 3}]}}
        self.assertEqual(trace.mismatches(start, settings()), ['stage: asked 1, got 2', 'fighter 1 level: asked 9, got 3'])

    def test_comeback_and_time_out(self):
        tracker = trace.Tracker(settings(2))
        tracker.add(0, [{'stocks': 2, 'percent': 0}] * 4)
        tracker.add(60, [{'stocks': 1, 'percent': 0}, {'stocks': 0, 'percent': 0}, {'stocks': 2, 'percent': 0}, {'stocks': 2, 'percent': 10}])
        tracker.add(120, [{'stocks': 1, 'percent': 0}, {'stocks': 0, 'percent': 0}, {'stocks': 0, 'percent': 0}, {'stocks': 0, 'percent': 0}])
        done = tracker.finish('stocks')
        self.assertEqual(done['winnerTeam'], 0)
        self.assertTrue(done['lines'][0]['comeback'] and done['lines'][0]['last_standing'])
        self.assertIsNone(trace.Tracker(settings()).finish('no_contest')['winnerTeam'])


class GameList(unittest.TestCase):
    def test_images_are_checked(self):
        with tempfile.TemporaryDirectory() as folder:
            wrong = Path(folder) / 'disc.iso'
            wrong.write_bytes(b'not melee')
            with self.assertRaises(ValueError):
                games.get('melee').check_image(wrong)
            with self.assertRaises(ValueError):
                games.get('fake').check_image(wrong)  # wrong kind of file
            right = Path(folder) / 'x.fake'
            right.write_bytes(b'x')
            self.assertEqual(games.get('fake').check_image(right), games.sha256(right))

    def test_melee_is_listed_and_unknown_games_are_not(self):
        melee = games.get('melee')
        self.assertEqual(len(melee.characters), 26)
        self.assertIn(32, melee.stages)
        self.assertEqual([g.id for g in games.playable()][0], 'melee')
        with self.assertRaises(ValueError):
            games.get('nope')

    def test_remix_is_its_own_game(self):
        remix = games.get('smash-remix')
        self.assertNotEqual(remix.pinned, games.SSB64.pinned)
        self.assertEqual(remix.characters[:12], games.SSB64.characters)
        # Spot checks against Remix 2.0.1's source comments
        for name, internal_id in {'Giant Donkey Kong': 0x1A, 'Random': 0x1B, 'Falco': 0x1D, 'Lucas': 0x26, 'Bowser': 0x34,
                                  'Marth': 0x3A, 'Banjo & Kazooie': 0x44, 'Peach': 0x49, 'Lanky Kong': 0x4C}.items():
            self.assertEqual(remix.characters.index(name), internal_id, name)
        self.assertEqual({remix.characters[i] for i in remix_catalog.MAIN_ROSTER} & {'Lucas', 'Dark Samus', 'Roy'}, set())
        self.assertEqual(len(set(remix_catalog.MAIN_ROSTER)), 30)
        self.assertEqual(len(set(remix_catalog.LEAGUE_POOL)), 39)
        self.assertEqual([remix.characters[i] for i in remix_catalog.LEAGUE_POOL[30:]],
                         ['Lucas', 'Dark Samus', 'Roy', 'Lanky Kong', 'Peppy', 'Slippy', 'Dr. Luigi', 'Dragon King', 'Ebisumaru'])
        self.assertEqual(remix.stages[6], 'Dream Land')
        self.assertEqual(remix.stages[0x31], 'Battlefield')
        self.assertLessEqual(remix_catalog.TOURNAMENT_LEGAL, set(remix.stages))
        self.assertTrue(remix.ready)


if __name__ == '__main__':
    unittest.main()
