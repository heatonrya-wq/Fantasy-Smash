"""Simulation batches for balance testing (Step 0.7).

  batch.py plan   --experiment levels:9v5 --blocks 200 --out plan.json
  batch.py run    --plan plan.json --folder <folder> --emulator ... --image ... --speed 0 --no-graphics
  batch.py report <folder> [<folder> ...]
  batch.py effects <folder> [<folder> ...]
  batch.py stats <folder> [<folder> ...]    fighters, items, levels, stages, partners and fighters by stage
  batch.py season <games.jsonl>      home side and level effects in games the league runner played

Games come in blocks of two: the same teams, ports, stage and items, with the advantage given to
one team and then to the other. Fighter strength and start positions therefore cancel out.
The experiment "random" mixes every setting instead, one game at a time. The effects command then
estimates what each setting is worth from every game.
Plans pick whatever has been played least, so fighters, stages, items and levels all get about the same number of games.
Run the same command again to resume. Finished games are kept.
"""

import argparse
import collections
import concurrent.futures
import itertools
import json
import math
import os
import random
import secrets
from pathlib import Path

from adapter import GameFailed
from match_codes import ITEM_NAMES
from service import build_adapter

MAX_ATTEMPTS = 3
BASE_HANDICAP = 5
HOME_STEPS = [0.0625, 0.125, 0.1875, 0.25]  # the home boosts being compared, in handicap steps
LEVELS = range(5, 10)
CASTS = 200  # groups of fighters compared for each game
OFF_THE_LINE = 0.3  # how far, in log-odds, one level or pair is likely to be from a straight line before any games. About 7 points
CHARACTERS = range(26)
CHARACTER_NAMES = ['Captain Falcon', 'Donkey Kong', 'Fox', 'Mr. Game & Watch', 'Kirby', 'Bowser', 'Link', 'Luigi', 'Mario', 'Marth', 'Mewtwo', 'Ness', 'Peach',
                   'Pikachu', 'Ice Climbers', 'Jigglypuff', 'Samus', 'Yoshi', 'Zelda', 'Sheik', 'Falco', 'Young Link', 'Dr. Mario', 'Roy', 'Pichu', 'Ganondorf']
STAGE_NAMES = {2: 'Fountain of Dreams', 3: 'Pokemon Stadium', 4: "Princess Peach's Castle", 5: 'Kongo Jungle', 6: 'Brinstar', 7: 'Corneria', 8: "Yoshi's Story",
               9: 'Onett', 10: 'Mute City', 11: 'Rainbow Cruise', 12: 'Jungle Japes', 13: 'Great Bay', 14: 'Hyrule Temple', 15: 'Brinstar Depths',
               16: "Yoshi's Island", 17: 'Green Greens', 18: 'Fourside', 19: 'Mushroom Kingdom I', 20: 'Mushroom Kingdom II', 22: 'Venom', 23: 'Poke Floats',
               24: 'Big Blue', 25: 'Icicle Mountain', 27: 'Flat Zone', 28: 'Dream Land N64', 29: "Yoshi's Island N64", 30: 'Kongo Jungle N64',
               31: 'Battlefield', 32: 'Final Destination'}
STAGES = [stage for stage in range(2, 33) if stage not in (21, 26)]
# What each stat is worth in fantasy. Keep in step with V1_WEIGHTS in apps/api/src/domain/scoring.ts.
FANTASY = {'game_win': 3, 'ko': 2, 'ko_assist': 1, 'stock_lost': -1, 'sd': -2, 'team_kill': -3, 'stock_remaining': 1, 'damage_per_100': 1,
           'partner_damage_per_100': -1, 'spike_ko': 1, 'item_ko': 1, 'shutout': 2, 'comeback': 2, 'last_standing': 1}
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


class Even:
    """Chooses what has been played least so far, with ties settled at random, so everything gets about the same number of games.

    Nothing here looks at who won. That would skew the results.
    """

    def __init__(self, rand, history=()):
        self.rand, self.count = rand, collections.Counter()
        for game in history:
            self.note(game['experiment'], game['match'])

    def note(self, experiment, match):
        """Count a game, whether it was planned here or played on an earlier night."""
        fighters, count = match['fighters'], self.count
        count['stage', match['stage']] += 1
        count.update(('item', item) for item in match['items'])
        for one, fighter in enumerate(fighters):
            character = fighter['character']
            count.update([('fighter', character), ('fighter level', character, fighter['level']), ('fighter stage', character, match['stage'])])
            count.update(self.meeting(fighter, other) for other in fighters[one + 1:])
        if experiment == 'random':
            count['frequency', match['item_frequency']] += 1
            count['boosts', fighters[0]['handicap'], fighters[2]['handicap']] += 1
            teams = [team_levels(match, team) for team in (0, 1)]
            if teams[0] != teams[1]:  # equal teams say nothing about levels
                count.update(('levels', levels) for levels in teams)
                count[('level matchup', *sorted(teams))] += 1
        else:
            count['level', experiment, fighters[0]['level']] += 1

    @staticmethod
    def meeting(one, other):
        return ('partners' if one['team'] == other['team'] else 'opponents', *sorted((one['character'], other['character'])))

    def least(self, kind, options, number=1):
        """The options played least. An option that is a tuple is counted under all its parts."""
        key = lambda option: (kind, *option) if isinstance(option, tuple) else (kind, option)
        return sorted(options, key=lambda option: (self.count[key(option)], self.rand.random()))[:number]

    def cast(self, levels, stage):
        """Four of the least-played fighters, arranged so that partners, opponents, levels and stages even out too."""
        pool = self.least('fighter', CHARACTERS, 14)
        size = {'fighter level': 26 * len(LEVELS), 'fighter stage': 26 * len(STAGES), 'partners': 325 / 2, 'opponents': 325 / 4}  # so each kind matters alike

        def played(characters):
            fighters = [{'character': character, 'team': index // 2, 'level': levels[index]} for index, character in enumerate(characters)]
            cells = [('fighter level', f['character'], f['level']) for f in fighters] + [('fighter stage', f['character'], stage) for f in fighters]
            cells += [self.meeting(one, other) for one, other in itertools.combinations(fighters, 2)]
            return sum(self.count[cell] * size[cell[0]] for cell in cells)
        return min((self.rand.sample(pool, 4) for _ in range(CASTS)), key=played)

    def mixed(self):
        """Teams with different pairs of levels, any boosts and any item frequency, with two items for each team."""
        pairs = [(high, low) for high in LEVELS for low in LEVELS if low <= high]
        one, two = min(itertools.combinations(pairs, 2), key=lambda teams: (sum(self.count['levels', team] for team in teams), self.count[('level matchup', *sorted(teams))], self.rand.random()))
        teams = self.rand.sample([one, two], 2)
        levels = [level for team in teams for level in self.rand.sample(team, 2)]
        boosts = [0, *HOME_STEPS]
        handicaps = self.least('boosts', [(BASE_HANDICAP + a, BASE_HANDICAP + b) for a in boosts for b in boosts])[0]
        match = self.settings(levels, handicaps, self.least('frequency', ['low', 'medium', 'high'])[0])
        self.note('random', match)
        return match

    def settings(self, levels, handicaps, frequency):
        stage, items = self.least('stage', STAGES)[0], self.least('item', ITEMS, 4)
        self.rand.shuffle(items)  # so the least played is not always on the same team
        return {'fighters': [{'character': character, 'team': index // 2, 'level': levels[index], 'handicap': handicaps[index // 2]}
                             for index, character in enumerate(self.cast(levels, stage))],
                'stage': stage, 'items': items, 'item_owners': {str(item): index // 2 for index, item in enumerate(items)},
                'item_frequency': frequency, 'stocks': 4, 'minutes': 8, 'team_attack': True}

    def swapped(self, name, draw):
        """The same match twice, with each team favored once."""
        strong, weak = min((draw(self.rand) for _ in range(20)), key=lambda sides: (self.count['level', name, sides[0][0]], self.rand.random()))
        matches = []
        base = self.settings([weak[0]] * 4, [weak[1]] * 2, 'medium')
        for favored in (0, 1):
            level, handicap = zip(*((strong if team == favored else weak) for team in (0, 1)))
            matches.append({**base, 'fighters': [{**fighter, 'level': level[fighter['team']], 'handicap': handicap[fighter['team']]} for fighter in base['fighters']]})
        for match in matches:
            self.note(name, match)
        return matches


def make_plan(experiments, blocks, seed, history=()):
    """Interleave the experiments, so a batch stopped early still covers all of them evenly. history is the games already played."""
    even = Even(random.Random(seed), history)
    draw = {name: sides(name) for name in experiments if name != 'random'}
    games = []
    for block in range(blocks):
        for position, name in enumerate(experiments):
            if name == 'random':  # may be listed more than once, for a bigger share
                first = 2 * experiments[:position].count(name)
                games += [{'id': f'{name}/{block}/{number}', 'experiment': name, 'block': block, 'favored': None, 'match': even.mixed()}
                          for number in (first, first + 1)]
            else:
                games += [{'id': f'{name}/{block}/{favored}', 'experiment': name, 'block': block, 'favored': favored, 'match': match}
                          for favored, match in enumerate(even.swapped(name, draw[name]))]
    return {'seed': seed, 'blocks': blocks, 'games': games}


def finished_games(folder):
    """The planned games of one folder that were played."""
    plan = {game['id']: game for game in json.loads((Path(folder) / 'plan.json').read_text())['games']}
    return [plan[result['id']] for result in folder_results(folder)]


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


def run_batch(plan, folder, adapter, keep_replays=False, limit=None, worker=0, workers=1, before_game=lambda: True):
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
        if not before_game():
            return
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
            result = {'id': game['id'], 'winner': stats['winnerTeam'], 'frames': stats.get('durationFrames'), 'lines': stats['lines'], 'replay': str(replay.relative_to(folder))}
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


def wilson(won, count):
    """A win rate and its 95% range, which holds up from the first few games."""
    rate, z = won / count, 1.96
    middle, reach = rate + z * z / (2 * count), z * math.sqrt(rate * (1 - rate) / count + z * z / (4 * count * count))
    return {'games': count, 'won': won, 'points': 100 * rate, 'low': 100 * (middle - reach) / (1 + z * z / count), 'high': 100 * (middle + reach) / (1 + z * z / count)}


def boost_rows(folders):
    """How often the boosted team wins at each size of boost, from swapped pairs. The range (Wilson's) holds up from the first few games."""
    won = {step: [] for step in HOME_STEPS}
    for folder in folders:
        plan, pairs = {game['id']: game for game in json.loads((Path(folder) / 'plan.json').read_text())['games']}, {}
        for result in folder_results(folder):
            game = plan[result['id']]
            if game['experiment'].startswith('handicap:'):
                pairs.setdefault((game['experiment'], game['block']), []).append(result['winner'] == game['favored'])
        for (name, _), wins in pairs.items():
            if len(wins) == 2:
                won.setdefault(float(name.partition(':')[2]), []).extend(wins)
    rows = []
    for step, wins in sorted(won.items()):
        row = {'name': {0.0625: 'Sixteenth', 0.125: 'Eighth', 0.1875: 'Three sixteenths', 0.25: 'Quarter', 1: 'Full step', 2: 'Two steps'}.get(step, f'{step:g} steps'), 'step': step, 'games': len(wins), 'points': None, 'low': None, 'high': None}
        if wins:
            row.update(wilson(sum(wins), len(wins)))
        rows.append(row)
    return rows


def fit(rows, outcomes, ridge=0.01):
    """Logistic regression. Returns coefficients and standard errors."""
    import numpy as np
    beta, covariance = fit_covariance(rows, outcomes, ridge)
    return beta, np.sqrt(np.diag(covariance))


def fit_covariance(rows, outcomes, ridge):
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
    return beta, np.linalg.inv(information)


def played_games(folders):
    """Every finished batch game with its settings and result."""
    games = []
    for folder in folders:
        plan = {game['id']: game for game in json.loads((Path(folder) / 'plan.json').read_text())['games']}
        games += [(plan[result['id']]['match'], result) for result in folder_results(folder)]
    return games


def fit_settings(games):
    """Model who wins from the settings alone. Returns the named effects and each game's expected chance for team 0."""
    names = ['ports 1-2', 'level (per step, both fighters)', 'handicap (per step)']
    names += [f'fighter {character}' for character in CHARACTERS] + [f'item {item}' for item in ITEMS]
    index = {name: position for position, name in enumerate(names)}
    rows = []
    for match, _ in games:
        row = [0.0] * len(names)
        row[0] = 1
        for fighter in match['fighters']:
            side = 1 if fighter['team'] == 0 else -1
            row[1] += side * fighter['level'] / 2
            row[2] += side * fighter['handicap'] / 2
            row[index[f'fighter {fighter["character"]}']] += side
        for item, team in match.get('item_owners', {}).items():
            row[index[f'item {item}']] += 1 if team == 0 else -1
        rows.append(row)
    if not rows:
        return [], []
    beta, error = fit(rows, [result['winner'] == 0 for _, result in games], ridge=1)
    chances = [1 / (1 + math.exp(-sum(x * weight for x, weight in zip(row, beta)))) for row in rows]
    return [(name, float(value), float(spread)) for name, value, spread in zip(names, beta, error)], chances


def team_levels(match, team):
    return tuple(sorted((fighter['level'] for fighter in match['fighters'] if fighter['team'] == team), reverse=True))


def level_stats(games):
    """What each level, each pair of levels on a team, and each lead in total level is worth.

    Chances are for an otherwise even match against an average team: any pair of levels from 5 to 9, equally often. Fighters, items, boosts and
    ports are taken into account. A level or a pair starts out on a straight line and leaves it only as far as its games show.
    Season matches don't belong here: their fighters always have the same level, so a good fighter would look like a good level.
    """
    import numpy as np
    pairs = [(high, low) for high in reversed(LEVELS) for low in reversed(LEVELS) if low <= high]
    names = ['ports', 'line', 'handicap', *LEVELS, *pairs] + [f'fighter {c}' for c in CHARACTERS] + [f'item {i}' for i in ITEMS]
    index, width = {name: position for position, name in enumerate(names)}, 3 + len(LEVELS) + len(pairs)

    def strength(levels):
        row = np.zeros(len(names))
        row[index['line']] = sum(levels) / 2
        for level in levels:
            row[index[level]] += OFF_THE_LINE
        row[index[levels]] += OFF_THE_LINE
        return row

    rows, outcomes, record = [], [], {name: [0, 0] for name in (*LEVELS, *pairs)}
    leads = {}
    for match, result in games:
        teams = [team_levels(match, team) for team in (0, 1)]
        if result['winner'] not in (0, 1) or any(len(levels) != 2 or not set(levels) <= set(LEVELS) for levels in teams):
            continue
        row = strength(teams[0]) - strength(teams[1])
        row[index['ports']] = 1
        for fighter in match['fighters']:
            side = 1 if fighter['team'] == 0 else -1
            row[index['handicap']] += side * fighter['handicap'] / 2
            row[index[f'fighter {fighter["character"]}']] += side
        for item, team in match.get('item_owners', {}).items():
            row[index[f'item {item}']] += 1 if team == 0 else -1
        rows.append(row)
        outcomes.append(result['winner'] == 0)
        if teams[0] == teams[1]:
            continue
        for team, levels in enumerate(teams):
            for name in (*set(levels), levels):  # a pair of one level is still one team
                record[name][0] += result['winner'] == team
                record[name][1] += 1
        lead = sum(teams[0]) - sum(teams[1])
        if lead:
            won = leads.setdefault(abs(lead), [0, 0])
            won[0] += (lead > 0) == (result['winner'] == 0)
            won[1] += 1
    if not rows:
        return {'games': 0, 'levels': [], 'pairs': [], 'leads': []}
    beta, covariance = fit_covariance(rows, outcomes, ridge=1)
    teams = {(one, two): strength((max(one, two), min(one, two))) for one in LEVELS for two in LEVELS}
    average = sum(teams.values()) / len(teams)

    def chance(row):
        value, error = float(row @ beta), float(np.sqrt(row @ covariance @ row))
        low, middle, high = (100 / (1 + math.exp(-v)) for v in (value - 1.96 * error, value, value + 1.96 * error))
        return {'points': middle, 'low': low, 'high': high, 'clear': low > 50 or high < 50}

    def cell(name, row):
        won, count = record[name]
        return {**chance(row), 'won': won, 'games': count, 'raw': 100 * won / count if count else None}

    return {'games': sum(count for _, count in (record[pair] for pair in pairs)) // 2,
            'levels': [{'name': f'Level {level}', 'level': level, **cell(level, sum(teams[level, other] for other in LEVELS) / len(LEVELS) - average)} for level in reversed(LEVELS)],
            'pairs': [{'name': f'{high} + {low}', 'level': high + low, **cell((high, low), teams[high, low] - average)} for high, low in pairs],
            'leads': [{'name': str(lead), 'lead': lead, **wilson(*leads[lead])} for lead in sorted(leads)]}


def fantasy_points(line):
    """One fighter's fantasy points in one game, by the same rules as gamePoints in scoring.ts."""
    w = FANTASY
    return (w['ko'] * line['kos'] + w['ko_assist'] * line['ko_assists'] + w['stock_lost'] * line['stocks_lost'] + w['sd'] * line['sds']
            + w['team_kill'] * line['team_kills'] + w['stock_remaining'] * line['stocks_remaining'] + w['damage_per_100'] * line['damage_dealt'] / 100
            + w['partner_damage_per_100'] * line['damage_to_partner'] / 100 + w['spike_ko'] * line['spike_kos'] + w['item_ko'] * line['item_kos']
            + w['last_standing'] * line['last_standing']
            + line['game_win'] * (w['game_win'] + w['shutout'] * line['shutout'] + w['comeback'] * line['comeback']))


def fantasy_effects(games):
    """Fantasy points per game each setting adds, as {name: (points, error)}. The names match fit_settings.

    A fighter's number is what that fighter scores, against an average fighter. Any other number is what each fighter on the team with it gains.
    Teammates win together, so their four scores are not four separate facts. Each game is therefore split into the gap between the teams and
    the gap inside each team, which are, and each kind of gap is trusted according to how much it varies.
    """
    import numpy as np
    names = ['ports 1-2', 'level (per step, both fighters)', 'handicap (per step)']
    names += [f'fighter {character}' for character in CHARACTERS] + [f'item {item}' for item in ITEMS] + ['own level']
    index = {name: position for position, name in enumerate(names)}
    rows, gaps, inside = [], [], []
    for match, result in games:
        fighters, lines = match['fighters'], result['lines']
        if len(lines) != 4:
            continue
        scores, settings = [fantasy_points(line) for line in lines], np.zeros((4, len(names)))
        for number, fighter in enumerate(fighters):
            side = 1 if fighter['team'] == 0 else -1
            settings[number, index[f'fighter {fighter["character"]}']] = 1
            settings[number, index['own level']] = fighter['level']
            settings[number, 0] = side
            for kind, position in (('level', 1), ('handicap', 2)):
                settings[number, position] = side * sum(f[kind] * (1 if f['team'] == 0 else -1) for f in fighters) / 2
            for item, team in match.get('item_owners', {}).items():
                settings[number, index[f'item {item}']] = side * (1 if team == 0 else -1)
        for one, two in ((0, 1), (2, 3)):
            level = (fighters[one]['level'] + fighters[two]['level']) / 2
            settings[[one, two], index['own level']] -= level  # the team's level is counted above
        for weights, within in (((.5, .5, -.5, -.5), False), ((.5 ** .5, -.5 ** .5, 0, 0), True), ((0, 0, .5 ** .5, -.5 ** .5), True)):
            rows.append(np.array(weights) @ settings)
            gaps.append(float(np.dot(weights, scores)))
            inside.append(within)
    if not rows:
        return {}
    x, y, inside = np.array(rows), np.array(gaps), np.array(inside)
    # Before any games, an effect of a few points either way is likely. Levels and boosts may be worth more.
    prior = np.diag([1 / 10 ** 2 if name in (*names[:3], 'own level') else 1 / 3 ** 2 for name in names])
    spread = np.full(len(y), max(float(np.mean(y ** 2)), 1e-6))
    for _ in range(20):
        covariance = np.linalg.inv((x / spread[:, None]).T @ x + prior)
        effects = covariance @ (x.T @ (y / spread))
        misses, pull = (y - x @ effects) ** 2, np.einsum('ij,jk,ik->i', x, covariance, x) / spread
        for kind in (inside, ~inside):
            spread[kind] = max(misses[kind].sum() / max(1.0, (1 - pull[kind]).sum()), 1e-6)
    average = np.zeros((len(names), len(names))) + np.eye(len(names))
    cast = slice(3, 3 + len(CHARACTERS))
    average[cast, cast] -= 1 / len(CHARACTERS)  # against the average fighter
    effects, covariance = average @ effects, average @ covariance @ average.T
    return {name: (float(value), float(math.sqrt(max(error, 0)))) for name, value, error in zip(names, effects, np.diag(covariance))}


def setting_effects(folders):
    """What each setting is worth to the team that has it, in log-odds."""
    games = played_games(folders)
    return len(games), fit_settings(games)[0]


def stage_stats(games):
    """Pace and self-destructs on each stage, and how often the team with the higher total level wins there."""
    stages = {}
    for match, result in games:
        row = stages.setdefault(match['stage'], {'games': 0, 'sds': 0, 'stocks': 0, 'damage': 0, 'fantasy': 0, 'minutes': [], 'higher_level_wins': []})
        row['games'] += 1
        row['sds'] += sum(line['sds'] for line in result['lines'])
        row['stocks'] += sum(line['stocks_lost'] for line in result['lines'])
        row['damage'] += sum(line['damage_dealt'] for line in result['lines'])
        row['fantasy'] += sum(fantasy_points(line) for line in result['lines']) / len(result['lines'])
        if result.get('frames'):
            row['minutes'].append(result['frames'] / 3600)
        gap = sum(fighter['level'] * (1 if fighter['team'] == 0 else -1) for fighter in match['fighters'])
        if gap:
            row['higher_level_wins'].append((gap > 0) == (result['winner'] == 0))
    return stages


def beyond_expected(games, chances, keys, min_games):
    """Win-rate points above what the fighters, levels, items and boosts predict, for each key. keys(match, team) lists a team's keys."""
    cells = {}
    for (match, result), chance in zip(games, chances):
        for team, side in ((0, 1), (1, -1)):
            for key in keys(match, team):
                cell = cells.setdefault(key, [0, 0.0, 0.0])
                cell[0] += 1
                cell[1] += side * ((result['winner'] == 0) - chance)
                cell[2] += chance * (1 - chance)
    found = [(*key, count, 100 * total / count, 196 * math.sqrt(spread) / count) for key, (count, total, spread) in cells.items() if count >= min_games]
    return sorted(found, key=lambda row: -row[3]), len(cells)


def team_characters(match, team):
    return sorted(fighter['character'] for fighter in match['fighters'] if fighter['team'] == team)


def matchup_records(games):
    """Group by both doubles rosters, independent of ports and partner order."""
    records = {}
    for match, result in games:
        sides = [tuple(team_characters(match, team)) for team in (0, 1)]
        left, right = sorted(sides)
        if result['winner'] not in (0, 1) or left == right:
            continue
        wins = records.setdefault((left, right), [0, 0])
        wins[0 if sides[result['winner']] == left else 1] += 1
    return records


def print_matchups(folders, min_games):
    records = matchup_records(played_games(folders))
    print('Doubles matchups by games played (all settings combined)')
    for teams, wins in sorted(records.items(), key=lambda row: (-sum(row[1]), row[0])):
        total = sum(wins)
        if total >= min_games:
            a, b = (' + '.join(CHARACTER_NAMES[c] for c in team) for team in teams)
            print(f'{a} vs {b}   {wins[0]}-{wins[1]}   {total} games   {wins[0] / total:.1%} for {a}')


def fighter_stage_effects(games, chances, min_games):
    return beyond_expected(games, chances, lambda match, team: [(character, match['stage']) for character in team_characters(match, team)], min_games)


def partner_effects(games, chances, min_games):
    return beyond_expected(games, chances, lambda match, team: [tuple(team_characters(match, team))], min_games)


def points(log_odds):
    """Change in win rate, in points, for an otherwise even match."""
    return 100 / (1 + math.exp(-log_odds)) - 50


def effect_rows(games, effects):
    """Effects as win-rate points with a 95% range, strongest first, grouped into settings, fighters and items."""
    rows = {'settings': [], 'fighters': [], 'items': []}
    fantasy = fantasy_effects(games)
    for name, value, error in sorted(effects, key=lambda effect: -effect[1]):
        kind, _, number = name.partition(' ')
        count, (scored, margin) = len(games), fantasy[name]
        if kind == 'fighter':
            name, count = CHARACTER_NAMES[int(number)], sum(any(f['character'] == int(number) for f in match['fighters']) for match, _ in games)
        elif kind == 'item':
            name, count = ITEM_NAMES[int(number)], sum(number in match.get('item_owners', {}) for match, _ in games)
        low, high = points(value - 1.96 * error), points(value + 1.96 * error)
        rows[{'fighter': 'fighters', 'item': 'items'}.get(kind, 'settings')].append(
            {'name': name, 'points': points(value), 'low': low, 'high': high, 'games': count, 'clear': low * high > 0,
             'fantasy': scored, 'fantasyMargin': 1.96 * margin, 'fantasyClear': abs(scored) > 1.96 * margin})
    return rows


def print_stats(folders, min_games):
    games = played_games(folders)
    effects, chances = fit_settings(games)
    print(f'{len(games)} games. Points of win rate for the team with the setting, in an otherwise even match. * = clear of zero')
    print('Fantasy is points per game for each fighter on that team, or for that fighter against an average one, without the set win bonus.')
    for title, rows in effect_rows(games, effects).items():
        print(f'\n{title.upper()}')
        for row in rows:
            print(f'{row["name"]:34} {row["points"]:+6.1f}  ({row["low"]:+.0f} to {row["high"]:+.0f})  {row["games"]:4} games{" *" if row["clear"] else "  "}'
                  f'  fantasy {row["fantasy"]:+5.1f} +/- {row["fantasyMargin"]:.1f}{" *" if row["fantasyClear"] else ""}')
    levels = level_stats(games)
    print(f'\nLEVELS: chance to win an otherwise even match against an average team, from {levels["games"]} games between teams with different levels')
    for title, rows in (('Any partner', levels['levels']), ('Both fighters', levels['pairs']), ('Lead in total level (wins as played)', levels['leads'])):
        print(title)
        for row in rows:
            print(f'{row["name"]:10} {row["points"]:4.0f}%  ({row["low"]:.0f} to {row["high"]:.0f})  won {row["won"]} of {row["games"]}')
    print('\nSTAGES (games, minutes, self-destruct share, damage per stock, higher-level team wins)')
    for stage, row in sorted(stage_stats(games).items(), key=lambda entry: -entry[1]['games']):
        minutes = f'{sum(row["minutes"]) / len(row["minutes"]):.1f}' if row['minutes'] else '-'
        wins = row['higher_level_wins']
        print(f'{STAGE_NAMES[stage]:24} {row["games"]:4} {minutes:>5} {row["sds"] / max(1, row["stocks"]):5.0%} {row["damage"] / max(1, row["stocks"]):5.0f}  '
              f'{f"{sum(wins)} of {len(wins)}" if wins else "-"}')
    print('\nThe next two lists show wins beyond what the fighters, levels, items and boosts predict. With this many pairs, about 1 in 20')
    print('looks clear of zero by luck. Confirm a pair in new games before using it.')
    fighters = len(CHARACTERS)
    for title, effect, total, second in (('PARTNERS', partner_effects, fighters * (fighters - 1) // 2, CHARACTER_NAMES),
                                         ('FIGHTERS BY STAGE', fighter_stage_effects, fighters * len(STAGES), STAGE_NAMES)):
        cells, seen = effect(games, chances, min_games)
        print(f'\n{title}: {seen} of {total} pairs seen, {len(cells)} with at least {min_games} games')
        for one, two, count, value, margin in cells[:15] + cells[max(15, len(cells) - 15):]:
            print(f'{CHARACTER_NAMES[one]:18} {second[two]:24} {value:+6.1f} +/- {margin:.0f}  {count} games')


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


def run_worker(args, worker, before_game=lambda: True):
    """Play one worker's share of the batch on its own emulator. Returns what stopped it, if anything."""
    adapter = build_adapter(args, worker)
    try:
        adapter.launch()
        run_batch(json.loads(args.plan.read_text()), args.folder.resolve(), adapter, args.keep_replays, args.limit, worker, args.workers, before_game)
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
    matchups = commands.add_parser('matchups', help='Head-to-head records by doubles roster')
    matchups.add_argument('folders', nargs='+', type=Path)
    matchups.add_argument('--min-games', type=int, default=1)
    stats = commands.add_parser('stats')
    stats.add_argument('folders', nargs='+', type=Path)
    stats.add_argument('--min-games', type=int, default=20, help='Fewest games for a fighter and stage pair')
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
    elif args.command == 'matchups':
        print_matchups(args.folders, args.min_games)
    elif args.command == 'stats':
        print_stats(args.folders, args.min_games)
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
