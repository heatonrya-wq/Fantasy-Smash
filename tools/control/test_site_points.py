import json
import tempfile
import unittest
from pathlib import Path

import site_points


class SitePoints(unittest.TestCase):
    KEPT = {'negative': [{'id': 10001, 'trait': 'Lead Shoes'}, {'id': 10101, 'trait': 'Glass Jaw'}], 'bundles': []}

    def data(self, negative=('Lead Shoes (204)', 'Glass Jaw (10101)')):
        rows = [['Lead Shoes (204)', 0.4], ['Glass Jaw (10101)', -7.3], ['Lightweight Main (204)', 0.0], ['A CPU level, 9 to 5', -1.6], ['CPU level 9 to 8', -1.6],
                ['A CPU level below 5', -2.1], ['Starting at 10%', -2.8], ['Launched 20% further', -5.5], ['A stock fewer', -9.3]]
        return {'count': 231, 'tables': {'Values': {'columns': ['Trait', 'Points now'], 'negative': list(negative), 'rows': rows}}}

    def test_the_sign_stays_and_what_is_given_up_gives(self):
        now = site_points.points(self.data(), self.KEPT)
        self.assertEqual(now['prices'], {204: 0.0, 10001: 0.4, 10101: -7.3})
        self.assertEqual(now['pay'], {'levels': 1.6, 'levelsBelow5': 2.1, 'percent': 2.8, 'launched': 5.5, 'stocks': 9.3})
        self.assertEqual((now['turned'], now['matches']), ([], 231))
        self.assertEqual(site_points.points(self.data(['Glass Jaw (10101)']), self.KEPT)['turned'], [10001])

    def test_writing_twice_changes_only_the_block(self):
        text = site_points.POINTS.read_text(encoding='utf8')
        now = site_points.points(self.data(), self.KEPT)
        once = site_points.written(text, now)
        self.assertEqual(site_points.written(once, now), once)
        old, new = json.loads(text), json.loads(once)
        self.assertEqual({k: v for k, v in old.items() if k != 'now'}, {k: v for k, v in new.items() if k != 'now'})
        self.assertEqual(new['now']['prices']['10101'], -7.3)

    def test_what_was_switched_last_is_copied(self):
        with tempfile.TemporaryDirectory() as root:
            self.assertIsNone(site_points.chosen(root), 'nobody has switched anything')
            kept = json.loads(site_points.ON.read_text(encoding='utf8'))
            (Path(root) / 'traits-on.json').write_text(json.dumps(kept))
            self.assertEqual(site_points.chosen(root), site_points.ON.read_text(encoding='utf8'), 'the same list, written the same way')
            kept['main'].remove(1460)
            kept['negative'].append(204)
            (Path(root) / 'traits-on.json').write_text(json.dumps(kept))
            new = json.loads(site_points.chosen(root))
            self.assertEqual((1460 in new['main'], 204 in new['negative']), (False, True))

    def test_the_site_has_the_newest_facts(self):
        self.assertEqual(site_points.FACTS.read_text(encoding='utf8'), site_points.facts_text(), 'run tools/control/site_points.py --facts')


if __name__ == '__main__':
    unittest.main()
