"""Local simulation reports shared by command center views."""
import batch
import nightly

MIN_PAIR_GAMES = 10
found_stats = {}


def stats():
    """Everything the balance games show so far. Only worked out again when there are new games."""
    folders = nightly.report_folders()
    games = batch.played_games(folders)
    if found_stats.get('games') != len(games):
        effects, chances = batch.fit_settings(games)
        pairs = {}
        for name, effect, second in (('partners', batch.partner_effects, batch.CHARACTER_NAMES), ('fighterStages', batch.fighter_stage_effects, batch.STAGE_NAMES)):
            pairs[name] = [{'name': f'{batch.CHARACTER_NAMES[one]} + {second[two]}', 'points': value, 'low': value - margin, 'high': value + margin,
                            'games': count, 'clear': abs(value) > margin} for one, two, count, value, margin in effect(games, chances, MIN_PAIR_GAMES)[0]]
        stages = [{'name': batch.STAGE_NAMES[stage], 'games': row['games'], 'minutes': sum(row['minutes']) / len(row['minutes']) if row['minutes'] else None,
                   'sds': 100 * row['sds'] / max(1, row['stocks']), 'damage': row['damage'] / max(1, row['stocks']), 'fantasy': row['fantasy'] / row['games']}
                  for stage, row in sorted(batch.stage_stats(games).items(), key=lambda entry: -entry[1]['games'])]
        levels = batch.level_stats(games)
        found_stats.clear()
        found_stats.update(games=len(games), boosts=batch.boost_rows(folders), levelGames=levels['games'], levels=levels['levels'], levelPairs=levels['pairs'], levelLeads=levels['leads'], minPairGames=MIN_PAIR_GAMES, stages=stages, **batch.effect_rows(games, effects), **pairs)
    return found_stats
