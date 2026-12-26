"""Sets up an Ultimate battle through the plugin (ultimate/plugin): two to eight CPUs, their fighters, levels and teams.

The path, found live on 13.0.5 (December 21, 2026; docs/multi-game-plan.md, G.5):
- From the title, A goes Smash, the rules (the save's last ruleset, which ultimate_rules.py writes), stage select and character select.
- The character select's player cards are long-lived objects (CharaSelect+0x250: eight {vtable, card} pairs). Each card
  keeps its player from +0x1f0: port, 3, kind (0 human, 1 CPU, 3 none), 0 or 1, the chosen and the decided ui_chara
  hashes (+0x200, +0x208), costume (+0x210) and CPU level (+0x211). The character select builds its cards from them each
  time it opens, so the runner writes the Random CPUs there, goes back to stage select (the Back button in the corner
  the cursor is pushed into) and comes back.
- Random picks each fighter when the battle starts (0x1a0d540); the plugin swaps in the fighter asked for (`force`)
  and its CPU level (`level`) in the game's player record, which the cards are built from.
- A Mii fighter is one saved in the save (save_data/mii/mii_<n>.bin). A card keeps a copy of its record at +0x228
  (ID, name, Mii, ...); without one the battle never finishes loading. The runner reads the record from the save
  file and the plugin copies it into the forced record (+0x38, the card's +0x228).
- Stage: the menus pick Random, and the plugin (`stage`) swaps in the stage asked for as the game loads it.
- Handicap: Ultimate's own only gives starting damage, so the league's steps scale knockback as Melee's do (`knockback`).
- Costumes: each team's fighters wear red or blue (ultimate_costumes.py); named Mii builds keep their own.
- Team-only items: the plugin holds each port's team (`team`) and each owned item's team (`owner`), and reports what it
  holds as the battle loads.
- Teams' own Pokémon and Assist Trophies: `summon` lists each team's and the unowned ones (plugin/src/summons.rs).
- Spirits and a starting percent: the plugin gives each fighter its own (ultimate_spirits.py, plugin/src/spirits.rs).
- Team battle: the banner at the top toggles it; the default teams are red for P1 and P2, blue for P3 and P4, which is
  the runner's order (fighter i is on team i // 2). With six or eight, the runner writes each card's team too. One against
  one is no team battle: the plugin and the trace already know whose side each fighter is on.
"""

import json
import random
import struct
import time
import zlib
from pathlib import Path

import stage_songs
import ultimate_catalog as catalog
import ultimate_eden
import ultimate_link as ul
import ultimate_songs
import ultimate_spirits
from adapter import GameFailed
from ultimate_costumes import costume
from match_codes import knockback_ratios
from ultimate_trace import COSTUME

RANDOM = 'ui_chara_random'
NO_FIGHTER = 0xC1FFFF0000000000
KEY_MASK = 0xFFFFFF0000000000
CARD = 0x1F0  # the player data in a card
CSS_CARDS = 0x250
CSS_PLAYERS = 0x160
CSS_TEAMS = 0x169

# Fighter kind -> the ui_chara name the character select uses.
UI_CHARA = {
    0x00: 'mario', 0x01: 'donkey', 0x02: 'link', 0x03: 'samus', 0x04: 'samusd', 0x05: 'yoshi', 0x06: 'kirby', 0x07: 'fox',
    0x08: 'pikachu', 0x09: 'luigi', 0x0A: 'ness', 0x0B: 'captain', 0x0C: 'purin', 0x0D: 'peach', 0x0E: 'daisy',
    0x0F: 'koopa', 0x10: 'sheik', 0x11: 'zelda', 0x12: 'mariod', 0x13: 'pichu', 0x14: 'falco', 0x15: 'marth',
    0x16: 'lucina', 0x17: 'younglink', 0x18: 'ganon', 0x19: 'mewtwo', 0x1A: 'roy', 0x1B: 'chrom', 0x1C: 'gamewatch',
    0x1D: 'metaknight', 0x1E: 'pit', 0x1F: 'pitb', 0x20: 'szerosuit', 0x21: 'wario', 0x22: 'snake', 0x23: 'ike',
    0x24: 'pzenigame', 0x25: 'pfushigisou', 0x26: 'plizardon', 0x27: 'diddy', 0x28: 'lucas', 0x29: 'sonic',
    0x2A: 'dedede', 0x2B: 'pikmin', 0x2C: 'lucario', 0x2D: 'robot', 0x2E: 'toonlink', 0x2F: 'wolf', 0x30: 'murabito',
    0x31: 'rockman', 0x32: 'wiifit', 0x33: 'rosetta', 0x34: 'littlemac', 0x35: 'gekkouga', 0x36: 'palutena',
    0x37: 'pacman', 0x38: 'reflet', 0x39: 'shulk', 0x3A: 'koopajr', 0x3B: 'duckhunt', 0x3C: 'ryu', 0x3D: 'ken',
    0x3E: 'cloud', 0x3F: 'kamui', 0x40: 'bayonetta', 0x41: 'inkling', 0x42: 'ridley', 0x43: 'simon', 0x44: 'richter',
    0x45: 'krool', 0x46: 'shizue', 0x47: 'gaogaen', 0x48: 'miifighter', 0x49: 'miiswordsman', 0x4A: 'miigunner',
    0x4B: 'ice_climber', 0x51: 'packun', 0x52: 'jack', 0x53: 'brave', 0x54: 'buddy', 0x55: 'dolly', 0x56: 'master',
    0x57: 'tantan', 0x58: 'pickel', 0x59: 'edge', 0x5A: 'eflame_first', 0x5B: 'elight_first', 0x5C: 'demon',
    0x5D: 'trail',
}
POKEMON = {0x24, 0x25, 0x26}  # forced as the Pokémon itself (works: Squirtle came out as Squirtle)
# Pyra and Mythra share one character select entry, and Y on the card picks who starts. Their keys are the ones the game
# itself writes on the card (read on December 21, 2026; the names behind them are not eflame_first or elight_first, which
# give a Mario). Both the card's fighter and the chosen fighter are set to the key.
SHARED_ENTRY = {0x5A: 0xC10073143829F67E, 0x5B: 0xC1007414C6FC852A}
# A mii_<n>.bin file keeps its Mii fighter at MII_RECORD: the MII_LEN bytes a card copies, then the class's ui_chara key.
MII_RECORD, MII_LEN = 0x110, 0x90


def hash40(text):
    return (len(text) << 32) | zlib.crc32(text.encode())


def chara_hash(kind):
    if kind in SHARED_ENTRY:
        return SHARED_ENTRY[kind]
    if kind not in UI_CHARA:
        raise GameFailed(f'Ultimate fighter {kind} has no character select entry')
    return hash40('ui_chara_' + UI_CHARA[kind])


def mii_folder(eden=ultimate_eden.EDEN):
    """League Miis brought from another PC (ultimate_pc.load_miis), one record a file."""
    return Path(eden).parent / 'miis'


def mii_name(record):
    return record[8:0x1E].decode('utf-16-le', 'replace').split('\0')[0]


def mii_records(eden=ultimate_eden.EDEN):
    """(name, class kind) -> record bytes, for every Mii fighter in the runner's saves, else brought from another PC."""
    classes = {hash40('ui_chara_' + UI_CHARA[kind]): kind for kind in (catalog.MII_BRAWLER, catalog.MII_SWORDFIGHTER, catalog.MII_GUNNER)}
    records = {}
    for fighter_id, build in catalog.MII_BUILDS.items():
        path = mii_folder(eden) / f'{fighter_id}.mii'
        if path.is_file():
            records[(build['name'], build['kind'])] = path.read_bytes()
    for path in Path(ultimate_eden.user(eden), 'nand', 'user', 'save').glob(f'*/*/{ultimate_eden.TITLE}/save_data/mii/mii_*.bin'):
        data = path.read_bytes()
        if len(data) < MII_RECORD + MII_LEN + 8:
            continue
        record = data[MII_RECORD:MII_RECORD + MII_LEN]
        kind = classes.get(u64(data, MII_RECORD + MII_LEN) & ~KEY_MASK)
        name = mii_name(record)
        if kind is not None and name:
            records[(name, kind)] = record
    return records


def mii_record(fighter_id, records):
    """The saved Mii fighter that plays a league Mii build."""
    build = catalog.MII_BUILDS[fighter_id]
    record = records.get((build['name'], build['kind']))
    if record is None:
        raise GameFailed(f"The Ultimate save has no {UI_CHARA[build['kind']]} Mii fighter named {build['name']} "
                         f"for {catalog.FIGHTERS[fighter_id]} (tools/runner/README.md, Ultimate Mii fighters; ultimate_pc.py brings them from another PC)")
    return record


def wait_scene(link, names, alive, seconds, press=None, every=0.7):
    """Waits for one of the scenes, pressing `press` every `every` seconds meanwhile. Returns the scene.
    On a busy PC the game or the runner falls behind (December 23, 2026: 13 presses in a minute instead of 80). Time in which
    the last press is unanswered, or the runner itself stood still, doesn't count, up to twice the wait."""
    began = looked = time.monotonic()
    used, sent, open_press = 0.0, 0.0, None
    pressed, waiting = 0.0, None
    while used < seconds and looked - began < 2 * seconds:
        if not alive():
            raise GameFailed('Eden closed during match setup')
        for event in link.poll():
            if event.get('t') == 'waited' and event.get('id') == waiting:
                pressed = 0.0
            if event.get('t') == 'ack' and event.get('id') == open_press:
                open_press = None
            if event.get('t') == 'scene' and event.get('to') in names:
                return event['to']
        if press is not None and time.monotonic() - pressed >= every:
            command = link.press(press, 3)
            pressed = time.monotonic()
            if open_press is None:
                open_press, sent = command, pressed
            if FAST:
                waiting, pressed = link.send('wait', round(every * 60)), pressed + 5
        time.sleep(0.02 if FAST else 0.1)
        now = time.monotonic()
        if open_press is None or now - sent < 1:
            used += min(now - looked, 0.5)
        looked = now
    raise GameFailed(f'Ultimate never reached {" or ".join(names)}')


def u64(data, offset):
    return struct.unpack_from('<Q', data, offset)[0]


def cards(link, seconds=20):
    """The eight player cards' addresses. The table fills in while the screen opens, so it waits a moment for it."""
    if link.css is None:
        raise GameFailed('The character select is not open, so its cards cannot be read')
    deadline = time.monotonic() + seconds
    while True:
        table = link.peek(link.css + CSS_CARDS, 8)
        pairs = link.peek(u64(table, 0), 0x80) if table and u64(table, 0) > 0x10000 else None
        found = [u64(pairs, i * 16 + 8) for i in range(8)] if pairs and len(pairs) == 0x80 else []
        if found and min(found) > 0x10000:
            return found
        if time.monotonic() > deadline:
            raise GameFailed("The character select's cards could not be read")
        time.sleep(0.1)


def write_cards(link, levels, teams=None):
    """A Random CPU for each of these levels, port by port, on these teams (None leaves the teams to the game)."""
    random = struct.pack('<Q', 0xC100000000000000 | hash40(RANDOM))
    for port, (card, level) in enumerate(zip(cards(link), levels), 1):
        link.poke(card + CARD, struct.pack('<III', port, 3, 1))  # port, 3, CPU; the team word after is the game's
        link.poke(card + CARD + 0x10, random * 2)
        link.poke(card + 0x210, bytes([0, level]))
        if teams:
            link.poke(card + CARD + 0x0C, struct.pack('<I', teams[port - 1]))
    link.poke(link.css + CSS_PLAYERS, struct.pack('<I', len(levels)))  # kept when the character select closes


# The game's own records of the players, both kept from one visit to the next: (player 1's, bytes from one to the next).
# Each is as on a card from CARD on. Opening the character select fills the cards from them, and a Mii fighter, Pyra or
# Mythra stays in them after a battle whatever a card says after that (read and tried on December 23, 2026).
RECORDS = (('t+5308798', 0x1C8), ('t+5309638', 0x240))
NOBODY = 0xC1FFFF0000000000


def write_records(link, levels, teams):
    """The same as write_cards, before the character select opens: it then picks the forced fighters on that visit.
    Returns whether the records were where they should be; nothing is written otherwise."""
    random, places = 0xC100000000000000 | hash40(RANDOM), []
    for base, step in RECORDS:
        for port in range(8):
            at = f't+{int(base[2:], 16) + port * step:x}'
            # The second is still empty (-1) before the first visit of a launch.
            if port in (0, 7) and link.peek(at, 4) not in (struct.pack('<I', port + 1), *([b'\xff' * 4] if base == RECORDS[1][0] else [])):
                return False
            places.append((port, at))
    for port, at in places:
        if port < len(levels):
            link.poke(at, struct.pack('<4I2Q2B', port + 1, 3, 1, teams[port] if teams else 0, random, random, 0, levels[port]))
        else:
            link.poke(at, struct.pack('<3I', port + 1, 0, 3))
            link.poke(f't+{int(at[2:], 16) + 0x10:x}', struct.pack('<2Q', NOBODY, NOBODY))
    return True


def card_problems(link, settings, order, miis):
    """What the cards hold that the match didn't ask for: each port's fighter, and a Mii build's saved Mii fighter."""
    found, every = [], cards(link)
    for fighter, port in zip(settings['fighters'], order):
        data = link.peek(every[port] + CARD, 0x3C) or bytes(0x3C)
        if u64(data, 0x18) & ~KEY_MASK != chara_hash(catalog.fighter_kind(fighter['character'])) & ~KEY_MASK:
            found.append(f"P{port + 1} is not {catalog.FIGHTERS[fighter['character']]}")
        elif fighter['character'] in miis and data[0x38:0x3C] != miis[fighter['character']][:4]:
            found.append(f"P{port + 1} is not the saved {catalog.MII_BUILDS[fighter['character']]['name']}")
    return found


# How strong a CPU of level 1 to 9 is in a battle, 0 to 100 (read from battles, December 23, 2026)
STRENGTHS = (0, 15, 21, 31, 42, 48, 60, 75, 100)


def check_levels(link, levels):
    """Each card's CPU level, which the character select builds from the game's player records. A CPU the saved ruleset
    brings (P2) keeps level 3 whatever its card says, so the plugin sets the level in the record (`level`)."""
    for port, (card, level) in enumerate(zip(cards(link), levels)):
        got = (link.peek(card + 0x211, 1) or b'\0')[0]
        if got != level:
            raise GameFailed(f'P{port + 1} CPU level is {got}, asked {level}')


def knockback_taken(fighters):
    """What each fighter's knockback taken is multiplied by for its handicap and its opponents', on Melee's handicap table
    with 5 as neutral. It is all put on the fighter being hit, so projectiles and items count too. Opponents with different
    handicaps count as their average. `launched` is how much further, in percent, a fighter gave up to be launched."""
    neutral = knockback_ratios(5)
    dealt = [knockback_ratios(f.get('handicap', 5))[0] / neutral[0] for f in fighters]
    taken = [knockback_ratios(f.get('handicap', 5))[1] / neutral[1] for f in fighters]
    ratios = []
    for i, fighter in enumerate(fighters):
        against = [dealt[j] for j, other in enumerate(fighters) if other['team'] != fighter['team']]
        ratios.append(taken[i] * (sum(against) / len(against) if against else 1) * (1 + (fighter.get('launched') or 0) / 100))
    return ratios


ASSISTS = sorted(int(number) for number, one in json.loads(Path(__file__).with_name('ultimate_summons.json').read_text(encoding='utf8')).items()
                 if number != '_' and one['kind'] == 'assist')


def owners(settings):
    """item kind -> the only team that can use it. A team whose list of Pokémon or Assist Trophies is empty (the control of the trait tests)
    gets none: the balls or trophies belong to the other team, so its fighters can't pick one up, and CPUs don't go for one."""
    out = {str(item): team for item, team in (settings.get('item_owners') or {}).items()}
    for kind, balls in (('assist', (0,)), ('pokemon', (6, 7))):
        picks = {int(team): numbers for team, numbers in ((settings.get('summons') or {}).get(kind) or {}).items()}
        for team, numbers in picks.items():
            if not numbers and picks.get(1 - team):
                out.update({str(ball): 1 - team for ball in balls})
    return out


def summon_lists(settings):
    """'assist' and 'pokemon' -> team 0's, team 1's and the unowned item kinds, for the kinds the match gives teams."""
    spare = settings.get('summons_spare') or {}
    lists = {}
    for kind, picks in (settings.get('summons') or {}).items():
        picks = {int(team): numbers for team, numbers in picks.items()}
        lists[kind] = [sorted(numbers or []) for numbers in (picks.get(0), picks.get(1), spare.get(kind))]
    items = settings.get('items') or []
    if 'assist' not in lists and 0 in items and not all(catalog.can_come(number, items) for number in catalog.BRINGS):
        # Nobody owns any here, but some would leave items off the list. The mod draws from a list for each team, so each gets half of the rest.
        fine = [number for number in ASSISTS if catalog.can_come(number, items)]
        random.Random(settings.get('seed') or 0).shuffle(fine)
        lists['assist'] = [sorted(fine[::2]), sorted(fine[1::2]), []]
    return lists


def card_teams(link, count=4):
    """Each of the first `count` ports' team in team battle (0 red, 1 blue), as the character select shows them."""
    found = [link.peek(card + CARD + 0x0C, 4) for card in cards(link)[:count]]
    if None in found:  # no answer in time on a full PC (December 23, 2026): a fresh start, not the end of the program
        raise GameFailed('Ultimate did not answer while its cards were read')
    return [struct.unpack('<I', team)[0] for team in found]


KEPT = 1  # P2's port index: the character select brings this CPU back from the game's own record, whatever its card says


def stays(fighter):
    """Whether this fighter stays on its card after a battle. The others are a Random card's pick and leave it Random."""
    return fighter['character'] in SHARED_ENTRY or fighter['character'] in catalog.MII_BUILDS


def ports_for(settings, teams, more=False):
    """order[i]: the port index (from 0) fighter i plays from, so each fighter's team matches its card's color. When more
    matches follow in this launch, P2 is a fighter that leaves its card, if its team has one: the next match's P2 could not
    come otherwise (seen December 23, 2026)."""
    free = {team: [port for port, t in enumerate(teams) if t == team] for team in (0, 1)}
    order = []
    for fighter in settings['fighters']:
        if not free.get(fighter['team']):
            raise GameFailed(f'Ultimate teams on the cards are {teams}; the match needs ' + str([f['team'] for f in settings['fighters']]))
        order.append(free[fighter['team']].pop(0))
    fighters = settings['fighters']
    if more and KEPT in order and stays(fighters[order.index(KEPT)]):
        i = order.index(KEPT)
        for j, other in enumerate(fighters):
            if other['team'] == fighters[i]['team'] and not stays(other):
                order[i], order[j] = order[j], order[i]
                break
    return order


FAST = False  # menus timed by the game's frames, and the fighters picked on the first visit. Off until tested


def pause(link, seconds, held=0):
    """Lets the menus go on for this long at normal speed, after `held` frames of a stick or button sent just before."""
    if FAST:
        link.frames(round(seconds * 60))
    else:
        time.sleep(held / 60 + seconds)


def home(link):
    """Pushes the cursor into the top left corner (the Back button)."""
    link.stick(-1, 1, 150)
    pause(link, 0.4, 150)


def team_battle(link, on=True):
    """Turns team battle on or off with the banner at the top, if it isn't already. The screen ignores presses during its opening."""
    for _ in range(6):  # three were not enough on a full processor (December 24, 2026)
        flag = link.peek(link.css + CSS_TEAMS, 1)
        if flag is None:
            raise GameFailed('Could not read the character select')
        if bool(flag[0]) == on:
            return
        pause(link, 1.5)
        home(link)
        link.stick(1, 0, 38)
        pause(link, 0.6, 38)
        link.press(ul.A, 3)
        pause(link, 2.5)
    if bool(link.peek(link.css + CSS_TEAMS, 1)[0]) != on:
        raise GameFailed(f"Team battle did not turn {'on' if on else 'off'}")


SAME_STAGE = 'the menus drew the stage asked for'


def same_stage(link, settings):
    """Whether the menus' Random stage came out as the very stage the match asks for. The game then skips the step in which the
    plugin sets the song, and plays one of its own choice (seen December 23, 2026: 1 battle in 77)."""
    drawn = next((event['had'] for event in reversed(link.events) if event.get('t') == 'stage' and event.get('at') == 'preload'), None)
    return settings.get('stage') is not None and drawn == catalog.STAGE_IDS[settings['stage']]


def to_cards(link, alive, seconds, ready):
    """From the stage select through Random stage to the character select. ready: done in between. Returns whether there was time for
    it: a press that came late can open the character select first, and waiting for that screen again would never end (December 24, 2026)."""
    pause(link, 1.5)
    if link.scene != 'CharaSelectScene':
        ready()
    if link.scene == 'CharaSelectScene':
        return False
    wait_scene(link, ('CharaSelectScene',), alive, seconds, press=ul.A, every=1.5)  # Random stage
    return True


def back_and_return(link, alive, ready=lambda: None):
    """Back to stage select through the Back button, then Random stage back to the character select. ready: done in between."""
    for tries in range(3):  # the screen can miss a press on a busy PC (December 24, 2026)
        home(link)
        link.press(ul.A, 3)
        try:
            wait_scene(link, ('StageSelectScene',), alive, 15)
            break
        except GameFailed:
            if tries == 2 or not alive():
                raise
    to_cards(link, alive, 30, ready)
    find_css(link)


def find_css(link, seconds=60):
    """The plugin reports the character select's address once per visit, when it first checks who is ready. The first screen after a
    day without the game took more than 20 seconds to get there (December 26, 2026)."""
    deadline = time.monotonic() + seconds
    while link.css is None and time.monotonic() < deadline:
        link.poll()
        time.sleep(0.1)
    if link.css is None:
        raise GameFailed('The plugin never saw the character select')


def start(link, settings, alive, seconds, frame=None, more=False):
    """Boot, or the last match's results, to a running battle. Returns what the game reports using (for the trace's start
    record). more: other matches follow in this launch."""
    miis, playing = {}, len(settings['fighters'])
    alone, sides = playing == 2, [fighter['team'] for fighter in settings['fighters']]
    wanted = sides if playing > 4 else None
    if any(fighter['character'] in catalog.MII_BUILDS for fighter in settings['fighters']):
        records = mii_records()
        miis = {f['character']: mii_record(f['character'], records) for f in settings['fighters'] if f['character'] in catalog.MII_BUILDS}
    end = time.monotonic() + seconds
    left = lambda: max(5, end - time.monotonic())  # noqa: E731
    known = FAST and (alone or bool(wanted))  # which port gets which team, before the cards are there
    seats = lambda: sides if alone else card_teams(link, playing)  # noqa: E731 - alone, the cards show no team
    levels, order, primed = [0] * playing, None, False

    def tell():
        """Everything the plugin has to know about this match."""
        for fighter, port in zip(settings['fighters'], order):
            levels[port] = fighter['level']
            key = format(chara_hash(catalog.fighter_kind(fighter['character'])), 'x')
            card = [key] if fighter['character'] in SHARED_ENTRY else []
            if fighter['character'] in miis:
                card = [key, miis[fighter['character']].hex()]
            link.send('force', port + 1, key, costume(fighter), *card)
            link.send('level', port + 1, fighter['level'])
            link.send('team', port + 1, fighter['team'])
            ultimate_spirits.send(link, port + 1, fighter, settings.get('seed') or 0)
        for item, team in owners(settings).items():
            link.send('owner', item, team)
        for kind, lists in summon_lists(settings).items():
            for name, numbers in zip(('0', '1', 'spare'), lists):
                link.send('summon', kind, name, *numbers)
        for ratio, port in zip(knockback_taken(settings['fighters']), order):
            link.send('knockback', port + 1, f'{ratio:.4f}')
        if settings.get('stage') is not None:
            link.send('stage', catalog.STAGE_IDS[settings['stage']])
            # The menus draw a song for the stage they picked at random, so the runner always says which of this stage's to play.
            link.send('song', format(stage_songs.pick(ultimate_songs.SONGS[settings['stage']], settings), 'x'))

    def ready():
        """On the stage select, before the character select opens."""
        nonlocal primed
        primed = known and write_records(link, levels, wanted)

    link.send('unforce')
    if known:
        order = ports_for(settings, sides, more)
        tell()
    else:
        # Until the seats are known every card is a Mario: a Random card that lands on a Mii takes the Mii as the card's own
        # fighter too and stays it, so later passes would never pick again for that card (seen December 21, 2026).
        for port in range(1, playing + 1):
            link.send('force', port, format(hash40('ui_chara_mario'), 'x'), 0)
    if link.scene == 'CharaSelectScene':  # already here: out and in again, so the cards let go of what they had
        find_css(link)
        back_and_return(link, alive, ready)
    elif (link.scene if link.scene == 'StageSelectScene' else wait_scene(link, ('StageSelectScene', 'CharaSelectScene'), alive, left(), press=ul.A)) == 'StageSelectScene':
        primed = to_cards(link, alive, left(), ready) and primed
    find_css(link)
    if not known:
        write_cards(link, [fighter['level'] for fighter in settings['fighters']], wanted)
        back_and_return(link, alive)  # the CPU cards
        team_battle(link, not alone)
        order = ports_for(settings, seats(), more)
        tell()
    wrong, link.trips = None, 0
    for attempt in range(4 if primed else 3):
        before = wrong
        if attempt or not primed:
            write_cards(link, levels, wanted)
            back_and_return(link, alive, ready)  # the cards pick their (forced) fighters as the character select opens
            link.trips += 1
        team_battle(link, not alone)
        wrong = card_problems(link, settings, order, miis)
        if known and order != ports_for(settings, seats(), more):
            wrong.append('teams')
        if same_stage(link, settings):  # another pass draws another stage
            wrong.append(SAME_STAGE)
        if not wrong or attempt and wrong == before:  # the same cards wrong twice: another pass costs 12 seconds and changes nothing
            break
    wrong = [problem for problem in wrong if problem != SAME_STAGE]  # drawn again and again: only the song can be wrong
    if wrong:
        raise GameFailed('Ultimate cards are wrong: ' + '; '.join(wrong))
    check_levels(link, levels)
    teams = seats()
    if order != ports_for(settings, teams, more):
        raise GameFailed('Ultimate changed the teams on the cards')
    if frame:  # a stream needs a moment to get hold of the game, so before it leaves the menus
        frame.near()
    pause(link, 2)
    wait_scene(link, ('IngameCallSequenceScene', 'MeleeScene'), alive, 60, press=ul.PLUS)
    if frame:  # in the picture from the versus screen on, so the countdown is seen
        frame.show()
    return read_start(link, alive, order, teams)


SETTLED = 10  # frames: a fighter that has just loaded shows its first costume for one, whatever it wears


def read_start(link, alive, order, teams, seconds=90):  # a busy PC took over 30 to get past the versus screen
    """The battle a moment after every fighter has loaded, still in the countdown, in the settings' fighter order. order[i] is fighter i's entry.
    Teams are the card colors at the last look before the start: in battle, TeamModule gives each fighter its own
    number when Team Attack is on."""
    end = time.monotonic() + seconds
    last = lambda what: next((event for event in reversed(link.events) if event.get('t') == what), {})  # noqa: E731
    held, picks, spirits, loaded = last('owners'), last('summons'), {}, None
    weak = {}
    while time.monotonic() < end and alive():
        for event in link.poll():
            if event.get('t') == 'owners':
                held = event
            if event.get('t') == 'summons':
                picks = event
            if event.get('t') == 'spirits':
                spirits = {row[0]: row for row in event['fighters']}
            elif event.get('t') == 'weak set':
                weak = {row[0]: row for row in event['fighters']}
            if event.get('t') == 'f' and all(row[1] >= 0 for row in event['p']):
                loaded = event['n'] if loaded is None else loaded
                if event['n'] < loaded + SETTLED:
                    continue
                rows = {row[0]: row for row in event['p']}
                stage = catalog.STAGE_IDS.index(event['stage']) if event['stage'] in catalog.STAGE_IDS else -1
                return {'stage': stage, 'order': order, 'stocks': max(row[3] for row in event['p']),
                        'itemOwners': {str(item): team for item, team in held.get('owners', [])},
                        'summons': {kind: picks[kind] for kind in ('assist', 'pokemon') if any(picks.get(kind) or [])},
                        'fighters': [{'character': rows[entry][1], 'stocks': rows[entry][3], 'cpu': bool(rows[entry][8]), 'team': teams[entry],
                                      'spirits': spirits.get(entry), 'weak': weak.get(entry), 'costume': rows[entry][COSTUME], 'itemTeam': held.get('teams', {entry: None})[entry],
                                      'knockback': held.get('knockback', {entry: None})[entry]}
                                     for entry in order if entry in rows]}
        time.sleep(0.05)
    raise GameFailed('The battle never showed its fighters')


def unlisted(end, settings):
    """Items that appeared but aren't on the match's list. Items without a switch (shots, fighters' own) don't count."""
    asked = {catalog.fighter_kind(fighter['character']) for fighter in settings['fighters']}
    fine = set(settings.get('items') or []) | set((end or {}).get('gifts', []))
    for fighter in settings['fighters']:  # what a spirit brings: the mod says so before the battle's log is followed
        fine.update(ultimate_spirits.gifts(fighter))
    for character, kinds in catalog.MOVES_MAKE.items():
        if character in asked:
            fine.update(kinds)
    for item in list(fine):
        fine.update(catalog.LEAVES.get(item, ()))
    switched = {kind for kind in catalog.SWITCH if kind is not None} | set(catalog.CONTAINERS)
    return [f"item {kind} ({catalog.ITEMS.get(kind, 'not a league item')}) appeared but was not on the list"
            for kind in (end or {}).get('appeared', []) if kind in switched and kind not in fine]


def mismatches(start_record, settings):
    read, wrong = start_record.get('read') or {}, []
    for i, (asked, got) in enumerate(zip(settings['fighters'], read.get('fighters') or [])):
        if got.get('character') != catalog.fighter_kind(asked['character']):
            wrong.append(f"fighter {i + 1}: asked {asked['character']}, got {got.get('character')}")
        if 'team' in got and 'team' in asked and got['team'] != asked['team']:
            wrong.append(f"fighter {i + 1} team: asked {asked['team']}, got {got['team']}")
        if not got.get('cpu', True):
            wrong.append(f'fighter {i + 1} is not a CPU')
        if 'strength' in got and got['strength'] != STRENGTHS[asked['level'] - 1]:
            wrong.append(f"fighter {i + 1} CPU strength: asked level {asked['level']} ({STRENGTHS[asked['level'] - 1]}), the game has {got['strength']}")
    if 'stage' in read and settings.get('stage') is not None and read['stage'] != settings['stage']:
        names = dict(catalog.STAGES)
        wrong.append(f"stage: asked {names[settings['stage']]}, got {names.get(read['stage'], 'an unknown stage')}")
    if 'stocks' in read and settings.get('stocks'):
        most = max(fighter.get('stocks') or settings['stocks'] for fighter in settings['fighters'])
        if read['stocks'] != most:
            wrong.append(f"stocks: asked {most}, the game's ruleset has {read['stocks']}")
        for i, (asked, got) in enumerate(zip(settings['fighters'], read.get('fighters') or [])):
            own = asked.get('stocks') or most
            if 'stocks' in got and got['stocks'] != own and read['stocks'] == most:
                wrong.append(f"fighter {i + 1} stocks: asked {own}, the game has {got['stocks']}")
    owned = owners(settings)
    if read.get('itemOwners', {}) != owned:
        wrong.append(f"team-only items: asked {owned}, the game has {read.get('itemOwners', {})}")
    if read.get('summons', {}) != {kind: lists for kind, lists in summon_lists(settings).items() if any(lists)}:
        wrong.append(f"teams' Pokémon and Assist Trophies: asked {summon_lists(settings)}, the game has {read.get('summons', {})}")
    for i, (asked, got, ratio) in enumerate(zip(settings['fighters'], read.get('fighters') or [], knockback_taken(settings['fighters']))):
        if settings.get('spirits') or got.get('spirits'):
            for problem in (ultimate_spirits.mismatch(asked, got.get('spirits')), ultimate_spirits.weak_mismatch(asked, got.get('weak'))):
                if problem:
                    wrong.append(f'fighter {i + 1}: {problem}')
        if 'costume' in got and got['costume'] != costume(asked):
            wrong.append(f"fighter {i + 1} costume: asked {costume(asked)}, got {got['costume']}")
        if owned and got.get('itemTeam') != asked['team']:
            wrong.append(f"fighter {i + 1} takes team {got.get('itemTeam')}'s items, asked {asked['team']}")
        if got.get('knockback') is not None and abs(got['knockback'] - ratio) > 0.001:
            wrong.append(f"fighter {i + 1} knockback taken: asked {ratio:.3f}, got {got['knockback']}")
    wrong += read.get('rules') or []
    if len(read.get('fighters') or []) != len(settings['fighters']):
        wrong.append(f"{len(read.get('fighters') or [])} fighters in the battle, asked {len(settings['fighters'])}")
    return wrong
