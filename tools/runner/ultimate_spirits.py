"""Ultimate's spirits: what each one is (ultimate_spirits.json, read from the game's own files) and what a fighter gets.

A fighter's settings hold `spirit`: None or {'id', 'level' 0 to 99, 'supports': up to 58 ids}, and `start_percent`. `stocks` is
set only for a fighter that begins with fewer stocks than the match gives. An id is
the number the game shows in its spirit list, or a weakness of our own (ultimate_weaknesses.json, from 10101). The game has no level 0, so 0 plays as 1.

An effect's `needs` says what it takes to matter in our matches: None (always), an item's number, 'items', 'food', 'hammer',
'transformation', 'assist', 'smash-ball' or 'water', 'final-smash-meter' (only when a match
has `final_smash_meter`), or something our matches never have ('hazard', 'stamina', 'unlisted-item').
"""

import json
from pathlib import Path

from adapter import GameFailed

DATA = json.loads(Path(__file__).with_name('ultimate_spirits.json').read_text(encoding='utf8'))
SPIRITS = {int(number): spirit for number, spirit in DATA['spirits'].items()}
OFFERED = {number for number, spirit in SPIRITS.items() if spirit.get('offered')}  # no two do the same thing; the rest still play
EFFECTS = DATA['effects']
WEAKNESSES = {int(number): weakness for number, weakness in
              json.loads(Path(__file__).with_name('ultimate_weaknesses.json').read_text(encoding='utf8'))['weaknesses'].items()}
# Both together, for what deals and counts traits. SPIRITS and EFFECTS stay the game's own. The kinds of ours are none of the game's.
ALL_TRAITS = {**SPIRITS, **{number: {'name': weakness['name'], 'role': 'support', 'class': 1, 'effect': weakness['key'], 'cost': 0, 'trait': weakness['name']} for number, weakness in WEAKNESSES.items()}}
ALL_EFFECTS = {**EFFECTS, **{weakness['key']: {'kind': number, 'name': weakness['name'], 'needs': weakness.get('needs')} for number, weakness in WEAKNESSES.items()}}
GROWTH = DATA.get('growth')  # how far from the lowest to the highest a stat is at levels 1 to 99
XP_STEP = {1: 1.03, 2: 1.035, 3: 1.04, 4: 1.04}  # by class: how much more XP each level takes than the one before
# The site's numbers of every negative trait the mod can give. The site gives this PC no match with another one. The first six are
# effects of the game (WEAK), and a battle has shown the others.
NEGATIVES = [*range(10001, 10007), 10011, *(number for number, weakness in WEAKNESSES.items() if weakness['final'])]
MAX_SUPPORTS = 58  # a fighter has 59 places for effects and the primary's takes one. A season's own limit is in the API
MAX_SAME = 5  # the game counts the same effect up to five times
MAX_BROUGHT = 3  # supports that bring an item: one in the fifth place brought none (December 23, 2026)
# A spirit's type is 1 attack, 2 shield, 3 grab in the menus and the site, but a battle counts 1 attack, 2 grab, 3 shield. The game
# turns one into the other as it fills a fighter's block (0x17889f4). Without that, who beats whom is the wrong way round.
BATTLE_TYPE = (0, 1, 3, 2)
WEAK = {f'personal_{what}_down' for what in ('jump', 'speed', 'weight', 'fire_resist', 'water_resist', 'thunder_resist')}
NEVER = {'hazard', 'stamina', 'unlisted-item', 'nothing'}  # nothing: seen to do nothing in our matches


def works(spirit_id, meter=False):
    """Whether the spirit's effect can do anything in our matches. meter: in one with the Final Smash Meter. A primary's attack, defense and type always count."""
    effect = EFFECTS[SPIRITS[spirit_id]['effect']]
    return effect['kind'] != 0 and effect['needs'] not in NEVER and (meter or effect['needs'] != 'final-smash-meter')


def stats(spirit_id, level):
    """(attack, defense) of a primary spirit at a level."""
    spirit, level = SPIRITS[spirit_id], min(max(level, 1), 99)
    share = GROWTH[level - 1] if GROWTH else (level - 1) / 98
    return tuple(int(low + (high - low) * share) for low, high in (spirit['attack'], spirit['defense']))


def xp_needed(spirit_id, level):
    """The XP a primary spirit has gathered in all when it reaches a level, from 0 at level 1 to its `xp` at 99, as the game counts."""
    spirit, level = SPIRITS[spirit_id], min(max(level, 1), 99)
    step = XP_STEP[spirit['class']]
    return round(spirit['xp'] * (step ** (level - 1) - 1) / (step ** 98 - 1))


def problems(settings):
    """What is wrong with the spirits asked for. The item a spirit brings has to be in the season: `season_items`, or without it the match's own `items`."""
    season = settings.get('season_items')
    wrong, listed = [], set((settings.get('items') if season is None else season) or [])
    for i, fighter in enumerate(settings['fighters']):
        who, spirit = f'fighter {i + 1}', fighter.get('spirit')
        if not 0 <= (fighter.get('start_percent') or 0) <= 300:
            wrong.append(f'{who} starts with 0 to 300 percent')
        if fighter.get('stocks') is not None and not 1 <= fighter['stocks'] <= (settings.get('stocks') or 0):
            wrong.append(f"{who} begins with 1 stock up to the match's own number")
        if not spirit:
            continue
        everything = spirit.get('supports') or []
        supports, ours = game_supports(spirit), weaknesses(fighter)
        if SPIRITS.get(spirit['id'], {}).get('role') != 'primary':
            wrong.append(f"{who}: {spirit['id']} is no primary spirit")
            continue
        if not 0 <= spirit['level'] <= 99:
            wrong.append(f'{who}: a spirit is level 0 to 99')
        if len(everything) > MAX_SUPPORTS:
            wrong.append(f'{who}: a fighter holds up to {MAX_SUPPORTS} support spirits')
        if len(ours) != len(set(ours)):
            wrong.append(f'{who}: the same weakness twice')
        for number in supports:
            if SPIRITS.get(number, {}).get('role') != 'support' and not hurts(number):
                wrong.append(f'{who}: {number} is no support spirit')
        if sum(number in SPIRITS and brings(number) for number in supports) > MAX_BROUGHT:
            wrong.append(f'{who}: up to {MAX_BROUGHT} support spirits can bring an item')
        kinds = [kind for kind in (EFFECTS[SPIRITS[number]['effect']]['kind'] for number in [spirit['id'], *supports] if number in SPIRITS) if kind]
        if any(kinds.count(kind) > MAX_SAME for kind in kinds):
            wrong.append(f'{who}: the same effect counts up to {MAX_SAME} times')
        for number in [spirit['id'], *supports]:
            effect = EFFECTS.get(SPIRITS.get(number, {}).get('effect'), {})
            if isinstance(effect.get('needs'), int) and effect['needs'] not in listed:
                wrong.append(f"{who}: {SPIRITS[number]['name']} brings an item that is not on the list")
    return wrong


def weaknesses(fighter):
    """The weaknesses of our own a fighter has."""
    return [number for number in (fighter.get('spirit') or {}).get('supports') or [] if number in WEAKNESSES]


def game_supports(spirit):
    """The supports the game itself knows."""
    return [number for number in (spirit or {}).get('supports') or [] if number not in WEAKNESSES]


def hurts(spirit_id):
    """Whether the spirit's effect is a weakness. Only primaries have one, but as an effect it can go in any place: a negative trait."""
    return SPIRITS.get(spirit_id, {}).get('effect') in WEAK


def brings(spirit_id):
    """Whether the spirit brings an item of its own."""
    return isinstance(EFFECTS[SPIRITS[spirit_id]['effect']]['needs'], int)


def held(fighter):
    """What the plugin is told for a fighter: attack, defense, type and the effects (0 for none), or None."""
    spirit = fighter.get('spirit')
    if not spirit:
        return None
    ids = [spirit['id'], *sorted(game_supports(spirit), key=lambda number: not brings(number))]  # the order changes nothing else
    return [*stats(spirit['id'], spirit['level']), BATTLE_TYPE[SPIRITS[spirit['id']]['type']], *[EFFECTS[SPIRITS[number]['effect']]['kind'] for number in ids]]


def gifts(fighter):
    """The items the fighter's spirits give it. Only its own team may pick them up."""
    spirit = fighter.get('spirit') or {}
    effects = [EFFECTS[SPIRITS[number]['effect']] for number in [spirit['id'], *game_supports(spirit)]] if spirit else []
    return [effect['needs'] for effect in effects if isinstance(effect['needs'], int)]


def our_commands(fighter, seed):
    """What the plugin is told of a fighter's weaknesses of our own."""
    out = []
    for number in weaknesses(fighter):
        weakness = WEAKNESSES[number]
        out += [('rate', name, factor) for name, factor in weakness.get('rates', {}).items()]
        out += [('weak', *[seed if word == 'seed' else word for word in words]) for words in weakness.get('does', [])]
    return out


def our_state(fighter):
    """How the plugin says the same back: how many strengths it worked in, and what else it does."""
    told = our_commands(fighter, 0)
    return [sum(verb == 'rate' for verb, *_ in told), sorted({words[0] for verb, *words in told if verb == 'weak'})]


def send(link, port, fighter, seed=0):
    if fighter.get('spirit'):
        link.send('spirit', port, *held(fighter))
    for verb, *words in our_commands(fighter, seed):
        link.send(verb, port, *words)
    for item in gifts(fighter):
        link.send('gift', port, item)
    if fighter.get('stocks'):
        link.send('stocks', port, fighter['stocks'])
    if fighter.get('start_percent'):
        link.send('start', port, fighter['start_percent'])


def wrong_beginning(fighter, percent):
    """What is wrong with a fighter's percent on the frame the battle begins, or None. Some spirits start their fighter at 30%,
    which comes on top of its own."""
    spirit, own = fighter.get('spirit') or {}, fighter.get('start_percent') or 0
    names = [EFFECTS[SPIRITS[number]['effect']]['name'] or '' for number in [spirit['id'], *game_supports(spirit)]] if spirit else []
    hurt = sum(name.startswith('Trade-Off') for name in names)
    if any(abs(percent - own - 30 * n) < 0.2 for n in range(hurt + 1)):
        return None
    return f'begins at {percent:g}%, asked {own}%' + (' and 30% from a trait' if hurt else '')


def mismatch(fighter, row):
    """Compares what the game says a fighter holds ([entry, attack, defense, type, amiibo, [effects]]) with what was asked."""
    want = held(fighter)
    if want is None:
        return f'has spirits {row[1:]}' if row and any(row[1:]) else None
    if not row:
        return "the game didn't say what spirits it holds"
    attack, defense, kind, amiibo, effects = row[1:6]
    if amiibo or [attack, defense, kind] != want[:3] or sorted(effects) != sorted(k for k in want[3:] if k):
        return f'asked spirits {want}, the game has {row[1:]}'
    return None


def weak_mismatch(fighter, row):
    """Compares the weaknesses the plugin says a fighter has ([entry, strengths, [what else]]) with what was asked. A plugin
    from before them says nothing."""
    want = our_state(fighter)
    got = [row[1], sorted(row[2])] if row else [0, []]
    return None if got == want else f'asked weaknesses {weaknesses(fighter)} {want}, the game has {got}'


def types_turned(settings, read):
    """Whether a match was played with who beats whom the wrong way round: until December 23, 2026 fighters got the menus' numbers."""
    for fighter, got in zip(settings['fighters'], (read or {}).get('fighters') or []):
        kind = SPIRITS[fighter['spirit']['id']]['type'] if fighter.get('spirit') else 0
        if kind != BATTLE_TYPE[kind]:
            return bool(got.get('spirits')) and got['spirits'][3] == kind
    return False


def check(settings):
    wrong = problems(settings)
    if wrong:
        raise GameFailed('; '.join(wrong))
