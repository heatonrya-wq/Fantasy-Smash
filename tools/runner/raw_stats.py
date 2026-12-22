"""Independent doubles stats from raw .slp bytes, for checking the API's parser.

Shares no code with the parser or slippi-js. Each hit is traced through the replay's
instance IDs, which identify the exact move or item that landed it (Slippi 3.16+).
"""

import json
import struct
import sys
from collections import defaultdict

SD_WINDOW = 600


def read(path, followers=None):
    data = open(path, 'rb').read()
    raw_length = int.from_bytes(data[11:15], 'big') or len(data)
    at, end = 15, min(len(data), 15 + raw_length)
    sizes = {0x35: data[at + 1]}
    table = data[at + 2:at + 1 + data[at + 1]]
    for i in range(0, len(table), 3):
        sizes[table[i]] = struct.unpack('>H', table[i + 1:i + 3])[0]
    start, frames, items, ending = None, defaultdict(dict), defaultdict(list), None
    while at < end:
        kind = data[at]
        if kind not in sizes or at + 1 + sizes[kind] > end:
            break
        event = data[at:at + 1 + sizes[kind]]
        if kind == 0x36:
            start = event
        elif kind == 0x38 and not event[6]:  # post-frame, leaders only
            frame = struct.unpack('>i', event[1:5])[0]
            frames[frame][event[5]] = {
                'hitlag': struct.unpack_from('>f', event, 0x49)[0],
                'attack_y': struct.unpack_from('>f', event, 0x41)[0],
                'action': struct.unpack('>H', event[8:10])[0], 'percent': struct.unpack('>f', event[0x16:0x1A])[0], 'last_by': event[0x20],
                'stocks': event[0x21], 'hit_by': struct.unpack('>H', event[0x51:0x53])[0], 'instance': struct.unpack('>H', event[0x53:0x55])[0],
                'x': struct.unpack('>f', event[0xA:0xE])[0], 'y': struct.unpack('>f', event[0xE:0x12])[0]}
        elif kind == 0x38 and followers is not None:
            # Nana contributes attacks to the leader's port, never extra stocks.
            frame = struct.unpack_from('>i', event, 1)[0]
            followers[frame].append((event[5], struct.unpack_from('>H', event, 0x53)[0],
                                     struct.unpack_from('>H', event, 8)[0]))
        elif kind == 0x3B:
            frame = struct.unpack('>i', event[1:5])[0]
            items[frame].append({'spawn': struct.unpack('>I', event[0x22:0x26])[0], 'type': struct.unpack('>H', event[5:7])[0], 'owner': struct.unpack('>b', event[0x2A:0x2B])[0],
                                 'instance': struct.unpack('>H', event[0x2B:0x2D])[0]})
        elif kind == 0x39:
            ending = event[1]
        at += 1 + sizes[kind]
    return start, frames, items, ending


def analyse(path):
    followers = defaultdict(list)
    start, frames, items, ending = read(path, followers)
    players = [i for i in range(4) if start[5 + 0x60 + 0x24 * i + 1] != 3]
    team = {i: start[5 + 0x60 + 0x24 * i + 9] if start[5 + 8] else i for i in players}
    swings = {}  # instance ID -> the attacker's action
    owner_of = {}  # instance ID -> ('player', port) or ('item', type, owner)
    before, hits, deaths, damage = {}, defaultdict(list), [], []
    for frame in sorted(frames):
        for port, post in frames[frame].items():
            if post['instance']:
                owner_of[post['instance']] = ('player', port)
                swings[post['instance']] = post['action']
        for port, instance, action in followers.get(frame, []):
            if instance:
                owner_of[instance] = ('player', port)
                swings[instance] = action
        for item in items[frame]:
            if item['instance']:
                owner_of[item['instance']] = ('item', item['type'], item['owner'])
        for port in players:
            post, old = frames[frame].get(port), before.get(port)
            if post is None:
                continue
            # A fighter with a Cloaking Device can be launched without taking damage.
            launched = old and post['hit_by'] not in (0, old['hit_by']) and 75 <= post['action'] <= 91
            if old and (post['percent'] > old['percent'] + 0.001 or launched):
                source = owner_of.get(post['hit_by'])
                # Also seen at 24-frame intervals on stage. A new instance
                # or hitlag distinguishes a direct hit from ticking damage.
                tick = abs(post['percent'] - old['percent'] - 1) < 0.01
                pummel = post['action'] in (225, 228)
                lingering = tick and not pummel and post['hit_by'] == old['hit_by'] and not post['hitlag']
                hit = {'frame': frame, 'victim': port, 'amount': max(0, post['percent'] - old['percent']), 'last_by': post['last_by'],
                       'attack_y': post['attack_y'], 'action': post['action'],
                       'lingering': lingering, 'source': source,
                       'swing': bool(source and source[0] == 'player' and 120 <= swings.get(post['hit_by'], 0) <= 143)}
                hits[port].append(hit)
                damage.append(hit)
            if old and post['stocks'] < old['stocks']:
                deaths.append({'frame': frame, 'victim': port, 'action': post['action'], 'hits': hits[port], 'x': post['x'], 'y': post['y'],
                               'last_by': post['last_by'], 'source': owner_of.get(post['hit_by'])})
                hits[port] = []
            before[port] = post
    return {'players': players, 'team': team, 'deaths': deaths, 'damage': damage, 'ending': ending,
            'stocks': {port: post['stocks'] for port, post in before.items()}, 'frames': len(frames)}



def lines(path):
    """Stat lines worked out independently: the instance ID first, then the last-hit-by field."""
    game = analyse(path)
    team = game['team']
    stats = {port: {'kos': 0, 'ko_assists': 0, 'stocks_lost': 0, 'sds': 0, 'team_kills': 0, 'spike_kos': 0, 'item_kos': 0, 'damage_dealt': 0.0,
                    'damage_to_partner': 0.0, 'stocks_remaining': game['stocks'].get(port, 0)} for port in game['players']}

    def attacker(hit):
        source = hit['source']
        port = None if source is None else source[1] if source[0] == 'player' else source[2]
        if hit['lingering']:
            return None
        port = port if port in team else hit['last_by'] if hit['last_by'] in team else None
        return None if port == hit['victim'] else port
    for hit in game['damage']:
        by = attacker(hit)
        if by is not None:
            stats[by]['damage_to_partner' if team[by] == team[hit['victim']] else 'damage_dealt'] += hit['amount']
    for death in game['deaths']:
        victim = death['victim']
        stats[victim]['stocks_lost'] += 1
        credited = [(attacker(hit), hit) for hit in death['hits'] if attacker(hit) is not None]
        # Read the game's KO owner directly at stock loss. Throws can leave
        # this field empty, so check the prior grab's instance in that case.
        killer = death['last_by']
        if killer not in team and credited:
            by, grab = credited[-1]
            action = grab['action']
            if (223 <= action <= 232 or 239 <= action <= 243 or 266 <= action <= 292 or 302 <= action <= 305) and death['frame'] - grab['frame'] <= SD_WINDOW:
                killer = by
        if killer not in team or killer == victim:
            stats[victim]['sds'] += 1
            continue
        if team[killer] == team[victim]:
            stats[killer]['team_kills'] += 1
            continue
        stats[killer]['kos'] += 1
        last = next((hit for by, hit in reversed(credited) if by == killer), None)
        if last and death['action'] == 0 and death['frame'] - last['frame'] <= 60 and last['attack_y'] < 0:
            stats[killer]['spike_kos'] += 1
        source = last and last['source']
        stats[killer]['item_kos'] += bool(source and (source[0] == 'item' and (source[1] < 42 or 160 < source[1] < 208) or last['swing']))
        for helper in {by for by, hit in credited if hit['amount']} - {killer}:
            stats[helper]['ko_assists'] += team[helper] != team[victim]
    return stats


if __name__ == '__main__':
    for path in sys.argv[1:]:
        game = analyse(path)
        print(path, 'ending', game['ending'], 'stocks', game['stocks'])
        for death in game['deaths']:
            print(json.dumps({**death, 'hits': [(h['frame'], round(h['amount'], 1), h['last_by'], h['source']) for h in death['hits'][-3:]]}))
