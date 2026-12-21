"""Ultimate's frame lines from the plugin, turned into match trace samples (match_trace.py).

A frame line lists each fighter entry (entry 0 is P1) as [entry, fighter kind, costume, stocks, damage, deaths, self-destructs,
KOs scored, cpu, team, hit by, item]. Hit by is the entry whose hit (or projectile, or item) landed on it in the last second, -1
for nobody: damage it takes meanwhile is credited to that fighter, and item is 1 when an item did it. The game keeps its own counts of who scored, so a knockout is credited to the fighter whose KO count rose
on the frame the victim's death count did (or its stocks fell); a self-destruct is credited to nobody.
"""

ENTRY, KIND, COLOR, STOCKS, DAMAGE, DEAD, SDS, BEAT, CPU, TEAM, HIT_BY, ITEM = range(12)


def rows(frame_line):
    """The frame line's players by entry, leaving out entries the plugin couldn't read."""
    return {p[ENTRY]: p for p in frame_line.get('p', [])}


def scored(now, before, order, victim):
    """The entries, other than the victim, whose KO count rose since the last line."""
    return [entry for entry in order if entry != victim and now.get(entry) and (before or {}).get(entry)
            and now[entry][BEAT] > before[entry][BEAT]]


def to_sample(now, before, players, order=None):
    """One trace sample, in the settings' fighter order. now and before are rows() dictionaries (before is None at
    first); players is how many fighters the match has; order[i] is fighter i's entry (default: entry i)."""
    order = list(order) if order is not None else list(range(players))
    fighter_of = {entry: i for i, entry in enumerate(order)}
    fighters = []
    for entry in order:
        victim = entry
        row = now.get(victim)
        old = (before or {}).get(victim)
        if row is None:
            fighters.append({'stocks': old[STOCKS] if old else 0, 'percent': max(0.0, old[DAMAGE]) if old else 0.0, 'hitBy': None})
            continue
        sample = {'stocks': max(int(row[STOCKS]), 0), 'percent': max(0.0, float(row[DAMAGE])), 'hitBy': None}
        if len(row) > HIT_BY and row[HIT_BY] in fighter_of:
            sample['hitBy'], sample['item'] = fighter_of[row[HIT_BY]], bool(row[ITEM])
        # Pokémon Trainer's death count stays 0, so a lost stock counts as a death too. A stock given to a teammate who was
        # out also lowers it: that teammate's stocks go up from 0 on the same frame, and nobody's KO count rises.
        if old and (row[DEAD] > old[DEAD] or 0 <= row[STOCKS] < old[STOCKS]):
            took = any(other != victim and now.get(other) and (before or {}).get(other) and before[other][STOCKS] == 0 < now[other][STOCKS]
                       for other in order)
            if took and row[DEAD] == old[DEAD] and not scored(now, before, order, victim):
                sample['gaveStock'] = True
            elif row[SDS] > old[SDS]:
                sample['koBy'] = -1
            else:
                scorer = scored(now, before, order, victim)
                if scorer:
                    sample['koBy'] = fighter_of[scorer[0]]
        fighters.append(sample)
    return fighters
