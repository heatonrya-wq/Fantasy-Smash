"""Measures the bonus of a trait's type in the trait tests' recorded matches, which it only reads.

    python tools/runner/type_check.py "D:/Fantasy Smash Games/Trait tests"

One attack that hits two fighters on the same frame is the same move at the same strength. What is left once their defense is
taken out is their type, so an opponent of an even type is the measure for the other one. Real Smash: attack beats grab, grab
beats shield, shield beats attack, x1.3 for the better type and x0.85 for the other.
"""
import collections
import gzip
import json
import statistics
import sys
from pathlib import Path

import ultimate_spirits as spirits

NAMES = ('neutral', 'attack', 'shield', 'grab')
BEATS = {(1, 3), (3, 2), (2, 1)}


def both_hit(lines):
    """(attacker, (victim, damage), (victim, damage)) for every attack that hit two others on one frame."""
    before = None
    for line in lines:
        if line.get('kind') != 'sample':
            continue
        hits = collections.defaultdict(list)
        for i, (old, now) in enumerate(zip(before or [], line['fighters'])):
            damage = now['percent'] - old['percent']
            if now.get('hitBy') not in (None, i) and not now.get('item') and now['stocks'] == old['stocks'] and damage >= 1:
                hits[now['hitBy']].append((i, damage))
        for attacker, victims in hits.items():
            for n, one in enumerate(victims):
                for other in victims[:n]:
                    yield attacker, one, other
                    yield attacker, other, one
        before = line['fighters']


def measure(root):
    """{(played the wrong way round, attacker's type, victim's type): ([each ratio], {matches})}"""
    found = collections.defaultdict(lambda: ([], set()))
    for path in sorted(Path(root).glob('round-*/raw/*.trace.gz')):
        with gzip.open(path, 'rt', encoding='utf8') as file:
            lines = [json.loads(line) for line in file]
        fighters, read = lines[0]['settings']['fighters'], lines[0]['read']
        turned = spirits.types_turned(lines[0]['settings'], read)
        kinds = [spirits.SPIRITS[f['spirit']['id']]['type'] if f.get('spirit') else 0 for f in fighters]
        weak = [1 + 0.0006 * (f.get('spirits') or [0, 0, 0])[2] for f in read['fighters']]  # damage is divided by this
        for attacker, (one, damage), (even, measure_by) in both_hit(lines):
            a, b, c = kinds[attacker], kinds[one], kinds[even]
            if a and b and a != b and c in (0, a):
                ratios, matches = found[turned, a, b]
                ratios.append(damage * weak[one] / (measure_by * weak[even]))
                matches.add(path)
    return found


if __name__ == '__main__':
    for (turned, a, b), (ratios, matches) in sorted(measure(sys.argv[1]).items()):
        print(f"{'before the fix' if turned else 'now':14} {NAMES[a]:6} hits {NAMES[b]:6} x{statistics.median(ratios):.2f}, "
              f"should be {1.3 if (a, b) in BEATS else 0.85} ({len(ratios)} double hits, {len(matches)} matches)")
