"""Runner tests that need no emulator: python tools/runner/test_runner.py"""

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import run_set
from match import MatchFailed
from match_codes import Match, gecko_codes, setup_words

HERE = Path(__file__).parent
DESCRIPTION = json.loads((HERE / 'matches' / 'short-set.json').read_text())


class MatchTests(unittest.TestCase):
    def match(self, **changes):
        return {**DESCRIPTION['match'], 'stage': 31, **changes}

    def test_setup_block(self):
        words = dict(setup_words(Match.from_dict(self.match(items=['bob-omb', 'poke-ball'], item_frequency='high', minutes=5))))
        self.assertEqual(words[0x08], 0x01000003)
        self.assertEqual(words[0x0C], 0xFF6E001F)
        self.assertEqual(words[0x10], 300)
        self.assertEqual((words[0x20], words[0x24]), (0x4, 0x40))
        self.assertEqual(words[0x60 + 0x24], 0x13010100)  # CPU Sheik with one stock

    def test_codes_are_complete_lines(self):
        for seed in (None, 7):
            for _, lines in gecko_codes(Match.from_dict(self.match(seed=seed))):
                index = 0
                while index < len(lines):
                    kind, size = lines[index].split()[:2]
                    if kind.startswith('C2'):
                        self.assertTrue(lines[index + int(size, 16)].endswith('00000000'))
                        index += int(size, 16)
                    index += 1
                self.assertEqual(index, len(lines))

    def test_rejects_bad_descriptions(self):
        fighters = DESCRIPTION['match']['fighters']
        for changes in ({'stage': 21}, {'items': ['banana']}, {'fighters': fighters[:3]}, {'stocks': 0},
                        {'fighters': [{**fighters[0], 'team': 1}, *fighters[1:]]}, {'fighters': [{**fighters[0], 'level': 10}, *fighters[1:]]}):
            with self.assertRaises(ValueError):
                Match.from_dict(self.match(**changes))


class SetTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name) / 'set'
        self.played = []

    def play(self, outcomes):
        """Run the set with scripted outcomes: a winning team, or an exception."""
        outcomes = iter(outcomes)

        def player(match, dolphin, disc, replay_dir, port, log):
            outcome = next(outcomes)
            self.played.append((match.stage, match.seed))
            if isinstance(outcome, BaseException):
                raise outcome
            (replay_dir / 'game.slp').write_text(str(outcome))
            return replay_dir / 'game.slp'

        def winner(replay):
            return {'None': None}.get(replay.read_text(), replay.read_text())
        with mock.patch.object(run_set, 'winner', winner), contextlib.redirect_stdout(io.StringIO()):
            return run_set.run_set(DESCRIPTION, self.folder, None, None, player=player)

    def test_stops_when_decided(self):
        self.assertEqual(self.play([1, 1]), '1')
        self.assertEqual([stage for stage, _ in self.played], [31, 8])

    def test_crash_replays_only_that_game_with_a_new_seed(self):
        self.assertEqual(self.play([0, MatchFailed('Dolphin exited'), 1, 0]), '0')
        self.assertEqual([stage for stage, _ in self.played], [31, 8, 8, 2])
        self.assertEqual(len({seed for _, seed in self.played}), 4)

    def test_runner_stop_keeps_finished_games(self):
        with self.assertRaises(KeyboardInterrupt):
            self.play([0, KeyboardInterrupt()])
        with (self.folder / 'set.jsonl').open('a') as log:
            log.write('{"type": "game_comp')  # power lost while writing
        self.played.clear()
        self.assertEqual(self.play([1, 1]), '1')
        self.assertEqual([stage for stage, _ in self.played], [8, 2])

    def test_gives_up_after_repeated_failures(self):
        with self.assertRaises(MatchFailed):
            self.play([MatchFailed('x')] * 3)

    def test_no_winner_is_replayed(self):
        self.assertEqual(self.play([None, 1, 1]), '1')
        self.assertEqual([stage for stage, _ in self.played], [31, 31, 8])


if __name__ == '__main__':
    unittest.main()
