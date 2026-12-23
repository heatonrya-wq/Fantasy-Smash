"""What each Final Smash of a trait match did, worked out from the kept recording (Ryan, December 23, 2026: "start recording final smash
stats too"). It works for every match with the Final Smash Meter, back to round 10. The answer is kept beside the recording.

Up to mod 1a9438abb072 the log has when a Final Smash started and not when it ended. LASTS stands in for the end then, so its damage is
close, not exact. The meter is seen every 10 seconds and when a Final Smash starts, so "full" can be up to 10 seconds late.
Sudden death has no part in it: a recording ends before."""
import gzip
import json
import os
from pathlib import Path

LASTS = 390  # frames. The longest seen landed its hits 364 frames after it started
FALLS_WITHIN = 180  # frames after it ended in which a fighter it hit may still fly out
FULL = 99.9
SHAPE = 1  # of the kept answer: another number and all are worked out again


def of(folder, number, result):
    """{'uses': [..], 'meters': [..]} of one match, or None without a meter or a recording. uses: {'by', 'frame', 'dealt' (to each fighter),
    'out' (who it knocked out)}. meters, for each fighter: {'full' (the first time), 'waited' (from full to use, a list), 'lost' (full ones that went with a stock)}. In frames."""
    if 'meters' not in result:
        return None
    raw = Path(folder) / 'raw'
    kept = raw / f'{number:04}.finals.json'
    try:
        found = json.loads(kept.read_text(encoding='utf8'))
        if found['shape'] == SHAPE:
            return found
    except (OSError, ValueError, KeyError):
        pass
    try:
        with gzip.open(raw / f'{number:04}.trace.gz', 'rt', encoding='utf8') as trace, gzip.open(raw / f'{number:04}.jsonl.gz', 'rt', encoding='utf8') as log:
            # Only the lines that matter are read whole: most of a log is fighters moving.
            lines = [json.loads(line) for line in log if '"meter"' in line or '"final"' in line or '"go":true' in line]
            found = {'shape': SHAPE, **work_out([json.loads(line) for line in trace], lines, result)}
    except (OSError, ValueError, EOFError):
        return None
    writing = kept.with_suffix(f'.{os.getpid()}')
    try:
        writing.write_text(json.dumps(found), encoding='utf8')
        os.replace(writing, kept)
    except OSError:
        writing.unlink(missing_ok=True)
    return found


def work_out(trace, log, result):
    samples = [r for r in trace if r['kind'] == 'sample']
    fighters, events = range(len(result['lines'])), result.get('events') or []
    start = next((line['n'] for line in log if line.get('t') == 'f' and line.get('go')), 0)
    ends = [(line['n'] - start, line['e']) for line in log if line.get('t') == 'final' and not line.get('on')]
    uses = []
    for n, (frame, by) in enumerate(result.get('finals') or []):
        later = [f for f, who in result['finals'][n + 1:] if who == by]
        end = min([f for f, who in ends if who == by and f > frame] or [frame + LASTS])
        fell = [e['frame'] for e in events if e['victim'] == by and e['frame'] > frame]
        uses.append({'by': by, 'frame': frame, 'end': min([end, *later, *fell]), 'dealt': [0.0] * len(fighters), 'out': []})
    before = None
    for sample in samples:
        now = sample['fighters']
        for i, (new, old) in enumerate(zip(now, before or now)):
            change = new['percent'] - old['percent']
            if change > 0 and new['stocks'] == old['stocks'] and new.get('hitBy') is not None and new['hitBy'] != i:
                for use in uses:
                    if use['by'] == new['hitBy'] and use['frame'] < sample['frame'] <= use['end']:
                        use['dealt'][i] += change
        before = now
    for use in uses:
        use['dealt'] = [round(d, 1) for d in use['dealt']]
        use['out'] = [e['victim'] for e in events if e['killer'] == use['by'] and use['dealt'][e['victim']] and use['frame'] < e['frame'] <= use['end'] + FALLS_WITHIN]
    return {'uses': uses, 'meters': [meter(i, log, start, [u['frame'] for u in uses if u['by'] == i], [e['frame'] for e in events if e['victim'] == i]) for i in fighters]}


def meter(fighter, log, start, used, fell):
    # What the meter was seen at. `most` is the highest so far, so it only says when it was full for the first time.
    seen = [(line['n'] - start, line['meter']) for line in log if line.get('t') == 'habit' and line.get('e') == fighter and 'meter' in line]
    first = next((line['n'] - start for line in log if line.get('t') == 'meter' and line.get('e') == fighter and line['most'] >= FULL), None)
    moments = sorted([(f, 'seen', value) for f, value in seen] + [(f, 'use', 0) for f in used] + ([(first, 'seen', FULL)] if first is not None else []) + [(f, 'fell', 0) for f in fell])
    out, since, spent, gone = {'full': None, 'waited': [], 'lost': 0}, None, False, False
    for frame, what, value in moments:
        if what == 'use':
            since = frame if since is None else since
            out['full'] = since if out['full'] is None else out['full']
            out['waited'].append(frame - since)
            since, spent, gone = None, True, False
        elif what == 'fell':
            gone = since is not None
        elif value >= FULL and not spent:
            since, gone = frame if since is None else since, False
            out['full'] = since if out['full'] is None else out['full']
        elif value < FULL:  # it was emptied: by its use, or with a stock
            out['lost'] += gone
            since, spent, gone = None, False, False
    return out


def each(match, result, found):
    """For each fighter, numbers to add up: what its Final Smashes did. None without a meter."""
    if not found:
        return None
    team, rows = [f['team'] for f in match['fighters']], []
    for i in range(len(team)):
        mine = [u for u in found['uses'] if u['by'] == i]
        to = lambda same: round(sum(d for u in mine for j, d in enumerate(u['dealt']) if (team[j] == team[i]) == same), 1)  # noqa: E731
        out = lambda same: sum((team[j] == team[i]) == same for u in mine for j in u['out'])  # noqa: E731
        rows.append({'finals': len(mine), 'final_dealt': to(False), 'final_partners': to(True), 'final_kos': out(False), 'final_partner_kos': out(True),
                     'final_hit': sorted({j for u in mine for j, d in enumerate(u['dealt']) if d}), **found['meters'][i]})
    return rows


def caused(found, event):
    """Whether a knockout came from a Final Smash."""
    return any(u['by'] == event['killer'] and event['victim'] in u['out'] and u['frame'] < event['frame'] <= u['end'] + FALLS_WITHIN for u in found['uses'])
