"""Ultimate's frame lines from the plugin, turned into match trace samples (match_trace.py).

A frame line lists each fighter entry (entry 0 is P1) as [entry, fighter kind, costume, stocks, damage, deaths, self-destructs,
KOs scored, cpu, team]. The game keeps its own counts of who scored, so a knockout is credited to the fighter whose KO count rose
on the frame the victim's death count did (or its stocks fell); a self-destruct is credited to nobody.
"""

ENTRY, KIND, COLOR, STOCKS, DAMAGE, DEAD, SDS, BEAT, CPU, TEAM = range(10)


def rows(frame_line):
    """The frame line's players by entry, leaving out entries the plugin couldn't read."""
    return {p[ENTRY]: p for p in frame_line.get('p', [])}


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
        # Pokémon Trainer's death count stays 0, so a lost stock counts as a death too. (A stock a teammate takes
        # also lowers it, but then nobody's KO count rises and no credit is given.)
        if old and (row[DEAD] > old[DEAD] or 0 <= row[STOCKS] < old[STOCKS]):
            if row[SDS] > old[SDS]:
                sample['koBy'] = -1
            else:
                for attacker in order:
                    other, was = now.get(attacker), (before or {}).get(attacker)
                    if attacker != victim and other and was and other[BEAT] > was[BEAT]:
                        sample['koBy'] = fighter_of[attacker]
                        break
        fighters.append(sample)
    return fighters
