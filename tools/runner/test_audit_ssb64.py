import json
from pathlib import Path
import tempfile
import unittest

from audit_ssb64 import audit


class AuditTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.folder = Path(temp.name)
        players = [dict(character=i, level=5, team=i // 2) for i in range(4)]
        settings = dict(fighters=players, stocks=1, stage=3, items=[4, 6], item_frequency='low')
        fighters = [dict(kind=i, cpu=True, level=5, team=i // 2) for i in range(4)]
        self.raw = [dict(kind='read', fighters=fighters, stocks=1, stage=3, items=80, rate=2,
                         team_attack=1, teams=1, rules=2)]
        self.trace = [dict(kind='start', version=1, game='ssb64', settings=settings)]
        for frame in (1, 90):
            ports = [[0] * 11 for _ in range(4)]
            lines = [dict(stocks=1, percent=0) for _ in range(4)]
            if frame == 90:
                ports[2][0] = ports[3][0] = -1
                ports[0][4] = ports[3][10] = 1
                lines[2].update(stocks=0, koBy=0)
                lines[3].update(stocks=0, koBy=-1)
            self.raw.append(dict(kind='sample', frame=frame, p=ports))
            self.trace.append(dict(kind='sample', frame=frame, fighters=lines))
        self.raw.append(dict(kind='end', frame=95, scene=24, status=7))
        self.trace.append(dict(kind='end', frame=95, reason='stocks'))

    def check(self):
        for name, rows in [('ssb64.raw.jsonl', self.raw), ('Game.trace.jsonl', self.trace)]:
            (self.folder / name).write_text('\n'.join(map(json.dumps, rows)), encoding='utf8')
        return audit(self.folder)

    def test_same_frame_ko_and_sd(self):
        self.assertEqual(self.check(), [(90, 3, 1, 1, 1, 0, 0), (90, 4, 'SD', 1, 1, 0, 0)])

    def test_one_against_one(self):
        for rows, key in ((self.raw, 'p'), (self.trace, 'fighters')):
            for row in rows:
                if key in row:
                    row[key] = [row[key][i] for i in (0, 2)]
        players = self.trace[0]['settings']['fighters']
        self.trace[0]['settings']['fighters'], self.raw[0]['fighters'] = [players[0], players[2]], [self.raw[0]['fighters'][i] for i in (0, 2)]
        self.raw[2]['p'][0][4], self.raw[2]['p'][0][3] = 0, 1
        self.assertEqual(self.check(), [(90, 2, 1, 1, 0)])

    def test_a_clock_is_part_of_the_rules(self):
        self.trace[0]['settings']['minutes'] = 8
        with self.assertRaisesRegex(ValueError, 'rules'):
            self.check()
        self.raw[0]['rules'] = 3
        self.assertEqual(len(self.check()), 2)

    def test_wrong_credit(self):
        self.trace[2]['fighters'][2]['koBy'] = 1
        with self.assertRaisesRegex(ValueError, 'credit'):
            self.check()

    def test_bad_item_mask(self):
        self.raw[0]['items'] = 64
        with self.assertRaisesRegex(ValueError, 'items'):
            self.check()

    def test_wrong_percent(self):
        self.trace[1]['fighters'][0]['percent'] = 12
        with self.assertRaisesRegex(ValueError, 'damage'):
            self.check()

    def test_missing_sample(self):
        self.trace.pop(1)
        with self.assertRaisesRegex(ValueError, 'sample count'):
            self.check()

    def test_truncated(self):
        self.raw.pop()
        with self.assertRaisesRegex(ValueError, 'incomplete'):
            self.check()

    def test_timeout(self):
        self.raw[-1]['scene'] = 22
        with self.assertRaisesRegex(ValueError, 'results'):
            self.check()


if __name__ == '__main__':
    unittest.main()
