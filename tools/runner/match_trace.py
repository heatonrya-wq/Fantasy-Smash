"""Match traces: the recording for games without replays of their own.

A game's memory reader samples where each fighter stands several times a second. The Tracker turns those
samples into the same stat lines and knockout events as apps/api/src/parser/slp.ts makes from Melee replays,
so scoring, the live scoreboard, pop-ups and highlights work for every game. A stat a game can't measure is
left at its neutral value and listed in "unmeasured", never guessed.

The trace file is JSON lines: one "start" record, then "sample" records, then one "end" record.
  start   {"kind": "start", "version": 1, "game": id, "settings": requested, "read": settings read from memory, "fps": 60}
  sample  {"kind": "sample", "frame": n, "fighters": [{"stocks": s, "percent": p, "hitBy": index or null, "item": bool, "down": bool, "zone": str or null}, ...]}
  end     {"kind": "end", "frame": n, "reason": "stocks" | "time" | "no_contest" | "unknown", "pickups": [[frame, index, item], ...]}
Fighters are listed in the order of settings["fighters"]. hitBy is the index of whoever last damaged them. A game that
credits knockouts itself adds "koBy" (the scorer, or -1 for a self-destruct) on the sample where a stock is lost.

On a sample where a fighter is hit, "item" says whether an item did it and "down" whether it launched them downward.
On the sample where a stock is lost, "zone" is how they went: "side", "bottom", "top", "star" (off into the background)
or "screen" (into the camera), with "edge" "left" or "right" for a side. A reader lists what it can see in measures:
"item", "zone", and "spike" when it sees both "down" and "zone". pickups are the items fighters took in hand, by item ID.
"""

import json
from pathlib import Path

VERSION = 1
SD_WINDOW_SECONDS = 10  # slp.ts SD_WINDOW_FRAMES at 60 frames a second
ASSIST_WINDOW_SECONDS = 10
SPIKE_WINDOW_SECONDS = 1  # slp.ts SPIKE_WINDOW_FRAMES: out the bottom within this long of a downward hit
LINE_KEYS = ('kos', 'ko_assists', 'stocks_lost', 'sds', 'team_kills', 'stocks_remaining', 'damage_dealt', 'damage_to_partner', 'damage_taken',
             'spike_kos', 'item_kos')


class Tracker:
    """Stat lines and events from samples. measures lists what this game's reader can see beyond stocks and damage."""

    def __init__(self, settings, fps=60, measures=()):
        self.fps, self.measures = fps, set(measures)
        self.teams = [f['team'] for f in settings['fighters']]
        # Ports count from 1, as in Slippi replays and the site's port assignment.
        self.lines = [{'playerIndex': i, 'port': i + 1, 'characterId': f['character'], 'teamId': f['team'], 'cpuLevel': f.get('level'),
                       **{key: 0 for key in LINE_KEYS}, 'last_standing': False, 'game_win': False, 'shutout': False, 'comeback': False}
                      for i, f in enumerate(settings['fighters'])]
        self.state = [{'stocks': None, 'percent': 0.0, 'hits': [], 'start': f.get('start_percent') or 0} for f in settings['fighters']]  # hits: (frame, attacker, item, downward) in order
        self.events, self.frame, self.brink = [], 0, set()

    def add(self, frame, fighters):
        self.frame = frame
        for victim, now in enumerate(fighters):
            state, line = self.state[victim], self.lines[victim]
            stocks, percent, by = now['stocks'], float(now['percent']), now.get('hitBy')
            if state['stocks'] is None:
                state['stocks'] = stocks
            if stocks < state['stocks'] and now.get('gaveStock'):  # handed a life to a teammate who was out: not a fall
                state['stocks'] = stocks
                continue
            if stocks > state['stocks']:  # took a life from a teammate
                state['stocks'], state['percent'] = stocks, percent
                continue
            if stocks < state['stocks']:  # lost a stock; the damage before it counts as taken
                for _ in range(state['stocks'] - stocks):
                    self._knockout(victim, frame, state['percent'], now)
                state['stocks'], state['percent'] = stocks, percent
                continue
            gained = percent - state['percent']
            if gained > 0 and state['percent'] == 0 and percent >= state['start']:  # a starting percent is not damage taken
                gained -= state['start']
            if gained > 0:
                line['damage_taken'] += gained
                if by is not None and by != victim:
                    attacker = self.lines[by]
                    attacker['damage_to_partner' if self.teams[by] == self.teams[victim] else 'damage_dealt'] += gained
                    state['hits'].append((frame, by, bool(now.get('item')), bool(now.get('down'))))
            state['percent'] = percent
        self._check_brink()

    def _knockout(self, victim, frame, percent, now):
        state, line = self.state[victim], self.lines[victim]
        recent = [hit for hit in state['hits'] if frame - hit[0] <= SD_WINDOW_SECONDS * self.fps]
        killer = recent[-1][1] if recent else None
        helpers = recent[:-1]
        if 'koBy' in now:  # the game credited this knockout itself; -1 is a self-destruct
            killer = now['koBy'] if now['koBy'] >= 0 else None
            helpers = recent
        last = recent[-1] if recent and recent[-1][1] == killer else None  # never borrow another attacker's hit
        item = bool(last and last[2])
        team_kill = killer is not None and self.teams[killer] == self.teams[victim]
        # As in Melee (slp.ts): an assist needs a knockout, so a self-destruct or a partner's knockout gives none.
        assists = [] if killer is None or team_kill else sorted({hit[1] for hit in helpers if frame - hit[0] <= ASSIST_WINDOW_SECONDS * self.fps and hit[1] != killer
                          and self.teams[hit[1]] != self.teams[victim]})
        line['stocks_lost'] += 1
        if killer is None:
            line['sds'] += 1
        elif team_kill:
            self.lines[killer]['team_kills'] += 1
        else:
            self.lines[killer]['kos'] += 1
            if item and 'item' in self.measures:
                self.lines[killer]['item_kos'] += 1
        for helper in assists:
            self.lines[helper]['ko_assists'] += 1
        zone = now.get('zone') if 'zone' in self.measures else None
        spike = bool('spike' in self.measures and last and last[3] and not team_kill and zone == 'bottom'
                     and frame - last[0] <= SPIKE_WINDOW_SECONDS * self.fps)
        if spike:
            self.lines[killer]['spike_kos'] += 1
        self.events.append({'victim': victim, 'stockNumber': line['stocks_lost'], 'frame': frame, 'percent': round(percent, 1),
                            'blastZone': 'star' if zone == 'screen' else zone, 'screenKo': zone == 'screen', 'edge': now.get('edge'),
                            'assists': assists, 'killer': killer, 'sd': killer is None, 'teamKill': team_kill, 'spike': spike,
                            'killMove': None, 'itemKo': bool(item and not team_kill and 'item' in self.measures)})
        state['hits'] = []

    def _check_brink(self):
        """A team down to its last stock while the other has more than one, as in slp.ts."""
        totals = {}
        for i, state in enumerate(self.state):
            totals[self.teams[i]] = totals.get(self.teams[i], 0) + (state['stocks'] or 0)
        for team, stocks in totals.items():
            if stocks == 1 and any(other > 1 for t, other in totals.items() if t != team):
                self.brink.add(team)

    def now(self):
        return [{**line, 'stocks': state['stocks'] or 0, 'percent': round(state['percent'], 1)} for line, state in zip(self.lines, self.state)]

    def finish(self, reason='unknown'):
        for line, state in zip(self.lines, self.state):
            line['stocks_remaining'] = state['stocks'] or 0
        totals = {}
        for line, state in zip(self.lines, self.state):
            stocks, percent = totals.get(line['teamId'], (0, 0.0))
            totals[line['teamId']] = (stocks + (state['stocks'] or 0), percent + (state['percent'] if state['stocks'] else 0))
        winner = None
        if reason != 'no_contest':
            ranked = sorted(totals.items(), key=lambda t: (-t[1][0], t[1][1]))
            if ranked and (len(ranked) == 1 or ranked[0][1][0] > ranked[1][1][0] or ranked[0][1][1] < ranked[1][1][1]):
                winner = ranked[0][0]
        survivors = [line for line, state in zip(self.lines, self.state) if state['stocks']]
        winner_lost = sum(line['stocks_lost'] for line in self.lines if line['teamId'] == winner)
        for line in self.lines:
            for key in ('damage_dealt', 'damage_to_partner', 'damage_taken'):
                line[key] = round(line[key], 1)
            line['game_win'] = winner is not None and line['teamId'] == winner
            line['last_standing'] = len(survivors) == 1 and survivors[0] is line and len(self.lines) > 2
            line['shutout'] = line['game_win'] and winner_lost == 0
            line['comeback'] = line['game_win'] and winner in self.brink
        unmeasured = [stat for stat, need in (('spike_kos', 'spike'), ('item_kos', 'item'), ('blast_zone', 'zone')) if need not in self.measures]
        return {'isTeams': len(set(self.teams)) > 1, 'endReason': reason, 'winnerTeam': winner, 'lines': self.lines, 'events': self.events,
                'durationFrames': self.frame, 'unmeasured': unmeasured}


class TraceWriter:
    """Writes a trace as the match is played, and keeps a Tracker in step for the live view."""

    def __init__(self, path, game, settings, read, fps=60, measures=()):
        self.path, self.fps = Path(path), fps
        self.tracker = Tracker(settings, fps, measures)
        self.file = self.path.open('w', encoding='utf8')
        self._write({'kind': 'start', 'version': VERSION, 'game': game, 'settings': settings, 'read': read, 'fps': fps, 'measures': sorted(measures)})

    def _write(self, record):
        self.file.write(json.dumps(record, separators=(',', ':')) + '\n')
        self.file.flush()

    def sample(self, frame, fighters):
        self._write({'kind': 'sample', 'frame': frame, 'fighters': fighters})
        self.tracker.add(frame, fighters)
        return {'done': False, 'lines': self.tracker.now(), 'events': self.tracker.events}

    def end(self, frame, reason, **extra):
        self._write({'kind': 'end', 'frame': frame, 'reason': reason, **extra})
        self.file.close()
        return {'done': True, **self.tracker.finish(reason)}


def wrong_pickups(end, settings, given=()):
    """Items that were taken in hand by the team that doesn't own them. Items with no owner are anyone's. given: (team, item) for the ones
    a fighter of that team brings along, which are its team's even when the other team owns that kind."""
    owners = {int(item): team for item, team in (settings.get('item_owners') or {}).items()}
    return [f"fighter {fighter + 1} picked up the other team's item {item} at frame {frame}" for frame, fighter, item in (end or {}).get('pickups', [])
            if owners.get(item, settings['fighters'][fighter]['team']) != settings['fighters'][fighter]['team'] and (settings['fighters'][fighter]['team'], item) not in given]


def wrong_summons(end, settings):
    """Pokémon and Assist Trophy characters that came out for a team they don't belong to.

    settings['summons'] is {'pokemon': {'0': [numbers], '1': [numbers]}, 'assist': the same}; a kind that isn't there is not
    checked. settings['summons_spare'] ({'pokemon': [numbers], ..}) may come out for either team, when a team's own can't appear.
    A team with an empty list gets none, not even one of those.
    The end record's summons are [frame, fighter's index or None, kind, number]; nobody's may be either team's.
    """
    wrong, spare = [], settings.get('summons_spare') or {}
    for frame, fighter, kind, number in (end or {}).get('summons', []):
        teams = {int(team): picks for team, picks in ((settings.get('summons') or {}).get(kind) or {}).items()}
        if not teams:
            continue
        team = None if fighter is None else settings['fighters'][fighter]['team']
        mine = [pick for picks in teams.values() for pick in picks] if team is None else teams.get(team, [])
        if number not in mine and (number not in spare.get(kind, []) or team is not None and not teams.get(team, True)):
            wrong.append(f"{kind} {number} came out for {'nobody' if fighter is None else f'fighter {fighter + 1}'} at frame {frame}, but is not one of theirs")
    return wrong


def read(path):
    """The start record and the finished stats of a trace. Raises ValueError for a trace that never ended."""
    records = [json.loads(line) for line in Path(path).read_text(encoding='utf8').splitlines() if line.strip()]
    if not records or records[0].get('kind') != 'start' or records[0].get('version') != VERSION:
        raise ValueError('Not a match trace')
    start = records[0]
    tracker = Tracker(start['settings'], start.get('fps', 60), start.get('measures', ()))
    end = None
    for record in records[1:]:
        if record['kind'] == 'sample':
            tracker.add(record['frame'], record['fighters'])
        elif record['kind'] == 'end':
            end = record
    if end is None:
        raise ValueError('The trace ended before the match did')
    return start, tracker.finish(end['reason'])


def end_record(path):
    """The end record of a trace, with anything the adapter added to it, or None."""
    ends = [r for r in map(json.loads, filter(str.strip, Path(path).read_text(encoding='utf8').splitlines())) if r.get('kind') == 'end']
    return ends[-1] if ends else None


def finished(folder):
    """The finished trace in a folder, or None."""
    for path in sorted(Path(folder).glob('*.trace.jsonl')):
        try:
            read(path)
            return path
        except (ValueError, json.JSONDecodeError):
            continue
    return None


def mismatches(start, settings, keys=('stage', 'stocks')):
    """What the game reported using that differs from what was asked. Only what the reader could see is compared."""
    seen, wrong = start.get('read') or {}, []
    for key in keys:
        if key in seen and seen[key] != settings.get(key):
            wrong.append(f'{key}: asked {settings.get(key)}, got {seen[key]}')
    for i, (asked, got) in enumerate(zip(settings['fighters'], seen.get('fighters') or [])):
        for key in ('character', 'level', 'team'):
            if key in got and got[key] != asked.get(key):
                wrong.append(f'fighter {i + 1} {key}: asked {asked.get(key)}, got {got[key]}')
    return wrong
