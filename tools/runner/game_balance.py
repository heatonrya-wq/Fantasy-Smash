"""Hidden doubles experiments for trace-based adapters. Melee keeps its existing batch reports."""
from collections import defaultdict
import json
import random


def plan(game, seed, count):
    """Play each matchup from both port orders with the same partners and rules."""
    rng = random.Random(seed)
    for index in range(count):
        if index % 2 == 0:
            fighters = [{'character': character, 'level': rng.choice(game.levels)}
                        for character in rng.sample(range(len(game.characters)), 4)]
            items = rng.sample(list(game.items), min(4, len(game.items))) if rng.randrange(2) else []
            stage = rng.choice(list(game.stages))
        else:
            fighters = fighters[2:] + fighters[:2]
        yield {'fighters': [dict(f, team=i // 2) for i, f in enumerate(fighters)],
               'stage': stage, 'stocks': 3, 'items': items,
               'item_frequency': 'medium' if items and 'medium' in game.item_frequencies else 'off'}


def results(root):
    return sorted(root.glob('*/*/result.json'))


def run(game, image, folder, count, may_start):
    folder.mkdir(parents=True, exist_ok=True)
    adapter = game.adapter(image, speed=0, graphics=False, window=False)
    try:
        build = adapter.launch()
        manifest = folder / 'plan.json'
        if not manifest.exists():
            data = dict(game=game.id, build=build, matches=list(plan(game, folder.name, count)))
            temporary = folder / 'plan.tmp'
            temporary.write_text(json.dumps(data))
            temporary.replace(manifest)
        data = json.loads(manifest.read_text())
        if data['game'] != game.id or data['build'] != build:
            raise ValueError('Game or build differs from the saved balance plan')
        for index, settings in enumerate(data['matches'][:count]):
            match = folder / f'{index:04d}'
            result = match / 'result.json'
            if result.exists():
                continue
            if not may_start():
                break
            match.mkdir(exist_ok=True)
            adapter.setup_match(settings, match)
            recording = adapter.wait_for_end()
            wrong = adapter.verify(recording, settings)
            if wrong:
                raise ValueError(f'Game {index}: {wrong}')
            if game.id == 'ssb64':
                from audit_ssb64 import audit
                audit(match)
            stats = adapter.extract_stats(recording)
            if stats['winnerTeam'] not in (0, 1) or stats['endReason'] != 'stocks':
                raise ValueError(f'Game {index} did not finish with a winner')
            temporary = match / 'result.tmp'
            temporary.write_text(json.dumps(dict(game=game.id, settings=settings, winner=stats['winnerTeam'])))
            temporary.replace(result)
    finally:
        adapter.close()


def report(game, root, view):
    """Observed win rates only. A stage reports red-side wins once per match."""
    counts = defaultdict(int)
    wins = defaultdict(int)
    total = 0
    for path in results(root):
        row = json.loads(path.read_text())
        if row['game'] != game.id:
            raise ValueError(f'Unexpected game in {path}')
        total += 1
        settings = row['settings']
        if view == 'stages':
            entries = [(game.stages[settings['stage']], 0)]
        else:
            entries = [(game.characters[f['character']] if view == 'fighters' else f['level'], f['team'])
                       for f in settings['fighters']]
        for name, team in entries:
            counts[name] += 1
            wins[name] += int(team == row['winner'])
    return total, [dict(name=name, games=counts[name], won=wins[name], winRate=100 * wins[name] / counts[name])
                   for name in sorted(counts)]
