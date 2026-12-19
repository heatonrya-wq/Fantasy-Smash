"""Simulation batches for balance testing (Step 0.7).

  batch.py plan   --experiment levels:9v5 --blocks 200 --out plan.json
  batch.py run    --plan plan.json --folder <folder> --emulator ... --image ... --speed 0 --no-graphics
  batch.py report <folder> [<folder> ...]
  batch.py effects <folder> [<folder> ...]
  batch.py season <games.jsonl>      home side and level effects in games the league runner played

Games come in blocks of two: the same teams, ports, stage and items, with the advantage given to
one team and then to the other. Fighter strength and start positions therefore cancel out.
The experiment "random" draws every setting at random instead, one game at a time. The effects command then
estimates what each setting is worth from those games.
Run the same command again to resume. Finished games are kept.
"""

import argparse
import concurrent.futures
import json
import math
import os
import random
import secrets
from pathlib import Path

from adapter import GameFailed
from service import build_adapter

MAX_ATTEMPTS = 3
BASE_HANDICAP = 5
CHARACTERS = range(26)
STAGES = [stage for stage in range(2, 33) if stage not in (21, 26)]
ITEMS = [4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34]


def sides(experiment):
    """The (level, handicap) of the favored and the other team. Levels are fixed or drawn per block."""
    kind, _, value = experiment.partition(':')
    if kind == 'levels':  # levels:9v5
        high, low = (int(level) for level in value.split('v'))
        return lambda rand: ((high, BASE_HANDICAP), (low, BASE_HANDICAP))
    if kind == 'handicap':  # handicap:0.25 is a quarter step above the base
        return lambda rand: (lambda level: ((level, BASE_HANDICAP + float(value)), (level, BASE_HANDICAP)))(rand.randint(5, 9))
    if kind == 'chemistry' and value == 'full':  # the same rules as apps/api/src/domain/cpuLeague.ts
        def full(rand):
            level = rand.randint(5, 9)
            boosted = (level, BASE_HANDICAP + 2) if level == 9 else (level + 1, BASE_HANDICAP + 1)
            return boosted, (level, BASE_HANDICAP)
        return full
    raise ValueError(f'Unknown experiment {experiment}')


def random_game(rand):
    """Any fighters, levels, handicaps, stage and item frequency, with two items for each team."""
    items = rand.sample(ITEMS, 4)
    handicaps = [BASE_HANDICAP + rand.randint(0, 2) for _ in range(2)]
    return {'fighters': [{'character': character, 'team': index // 2, 'level': rand.randint(5, 9), 'handicap': handicaps[index // 2]}
                         for index, character in enumerate(rand.sample(CHARACTERS, 4))],
            'stage': rand.choice(STAGES), 'items': items, 'item_owners': {str(item): index // 2 for index, item in enumerate(items)},
            'item_frequency': rand.choice(['low', 'medium', 'high']), 'stocks': 4, 'minutes': 8, 'team_attack': True}


def make_plan(experiments, blocks, seed):
    """Interleave the experiments, so a batch stopped early still covers all of them evenly."""
    rand = random.Random(seed)
    draw = {name: sides(name) for name in experiments if name != 'random'}
    games = []
    for block in range(blocks):
        for name in experiments:
            if name == 'random':
                games += [{'id': f'{name}/{block}/{number}', 'experiment': name, 'block': block, 'favored': None, 'match': random_game(rand)}
                          for number in (0, 1)]
                continue
            characters = rand.sample(CHARACTERS, 4)
            stage, items = rand.choice(STAGES), rand.sample(ITEMS, 4)
            owners = {str(item): index // 2 for index, item in enumerate(items)}
            strong, weak = draw[name](rand)
            for favored in (0, 1):
                fighters = [{'character': character, 'team': index // 2, 'level': (strong if index // 2 == favored else weak)[0],
                             'handicap': (strong if index // 2 == favored else weak)[1]} for index, character in enumerate(characters)]
                games.append({'id': f'{name}/{block}/{favored}', 'experiment': name, 'block': block, 'favored': favored,
                              'match': {'fighters': fighters, 'stage': stage, 'items': items, 'item_owners': owners, 'item_frequency': 'medium', 'stocks': 4,
                                        'minutes': 8, 'team_attack': True}})
    return {'seed': seed, 'blocks': blocks, 'games': games}


def read_results(path):
    results = []
    if Path(path).exists():
        for line in Path(path).read_text().splitlines():
            try:
                results.append(json.loads(line))
            except json.JSONDecodeError:
                continue  # the batch stopped while writing this line, so that game is played again
    return results


def folder_results(folder):
    """Results from every worker."""
    return [result for path in sorted(Path(folder).glob('results-*.jsonl')) for result in read_results(path)]


def run_batch(plan, folder, adapter, keep_replays=False, limit=None, worker=0, workers=1):
    folder.mkdir(parents=True, exist_ok=True)
    saved = folder / 'plan.json'
    if saved.exists() and json.loads(saved.read_text()) != plan:
        raise ValueError(f'{folder} already holds a different batch')
    if not saved.exists():
        saved.write_text(json.dumps(plan))
    path = folder / f'results-{worker}.jsonl'
    if path.exists() and not path.read_bytes().endswith(b'\n'):
        with path.open('a') as log:
            log.write('\n')
    done = {result['id'] for result in folder_results(folder)}
    mine = [game for game in plan['games'][worker::workers] if game['id'] not in done]
    for game in mine[:limit]:
        for attempt in range(1, MAX_ATTEMPTS + 1):
            settings = {**game['match'], 'delay_frames': secrets.randbelow(180), 'seed': secrets.randbits(32)}
            replays = folder / 'replays' / secrets.token_hex(6)
            replays.mkdir(parents=True)
            try:
                adapter.setup_match(settings, replays)
                replay = adapter.wait_for_end()
                stats = adapter.extract_stats(replay)
                mismatches = adapter.verify(replay, settings)
                if stats['winnerTeam'] is None:
                    raise GameFailed('The game had no winner')
                if mismatches:
                    raise GameFailed(f'Wrong settings: {mismatches}')
            except (GameFailed, OSError) as error:
                print(f'{game["id"]} attempt {attempt} failed: {error}', flush=True)
                continue
            result = {'id': game['id'], 'winner': stats['winnerTeam'], 'lines': stats['lines'], 'replay': str(replay.relative_to(folder))}
            if not keep_replays:
                for file in replays.iterdir():
                    file.unlink()
                replays.rmdir()
                result['replay'] = None
            with path.open('a') as log:
                log.write(json.dumps(result) + '\n')
                log.flush()
                os.fsync(log.fileno())
            break
        else:
            raise GameFailed(f'Game {game["id"]} failed {MAX_ATTEMPTS} times')


def interval(values):
    """Mean and 95% margin. Treats each value as one independent sample."""
    mean = sum(values) / len(values)
    if len(values) < 2:
        return mean, float('nan')
    variance = sum((value - mean) ** 2 for value in values) / (len(values) - 1)
    return mean, 1.96 * math.sqrt(variance / len(values))


def best_of_three(rate):
    return rate * rate * (3 - 2 * rate)


def summarize(folders):
    """Win rate of the favored team for each experiment, from complete blocks only."""
    blocks, ports = {}, []
    for number, folder in enumerate(folders):
        games = {game['id']: game for game in json.loads((Path(folder) / 'plan.json').read_text())['games']}
        for result in folder_results(folder):
            game = games[result['id']]
            if game['favored'] is None:
                continue
            blocks.setdefault(game['experiment'], {}).setdefault((number, game['block']), []).append(result['winner'] == game['favored'])
            ports.append(result['winner'] == 0)
    rows = []
    for name, found in blocks.items():
        complete = [sum(wins) / 2 for wins in found.values() if len(wins) == 2]
        if complete:
            rate, margin = interval(complete)
            rows.append({'experiment': name, 'blocks': len(complete), 'favored_win_rate': rate, 'margin': margin})
    return rows, interval(ports) if ports else None


def fit(rows, outcomes, ridge=0.01):
    """Logistic regression. Returns coefficients and standard errors."""
    import numpy as np
    x, y = np.array(rows, float), np.array(outcomes, float)
    beta = np.zeros(x.shape[1])
    for _ in range(50):
        p = 1 / (1 + np.exp(-x @ beta))
        information = (x * (p * (1 - p))[:, None]).T @ x + ridge * np.eye(len(beta))
        step = np.linalg.solve(information, x.T @ (y - p) - ridge * beta)
        beta += step
        if abs(step).max() < 1e-9:
            break
    return beta, np.sqrt(np.diag(np.linalg.inv(information)))


def setting_effects(folders):
    """What each setting is worth to the team that has it, in log-odds, from games with random settings."""
    games, winners = [], []
    for folder in folders:
        plan = {game['id']: game for game in json.loads((Path(folder) / 'plan.json').read_text())['games']}
        for result in folder_results(folder):
            game = plan[result['id']]
            if game['experiment'] == 'random':
                games.append(game['match'])
                winners.append(result['winner'] == 0)
    names = ['ports 1-2', 'level (per step, both fighters)', 'handicap (per step)']
    names += [f'fighter {character}' for character in CHARACTERS] + [f'item {item}' for item in ITEMS]
    index = {name: position for position, name in enumerate(names)}
    rows = []
    for match in games:
        row = [0.0] * len(names)
        row[0] = 1
        for fighter in match['fighters']:
            side = 1 if fighter['team'] == 0 else -1
            row[1] += side * fighter['level'] / 2
            row[2] += side * fighter['handicap'] / 2
            row[index[f'fighter {fighter["character"]}']] += side
        for item, team in match['item_owners'].items():
            row[index[f'item {item}']] += 1 if team == 0 else -1
        rows.append(row)
    if not rows:
        return 0, []
    beta, error = fit(rows, winners, ridge=1)
    return len(rows), [(name, float(value), float(spread)) for name, value, spread in zip(names, beta, error)]


def season_effects(entries):
    """Home side and level effects in league games. The home team always has ports 1 and 2."""
    previous, games = {}, []
    for entry in entries:
        if 'score' not in entry:
            continue
        before = previous.get(entry['set'], [0, 0])
        previous[entry['set']] = entry['score']
        levels = [[fighter['level'] for fighter in entry['settings']['fighters'] if fighter['team'] == team] for team in (0, 1)]
        games.append({'set': entry['set'], 'home_win': entry['score'][0] > before[0], 'gap': (sum(levels[0]) - sum(levels[1])) / 2})
    beta, error = fit([[1, game['gap']] for game in games], [game['home_win'] for game in games])
    sets = [score[0] > score[1] for score in previous.values() if max(score) >= 2]
    return {'games': len(games), 'home_game_rate': interval([game['home_win'] for game in games]), 'sets': len(sets),
            'home_set_rate': interval(sets) if sets else None, 'home': (beta[0], error[0]), 'level': (beta[1], error[1])}


def run_worker(args, worker):
    """Play one worker's share of the batch on its own emulator. Returns what stopped it, if anything."""
    adapter = build_adapter(args, worker)
    try:
        adapter.launch()
        run_batch(json.loads(args.plan.read_text()), args.folder.resolve(), adapter, args.keep_replays, args.limit, worker, args.workers)
    except (GameFailed, ValueError) as error:
        return f'worker {worker}: {error}'
    finally:
        adapter.close()


def percent(pair):
    return f'{pair[0]:.1%} +/- {pair[1]:.1%}'


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(dest='command', required=True)
    plan = commands.add_parser('plan')
    plan.add_argument('--experiment', action='append', required=True, help='levels:9v5, handicap:1 or chemistry:full. Can be repeated')
    plan.add_argument('--blocks', type=int, required=True, help='Blocks of two games per experiment')
    plan.add_argument('--seed', type=int, default=1)
    plan.add_argument('--out', type=Path, required=True)
    run = commands.add_parser('run')
    run.add_argument('--game', default='melee')
    run.add_argument('--plan', type=Path, required=True)
    run.add_argument('--folder', type=Path, required=True)
    run.add_argument('--emulator', type=Path, required=True)
    run.add_argument('--image', type=Path, required=True)
    run.add_argument('--speed', type=float, default=1)
    run.add_argument('--no-graphics', action='store_true')
    run.add_argument('--keep-replays', action='store_true')
    run.add_argument('--limit', type=int, help='Stop after this many games for each worker')
    run.add_argument('--workers', type=int, default=1, help='Emulators to run at once. Keep this at 1 on a PC in use')
    commands.add_parser('report').add_argument('folders', nargs='+', type=Path)
    commands.add_parser('effects').add_argument('folders', nargs='+', type=Path)
    commands.add_parser('season').add_argument('games', type=Path)
    args = parser.parse_args()

    if args.command == 'plan':
        args.out.write_text(json.dumps(make_plan(args.experiment, args.blocks, args.seed)))
    elif args.command == 'run':
        if args.workers == 1:
            problems = [run_worker(args, 0)]
        else:
            with concurrent.futures.ProcessPoolExecutor(args.workers) as pool:
                problems = list(pool.map(run_worker, [args] * args.workers, range(args.workers)))
        if any(problems):
            parser.exit(1, f'Batch stopped: {[problem for problem in problems if problem]}\n')
    elif args.command == 'report':
        rows, ports = summarize(args.folders)
        for row in rows:
            rate = row['favored_win_rate']
            print(f'{row["experiment"]}: favored team wins {percent((rate, row["margin"]))} of games ({row["blocks"]} blocks); '
                  f'about {best_of_three(rate):.0%} of best-of-3 sets, so the underdog wins about {1 - best_of_three(rate):.0%}')
        if ports:
            print(f'Ports 1-2 win {percent(ports)} of games')
    elif args.command == 'effects':
        count, effects = setting_effects(args.folders)
        print(f'{count} games. Log-odds of winning for the team with the setting; 0.1 is about 2.5 points of win rate')
        for name, value, error in sorted(effects, key=lambda effect: -effect[1]):
            print(f'{name:34} {value:+.2f} +/- {1.96 * error:.2f}{"  *" if abs(value) > 1.96 * error else ""}')
    else:
        found = season_effects(read_results(args.games))
        print(f'{found["games"]} games: home wins {percent(found["home_game_rate"])}')
        if found['home_set_rate']:
            print(f'{found["sets"]} sets: home wins {percent(found["home_set_rate"])}')
        for name in ('home', 'level'):
            value, error = found[name]
            print(f'{name} effect (log-odds{" per level" if name == "level" else ""}): {value:+.2f} +/- {1.96 * error:.2f}')


if __name__ == '__main__':
    main()
