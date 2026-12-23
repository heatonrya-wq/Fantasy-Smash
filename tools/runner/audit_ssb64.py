"""Independently audit a Smash 64 or Smash Remix match folder against the BizHawk log."""

import argparse
from collections import Counter
import json
from pathlib import Path


def require(ok, detail):
    if not ok:
        raise ValueError(detail)


def load(path, first):
    rows = [json.loads(line) for line in path.read_text(encoding='utf8').splitlines() if line.strip()]
    rows = rows[1:] if rows and rows[0]['kind'] == 'loading' else rows
    require(len(rows) >= 3 and rows[0]['kind'] == first and rows[-1]['kind'] == 'end'
            and all(row['kind'] == 'sample' for row in rows[1:-1]), f'{path.name}: incomplete or invalid records')
    return rows[0], rows[1:-1], rows[-1]


def audit(folder):
    raw, samples, end = load(folder / 'ssb64.raw.jsonl', 'read')
    start, live, finish = load(folder / 'Game.trace.jsonl', 'start')
    require(start['game'] in ('ssb64', 'smash-remix') and start['version'] == 1, 'wrong game or trace version')
    from ssb64_adapter import NO_CLOCK, RULE_STOCK, RULE_TIME, RemixAdapter, Ssb64Adapter
    adapter = (RemixAdapter if start['game'] == 'smash-remix' else Ssb64Adapter)('unused')
    settings = start['settings']
    players = settings['fighters']
    teams = [f['team'] for f in players]
    playing = len(players)
    require(sorted(Counter(teams).values()) in ([1, 1], [2, 2]) and len(raw['fighters']) == playing, 'expected two or four fighters')
    for port, (asked, seen) in enumerate(zip(players, raw['fighters']), 1):
        require(seen['cpu'] and (seen['kind'], seen['level'], seen['team']) ==
                (asked['character'], asked['level'], asked['team']), f'P{port}: CPU, fighter, level or team mismatch')
    listed = sorted(set(settings.get('items') or []))
    kinds = adapter.expected_mask_items({'items': listed, 'stage': settings['stage']})
    mask = sum(1 << bit for bit in {adapter.item_bit(kind) for kind in kinds} if bit is not None)
    rates = ('off', 'very_low', 'low', 'medium', 'high', 'very_high')
    expected = dict(stage=settings['stage'], stocks=settings['stocks'], teams=1,
                    rules=RULE_STOCK + (RULE_TIME if (settings.get('minutes') or NO_CLOCK) < NO_CLOCK else 0),
                    team_attack=int(settings.get('team_attack', True)), items=mask,
                    rate=rates.index(settings.get('item_frequency', 'off')) if listed else 0)
    for key, value in expected.items():
        require(raw[key] == value, f'{key}: requested {value}, read {raw[key]}')
    require(len(samples) == len(live), 'sample count mismatch')
    require(end['scene'] == 24 and end['status'] == 7, 'game did not reach results')
    require(finish['reason'] == 'stocks' and finish['frame'] == end['frame'], 'end mismatch')

    previous = [settings['stocks']] * playing
    last = -1
    credits = Counter()
    timeline = []
    for source, emitted in zip(samples, live):
        frame = source['frame']
        require(last < frame == emitted['frame'] <= end['frame'], f'bad frame {frame}')
        ports = source['p']
        require(len(ports) == len(emitted['fighters']) == playing and all(len(p) >= 11 for p in ports),
                f'frame {frame}: invalid port data')
        stocks = [max(p[0], -1) + 1 for p in ports]  # Raw lives exclude the current stock; -2 marks taking a teammate's life.
        for victim, line in enumerate(emitted['fighters']):
            where = f'frame {frame} P{victim + 1}'
            require(line['stocks'] == stocks[victim] >= 0 and line['percent'] == max(0, ports[victim][1]),
                    f'{where}: stocks or damage mismatch')
            loss = previous[victim] - stocks[victim]
            require(last != -1 or not loss, f'{where}: missing starting stock')
            gave = line.get('gaveStock', False)
            require(loss in (0, 1) or (loss < 0 and previous[victim] == 0), f'{where}: unexplained stock change')
            require((loss == 1 and not gave) == ('koBy' in line) and (not gave or loss == 1), f'{where}: unexplained KO')
            if loss == 1 and not gave:
                killer = line['koBy']
                require(killer in range(-1, playing) and killer != victim, f'{where}: invalid KO credit')
                credits[killer, victim] += 1
                timeline.append((frame, victim + 1, 'SD' if killer == -1 else killer + 1, *stocks))
            # The raw rows contain cumulative KOs per victim, followed by damage and SDs.
            for attacker in range(-1, playing):
                count = ports[victim][10] if attacker == -1 else ports[attacker][2 + victim]
                require(credits[attacker, victim] == count, f'{where}: credit differs from game counters')
        previous, last = stocks, frame
    winners = {team for team, stocks in zip(teams, previous) if stocks}
    require(len(winners) == 1 and timeline, 'no decisive stock result')
    return timeline


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('folders', nargs='+', type=Path)
    parser.add_argument('--timeline', action='store_true', help='show KO frames and stocks for video review')
    args = parser.parse_args()
    failed = 0
    for folder in args.folders:
        try:
            timeline = audit(folder)
        except (OSError, ValueError, TypeError, KeyError, IndexError) as error:
            print(f'FAIL {folder}: {error}')
            failed += 1
            continue
        print(f'PASS {folder}: {len(timeline)} stock losses')
        if args.timeline:
            print('frame victim credited P1 P2 P3 P4')
            for event in timeline:
                print(*event)
    return int(bool(failed))


if __name__ == '__main__':
    raise SystemExit(main())
