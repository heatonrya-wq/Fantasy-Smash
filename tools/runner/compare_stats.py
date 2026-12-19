"""Compare the API parser's stat lines with raw_stats.py: compare_stats.py <replay> [<replay> ...]"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor

from melee_adapter import node
from raw_stats import lines


def compare(path):
    result = node('extract-stats.ts', path)
    if result.returncode:
        return path, [result.stderr.strip()[-200:]], None
    if json.loads(result.stdout)['endReason'] not in ('stocks', 'time'):
        return path, None, None
    parsed = {line['playerIndex']: line for line in json.loads(result.stdout)['lines']}
    differences = []
    for port, expected in lines(path).items():
        for stat, value in expected.items():
            tolerance = 0.2 if stat.startswith('damage') else 0
            if abs(parsed[port][stat] - value) > tolerance:
                differences.append(f'P{port + 1} {stat}: parser {parsed[port][stat]}, raw {round(value, 1)}')
    return path, differences, list(parsed.values())


def main():
    total = dict.fromkeys(('stocks_lost', 'kos', 'team_kills', 'sds', 'item_kos', 'ko_assists'), 0)
    failed = skipped = 0
    with ThreadPoolExecutor(2) as pool:
        for path, differences, parsed in pool.map(compare, sys.argv[1:]):
            if differences is None:
                skipped += 1
                continue
            for stat in total:
                total[stat] += sum(line[stat] for line in parsed or [])
            failed += bool(differences)
            print('DIFF' if differences else 'same', path[-60:], *differences, sep='\n  ' if differences else ' ')
    print(f'{len(sys.argv) - 1 - skipped} finished replays ({skipped} unfinished skipped), {failed} with differences; totals {total}')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
