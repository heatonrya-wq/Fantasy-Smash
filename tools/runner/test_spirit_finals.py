import gzip
import json
import tempfile
import unittest
from pathlib import Path

import spirit_finals

MATCH = {'fighters': [{'team': t} for t in (0, 0, 0, 1, 1, 1)]}
START = 1000


def recording(hits, falls=(), length=2000):
    """A trace with a sample every 10 frames. hits: {frame: (by, to, damage)}."""
    percent, stocks, out = [0.0] * 6, [4] * 6, []
    for frame in range(0, length, 10):
        by, to, damage = hits.get(frame, (None, 0, 0))
        percent[to] += damage
        for f, victim in falls:
            if f == frame:
                percent[victim], stocks[victim] = 0.0, stocks[victim] - 1
        out.append({'kind': 'sample', 'frame': frame, 'fighters': [{'stocks': stocks[i], 'percent': percent[i], 'hitBy': by if i == to else None} for i in range(6)]})
    return out


def log(*lines):
    return [{'t': 'f', 'n': START, 'go': True}, *({'n': START + frame, 'e': who, 't': kind, **more} for frame, who, kind, more in lines)]


class FinalsTest(unittest.TestCase):
    def result(self, finals, events=()):
        return {'lines': [{}] * 6, 'finals': finals, 'meters': {}, 'events': [{'frame': f, 'victim': v, 'killer': k} for f, v, k in events]}

    def test_what_one_did(self):
        hits = {90: (0, 3, 8), 150: (0, 3, 20), 160: (0, 1, 12), 170: (4, 3, 9), 600: (0, 3, 30)}
        result = self.result([[100, 0]], [(240, 3, 0), (700, 5, 0)])
        found = spirit_finals.work_out(recording(hits, [(240, 3)]), log(), result)
        self.assertEqual(found['uses'], [{'by': 0, 'frame': 100, 'end': 490, 'dealt': [0, 12, 0, 20, 0, 0], 'out': [3]}])  # not before, nor long after, nor another's
        rows = spirit_finals.each(MATCH, result, found)
        self.assertEqual([rows[0][k] for k in ('finals', 'final_dealt', 'final_partners', 'final_kos', 'final_partner_kos', 'final_hit')], [1, 20, 12, 1, 0, [1, 3]])
        self.assertEqual(sum(r['finals'] for r in rows[1:]), 0)
        self.assertEqual([spirit_finals.caused(found, e) for e in result['events']], [True, False])

    def test_the_end_from_a_newer_mod_and_its_own_fall_end_it(self):
        hits = {150: (0, 3, 20), 300: (0, 4, 10)}
        self.assertEqual(spirit_finals.work_out(recording(hits), log((200, 0, 'final', {'on': 0})), self.result([[100, 0]]))['uses'][0]['dealt'], [0, 0, 0, 20, 0, 0])
        self.assertEqual(spirit_finals.work_out(recording(hits), log(), self.result([[100, 0]], [(250, 0, 4)]))['uses'][0]['end'], 250)

    def test_the_meter(self):
        habit = lambda frame, value: (frame, 0, 'habit', {'meter': value})
        lines = log(habit(500, 60), (900, 0, 'meter', {'most': 100.0}), habit(1000, 100.0), habit(1200, 100.0), habit(1600, 5), habit(2200, 100.0), habit(2800, 3))
        found = spirit_finals.work_out(recording({}), lines, self.result([[1100, 0]], [(2500, 0, 3)]))['meters'][0]
        self.assertEqual(found, {'full': 900, 'waited': [200], 'lost': 1})
        kept = spirit_finals.work_out(recording({}), log(habit(500, 100.0), habit(1100, 100.0)), self.result([[1300, 0]], [(800, 0, 3)]))['meters'][0]
        self.assertEqual(kept, {'full': 500, 'waited': [800], 'lost': 0})  # it was still full after the fall

    def test_it_is_kept_and_asks_for_no_recording_without_a_meter(self):
        with tempfile.TemporaryDirectory() as folder:
            result = self.result([[100, 0]])
            self.assertIsNone(spirit_finals.of(folder, 1, {'lines': []}))
            self.assertIsNone(spirit_finals.of(folder, 1, result))
            raw = Path(folder) / 'raw'
            raw.mkdir()
            for ending, lines in (('trace', recording({150: (0, 3, 20)})), ('jsonl', log())):
                with gzip.open(raw / f'0001.{ending}.gz', 'wt', encoding='utf8') as file:
                    file.writelines(json.dumps(line, separators=(',', ':')) + '\n' for line in lines)
            found = spirit_finals.of(folder, 1, result)
            self.assertEqual(found['uses'][0]['dealt'][3], 20)
            (raw / '0001.trace.gz').unlink()
            self.assertEqual(spirit_finals.of(folder, 1, result), found)
            self.assertEqual([p.name for p in raw.glob('*finals*')], ['0001.finals.json'])


if __name__ == '__main__':
    unittest.main()
