"""Spirit tests: Ultimate matches played day and night while Ryan's switch is on (December 22, 2026). docs/spirit-testing.md

Run as a program it is the worker. The command center's switch starts it, and starts it again if it dies, so nothing else on
this PC keeps it alive. Off ends the worker, and Windows closes its emulator with it: the match under way is thrown away.

It never makes anyone wait. It holds the agents' heavy turn (tools/runner/turn.py) for one match at a time and only when
nobody who may start is in line, and it never holds the lock that matches people watch take. As soon as one of those wants to
play, its own match is closed and played again later.
"""

import contextlib
import hashlib
import json
import os
import re
import shutil
import socket
import sys
import threading
import time
import traceback
from pathlib import Path

os.environ.setdefault('OPENBLAS_NUM_THREADS', '1')  # before numpy loads, which takes every core otherwise. The page and the run start each other, and pass it on
import jobs  # puts tools/runner on the path
import background
import batch
import nightly
import spirit_data
import spirit_runs
import spirit_weeding
import turn
import ultimate_setup
import win32api
import win32con
import win32event
import win32process

ROOT = spirit_runs.ROOT
SAME, ANY = 3, 6  # failures in a row, the same one or any, before it switches itself off
MEMORY_GB, DISK_GB = 3, 5  # free before a match starts
LONGEST = 30 * 60  # seconds a match may take before it counts as stuck
ROOM = 0.4  # GB of memory that must stay free to keep the game open for another match. Six fights ran as fast with 0.5 left (December 23, 2026)
FEW, MANY, PROVEN = 5, 10, 20  # matches in one launch, and in one launch once this many have followed another without a fault. Eden grows by about 0.3 GB a match, and 20 would save only 3 seconds a match more than 10
SLOW = 0.7  # a launch ends when the game draws this much slower than in its first match
USUAL = 6  # matches an hour, until this PC has timed its own (December 23, 2026: 581 seconds for the first one)
CORES = 4  # Ultimate uses about 2.6 at low priority; the rest of the six stay free for Ryan (December 23, 2026)
WHAT = 'Trait tests, Ultimate'
AGAIN = 15 * 60  # seconds after it switched itself off for a failure that it tries again
PAGE = 3471  # trait_page.py, which starts this program again whenever it ends


def switch_file():
    return ROOT / 'switch.json'


def state_file():
    return ROOT / 'state.json'


def switch():
    return jobs.read_json(switch_file()) or {'on': False}


def state():
    return jobs.read_json(state_file()) or {}


def note(text):
    """One line in log.txt."""
    ROOT.mkdir(parents=True, exist_ok=True)
    with (ROOT / 'log.txt').open('a', encoding='utf8') as log:
        log.write(f'{time.strftime("%d %H:%M:%S")} {text}\n')


# The command center's side

def turn_on(image):
    if not ROOT.parent.is_dir():
        raise ValueError(f'{ROOT.parent} is not on this PC.')
    jobs.write_json(switch_file(), {**switch(), 'on': True, 'image': str(image), 'error': None, 'retry': None})
    jobs.write_json(state_file(), {**state(), 'crashes': 0, 'pid': None})
    note('turned on')
    tend()


def turn_off(error=None):
    jobs.write_json(switch_file(), {**switch(), 'on': False, 'error': error, 'retry': time.time() + AGAIN if error else None})
    note(f'turned off{f": {error}" if error else ""}')
    worker = state()
    if jobs.alive(worker):
        jobs.stop(worker)
        if worker.get('doing') == 'Playing' and worker.get('game'):
            spirit_data.throw_away(ROOT, ROOT / worker['game'][0], worker['game'][1], error or 'Turned off during the match')


def new_round(why):
    """For a change that some traits have to catch up from. Counts from the next match."""
    spirit_runs.end_round(ROOT, why)
    note(f'a new round: {why}')


@contextlib.contextmanager
def only_one(root):
    """The page and the run both change the list, and neither may lose what the other just wrote."""
    lock = Path(root) / 'traits-on.lock'
    for _ in range(100):
        try:
            os.close(os.open(lock, os.O_CREAT | os.O_EXCL))
            break
        except OSError:  # a lock that somebody left behind doesn't count for long
            with contextlib.suppress(OSError):
                if time.time() - lock.stat().st_mtime > 5:
                    lock.unlink()
            time.sleep(.1)
    try:
        yield
    finally:
        with contextlib.suppress(OSError):
            lock.unlink()


def choose(root, kind, number, on):
    """Switches a trait on or off by hand. The next match is already dealt from the new list. One switched on by hand is not removed
    for losing stocks. Returns why not, or None."""
    with only_one(root):
        why = change(root, kind, number, on)
        if not why:
            known = spirit_weeding.record(root)
            kept = [k for k in known['kept'] if k != [kind, number]] + ([[kind, number]] if on else [])
            if kept != known['kept']:
                jobs.write_json(Path(root) / 'removed.json', {**known, 'kept': kept})
        return why


def remove_losers(weeding):
    """Switches off the main and extra traits that lose stocks (spirit_weeding), the lowest first. Returns their names."""
    weeding.read()
    names, root = [], weeding.root
    for gained, kind, number, fighters in weeding.losers():
        with only_one(root):
            known = spirit_weeding.record(root)
            if [kind, number] in known['kept'] or change(root, kind, number, False):  # too few would be left
                continue
            entry = {'kind': kind, 'number': number, 'gained': gained, 'fighters': fighters, 'at': time.strftime('%Y-%m-%dT%H:%M:%S%z')}
            jobs.write_json(Path(root) / 'removed.json', {**known, 'removed': [r for r in known['removed'] if (r['kind'], r['number']) != (kind, number)] + [entry]})
        names.append(f'{(spirit_runs.extra_trait if number in spirit_runs.BUNDLES else spirit_runs.trait)(number)} {gained:+.2f} from {fighters} fighters')
    return names


def change(root, kind, number, on):
    chosen = spirit_runs.traits_on(root)
    if type(on) is not bool or number not in spirit_runs.all_traits().get(kind, ()):
        return 'There is no such trait.'
    if on == (number in chosen[kind]):
        return None
    chosen[kind] = sorted({*chosen[kind], number}) if on else [n for n in chosen[kind] if n != number]
    if not on and (why := spirit_runs.too_few(chosen)):
        return why
    jobs.write_json(Path(root) / 'traits-on.json', chosen)
    return None


def renew():
    """New code is in place: the worker ends itself after the match it is playing, and the command center starts it again."""
    jobs.write_json(switch_file(), {**switch(), 'renew': time.time()})


def shown():
    """Whether matches are played in a window (the default) or hidden."""
    return switch().get('show', True)


def show_matches(on):
    """Counts from the next match."""
    jobs.write_json(switch_file(), {**switch(), 'show': bool(on)})


def normal_speed():
    """Whether matches in a window are held at the game's normal speed. Off unless someone asks: as fast as the PC can."""
    return switch().get('normal_speed', False)


def play_at_normal_speed(on):
    """Counts from the next match."""
    jobs.write_json(switch_file(), {**switch(), 'normal_speed': bool(on)})


def tend():
    """Called again and again while the command center is open: starts the worker if it should be running and isn't."""
    now, wanted = state(), switch()
    if not wanted['on'] and wanted.get('retry') and time.time() > wanted['retry'] and wanted.get('image') and not jobs.alive(now):
        return turn_on(wanted['image'])  # it was not a person who switched it off
    if not wanted['on'] or jobs.alive(now) or time.time() - now.get('started', 0) < 90:  # on a full processor the program needs 40 seconds before it reports (December 24, 2026)
        return
    if now.get('pid') or now.get('crashes', 0):
        note(f'the program ended by itself at "{now.get("doing")}". An error would be above this line; without one it was closed or the PC went off')
    if now.get('crashes', 0) >= SAME:
        return turn_off(f'It stopped unexpectedly {SAME} times in a row. See log.txt')
    jobs.write_json(state_file(), {**now, 'pid': None, 'started': time.time(), 'crashes': now.get('crashes', 0) + 1, 'doing': 'Starting'})
    jobs.start(Path(__file__).resolve())


def stay():
    """How many matches one launch of the game may play."""
    kept = switch()
    if kept.get('old_menus') or kept.get('one_a_launch'):
        return 1
    return MANY if kept.get('followed', 0) >= PROVEN else FEW


def followed(error=None):
    """Notes how another match in the same launch went. After two in a row that failed to start, every match gets a launch of its own."""
    kept = switch()
    if not error:
        kept |= {'followed': kept.get('followed', 0) + 1, 'missed': 0}
    else:
        kept |= {'missed': kept.get('missed', 0) + 1}
        note(f'another match in the same launch did not start: {error}')
        if kept['missed'] >= 2:
            kept['one_a_launch'] = str(error)[:300]
            note('one match a launch from now on')
    jobs.write_json(switch_file(), kept)


def keep_page():
    """The page starts this program again when it ends, and this program does the same for the page."""
    with socket.socket() as line:
        line.settimeout(1)
        if line.connect_ex(('127.0.0.1', PAGE)):
            jobs.start(Path(__file__).resolve().with_name('trait_page.py'), '--no-browser')


def describe():
    """One line for the command center."""
    wanted, now = switch(), state()
    count, rate = now.get('played', 0), now.get('rate') or USUAL
    played = f"{count:,} matches" + (f"   /   {now['rate']:g} an hour" if now.get('rate') else f'   /   expect about {USUAL} an hour')
    if not wanted['on']:
        return f"Off   /   {played}" + (f"   /   {wanted['error']}" if wanted.get('error') else '') + (f"   /   tries again at {time.strftime('%H:%M', time.localtime(wanted['retry']))}" if wanted.get('retry') else '')
    left = (spirit_runs.PRICES_AT - now.get('priced', count)) / rate / 24
    prices = 'prices are in the report' if left <= 0 else f'first prices in about {max(1, round(left))} day{"s" if left >= 1.5 else ""}'
    return f"On   /   {now.get('doing', 'Starting')}   /   {played}   /   {prices}"


# The worker

class Stopped(Exception):
    """This match was closed to make room for something else."""


def match_wanted():
    """Why a match people watch needs the emulator now, or None."""
    if jobs.league_on():
        return 'Waiting for league matches'
    if jobs.is_watching():
        return 'Waiting for a match'
    free = background.take_turn(0)
    if free is None:
        return 'Waiting for a match'
    win32event.ReleaseMutex(free)
    return None


def short_of():
    if turn.free_gb() < MEMORY_GB:
        return 'Waiting for free memory'
    for drive in {Path(__file__).resolve().anchor, ROOT.anchor}:
        if shutil.disk_usage(drive).free < DISK_GB * 2 ** 30:
            return f'Waiting: less than {DISK_GB} GB free on {drive[:2]}'
    return None


class HeavyTurn:
    """The agents' heavy turn for one match, taken only when nobody else may have it. entered is False if somebody may."""

    def __init__(self, lock=turn.LOCK):
        self.lock, self.handle = lock, None

    def __enter__(self):
        if turn.ready(self.lock, self.lock):
            return False
        handle = win32event.CreateMutex(None, False, self.lock)
        if win32event.WaitForSingleObject(handle, 0) not in turn.TOOK:
            return False
        self.handle = handle
        text = f'spirit-tests since {time.strftime("%H:%M:%S")}: one match, then whoever waits goes first'
        turn.note(self.lock).with_suffix('.json').write_text(json.dumps({'note': text, 'who': 'spirit-tests', 'what': WHAT, 'minutes': None}), encoding='utf8')
        turn.note(self.lock).write_text(text, encoding='utf8')
        return True

    def wanted(self):
        """Whether someone who may start is in line."""
        return bool(turn.ready(self.lock, self.lock))

    def __exit__(self, *_):
        if self.handle:
            turn.note(self.lock).unlink(missing_ok=True)
            turn.note(self.lock).with_suffix('.json').unlink(missing_ok=True)
            win32event.ReleaseMutex(self.handle)


class Guard:
    """Watches while a match is played and closes its emulator when someone needs the room or it is stuck."""

    def __init__(self, adapter, wanted=match_wanted, longest=LONGEST):
        self.adapter, self.wanted, self.longest, self.reason, self.over = adapter, wanted, longest, None, threading.Event()
        self.thread = threading.Thread(target=self._watch, daemon=True)

    def _watch(self):
        until = time.monotonic() + self.longest
        while not self.over.wait(0.4):
            try:
                self.reason = self.reason or self.wanted()
                process = self.adapter.process
                if process and (self.reason or time.monotonic() > until):
                    process.kill_all()  # the adapter then says the emulator closed. Again each time, should it start another
            except Exception:  # noqa: BLE001 - the process ended meanwhile
                traceback.print_exc()

    def __enter__(self):
        self.thread.start()
        return self

    def __exit__(self, *_):
        self.over.set()
        self.thread.join()


def emulator_gb(adapter):
    """How much memory the game's emulator has taken, or None."""
    process = getattr(adapter, 'process', None)
    try:
        handle = win32api.OpenProcess(win32con.PROCESS_QUERY_LIMITED_INFORMATION, False, process.pid)
        return round(win32process.GetProcessMemoryInfo(handle)['PagefileUsage'] / 2 ** 30, 2)
    except Exception:  # noqa: BLE001 - it has ended, or this is a test
        return None


class Worker:
    def __init__(self, make_adapter, wanted=match_wanted, short=short_of, heavy=HeavyTurn, sleep=time.sleep, room=turn.free_gb):
        self.room, self.began = room, time.time()
        self.make_adapter, self.wanted, self.short, self.heavy, self.sleep = make_adapter, wanted, short, heavy, sleep
        self.failures, self.tries, self.versions, self.pace, self.slow = [], 0, dict, None, False
        self.percents = 0  # matches in a row that ended for a wrong starting percent
        games = [(folder, plan[number]['match'], result) for folder in spirit_runs.rounds(ROOT) for plan in [spirit_runs.planned(folder)]
                 for number, result in sorted(spirit_runs.results(folder).items()) if result.get('winner') in (0, 1)]
        self.played, self.recent = len(games), [r['seconds'] for _, _, r in games[-20:]]
        self.priced = sum(spirit_runs.fair(r) for _, _, r in games)
        self.tables = spirit_data.Tables(ROOT, games)
        self.weeding = spirit_weeding.Weeding(ROOT)

    def say(self, doing, **more):
        rate = round(3600 * len(self.recent) / sum(self.recent), 1) if sum(self.recent) else None
        now = {**state(), 'doing': doing, 'played': self.played, 'priced': self.priced, 'rate': rate, **more}
        if now != state():
            jobs.write_json(state_file(), now)

    def step(self):
        """Plays one match, or says what it waits for. Returns why it switched itself off, or None."""
        waits = self.wanted() or self.short()
        if waits:
            self.say(waits)
            return self.sleep(5)
        self.turn = self.heavy()
        with self.turn as mine:
            if not mine:
                self.say('Waiting for development work')
                return self.sleep(2)
            return self.launch()

    def launch(self):
        """Plays matches in one launch of the game, up to the adapter's `stay`: starting it takes minutes. It is closed sooner after
        any failure, when someone else needs the turn or the PC, and when matches are to be shown another way from now on."""
        show, normal = shown(), normal_speed()
        adapter = self.make_adapter(show)
        adapter.low = True  # Ryan's own programs go first (December 24, 2026)
        adapter.tune = {**(getattr(adapter, 'tune', None) or {}), 'audio_muted': 'true'}  # no sound (Ryan, December 26, 2026)
        self.pace = None
        try:
            while True:
                count = self.played
                error = self.one(adapter, show)
                if error or self.played == count or not getattr(adapter, 'process', None) or getattr(self.turn, 'wanted', bool)():
                    return error
                if not switch()['on'] or switch().get('renew', 0) > self.began or (shown(), normal_speed()) != (show, normal) or self.wanted() or self.room() < ROOM or self.slow or stay() == 1:
                    return None
        finally:
            adapter.close()

    def one(self, adapter, show):
        try:
            if removed := remove_losers(self.weeding):
                note('removed for losing stocks: ' + ', '.join(removed))
        except Exception:  # noqa: BLE001 - the run goes on with the traits it has
            note('looking for traits that lose stocks failed: ' + traceback.format_exc(limit=-1).strip().replace('\n', ' '))
        try:
            folder, game = spirit_runs.next_match(ROOT)
        except ValueError as error:  # the plan is not random enough
            return str(error)
        self.say('Playing', game=[folder.name, game['id']], since=round(time.time()))
        fast = ultimate_setup.FAST = not switch().get('old_menus')  # off after two failed starts in a row, until a match has been played
        adapter.ends_match = ('song',) if switch().get('percents_wrong') else ('percents', 'song')
        adapter.ask_numbers = True
        started, build = time.monotonic(), self.versions()
        try:
            with Guard(adapter, self.wanted) as guard:
                try:
                    row = spirit_runs.play(adapter, game['match'], ROOT / 'match')
                except Exception:
                    if guard.reason:
                        raise Stopped from None
                    raise
        except Stopped:
            print(f'{time.strftime("%d %H:%M:%S")} gave way: {guard.reason}', flush=True)
            spirit_data.throw_away(ROOT, folder, game['id'], guard.reason)
            return self.say(guard.reason)
        except (batch.GameFailed, OSError) as error:
            adapter.close()  # which keeps the logs of this launch
            if getattr(adapter, 'missed', None) or getattr(adapter, 'start_seconds', None) and getattr(adapter, 'fight', 1) > 1:
                followed(adapter.missed or error)
            self.percents = self.percents + 1 if ' begins at ' in str(error) else 0
            if self.percents >= 2:  # the run must not stand still: such matches are played, marked, and set no prices
                jobs.write_json(switch_file(), {**switch(), 'percents_wrong': str(error)[:300]})
                note(f'starting percents wrong twice in a row, matches are only marked from now on: {error}')
            if fast and self.tries and getattr(adapter, 'start_seconds', 0) is None:  # one failed start is the busy PC (December 24, 2026)
                jobs.write_json(switch_file(), {**switch(), 'old_menus': str(error)[:300]})
                note(f'faster menus switched off: {error}')
            return self.failed(folder, game, str(error))
        if row['winner'] not in (0, 1):  # as in the leagues: no winner, so the same match is played again
            spirit_data.throw_away(ROOT, folder, game['id'], 'No winner: both teams lost their last stock at the same moment', ROOT / 'match')
            return None
        if getattr(adapter, 'mod', None):
            build = {**build, 'plugin': adapter.mod[:16]}  # what the game that is open has loaded
        seconds = round(time.monotonic() - started, 1)
        start, fight = getattr(adapter, 'start_seconds', None), getattr(adapter, 'fight', None)
        if getattr(adapter, 'missed', None) or (fight or 1) > 1:
            followed(getattr(adapter, 'missed', None))
        pace = (row.get('frames') or 0) / max(1, seconds - (start or 0))
        self.pace = self.pace or pace
        self.slow = pace < SLOW * self.pace
        if self.slow:
            note(f'the game slowed down from {self.pace:.0f} to {pace:.0f} frames a second in fight {fight}: a fresh start')
        size = spirit_data.keep_raw(folder, game['id'], {'jsonl': adapter.plugin_log(ROOT / 'match' / 'plugin.jsonl') if hasattr(adapter, 'plugin_log') else None, 'trace': next((ROOT / 'match').glob('*.trace.jsonl'), None)})
        row = {'id': game['id'], **row, 'seconds': seconds, 'at': round(time.time()), 'build': build, 'bytes': size, 'shown': show,
               'menus': 'fast' if fast else 'old', 'start': start, 'fight': fight, 'emulator_gb': emulator_gb(adapter), 'trips': getattr(getattr(adapter, 'link', None), 'trips', None)}
        spirit_runs.keep(folder, row)
        self.tables.add(folder, game['match'], row)
        self.failures, self.tries, self.percents, self.played = [], 0, 0, self.played + 1
        if not fast:
            jobs.write_json(switch_file(), {**switch(), 'old_menus': None})
            note('faster menus are on again')
        self.priced += spirit_runs.fair(row)
        self.recent = [*self.recent[-19:], seconds]
        self.say('Playing', crashes=0)

    def failed(self, folder, game, problem):
        print(f'{time.strftime("%d %H:%M:%S")} {folder.name} match {game["id"]}: {problem}', flush=True)
        spirit_data.throw_away(ROOT, folder, game['id'], problem, ROOT / 'match')
        self.failures.append(re.sub(r'\d+', '0', problem))  # the same failure with other numbers is the same failure
        self.tries += 1
        if len(self.failures) >= SAME and len(set(self.failures[-SAME:])) == 1:
            return f'The same failure came {SAME} times in a row: {problem[:200]}'
        if len(self.failures) >= ANY:
            return f'{ANY} matches in a row could not be played. The last: {problem[:200]}'
        if self.tries >= SAME:
            spirit_runs.keep(folder, {'id': game['id'], 'winner': None, 'problem': problem})
            self.tries = 0


def main():
    alone = win32event.CreateMutex(None, False, 'FantasySmashSpiritTests')
    if win32api.GetLastError() == 183:
        return
    log = ROOT / 'log.txt'
    if log.exists() and log.stat().st_size > 2 ** 20:
        log.replace(ROOT / 'log-before.txt')
    sys.stdout = sys.stderr = log.open('a', encoding='utf8', buffering=1)  # pythonw has no console
    jobs.write_json(state_file(), {**state(), 'pid': win32api.GetCurrentProcessId(), 'created': nightly.created(win32api.GetCurrentProcessId())})
    nightly.stay_out_of_the_way()
    me = win32api.GetCurrentProcess()
    all_cores = win32process.GetProcessAffinityMask(me)[1]
    win32process.SetProcessAffinityMask(me, all_cores & ((1 << CORES) - 1) << max(0, all_cores.bit_length() - CORES))  # the emulator inherits this
    from ultimate_adapter import UltimateAdapter
    import ultimate_eden
    image = switch()['image']
    code = b''.join((Path(spirit_runs.__file__).with_name(name)).read_bytes() for name in ('spirit_runs.py', 'ultimate_spirits.json'))
    worker = Worker(lambda show: UltimateAdapter(image, speed=1 if show and normal_speed() else 0, graphics=show, window=show, stay=stay()))
    print(f'{time.strftime("%d %H:%M:%S")} started', flush=True)
    worker.versions = lambda: {'emulator': ultimate_eden.EDEN_SHA256[:16], 'plugin': ultimate_eden.file_sha256(ultimate_eden.BUILT)[:16] if ultimate_eden.BUILT.is_file() else None,
                               'plan': hashlib.sha256(code).hexdigest()[:16]}
    looked = time.monotonic()
    while switch()['on']:
        if switch().get('renew', 0) > worker.began:
            jobs.write_json(state_file(), {**state(), 'pid': None, 'crashes': 0, 'started': 0, 'doing': 'Starting'})
            return note('starting again with newer code')
        if time.monotonic() > looked + 60:
            keep_page()
            looked = time.monotonic()
        error = worker.step()
        if error:
            jobs.write_json(switch_file(), {**switch(), 'on': False, 'error': error, 'retry': time.time() + AGAIN})
            note(f'switched itself off, tries again in {AGAIN // 60} minutes: {error}')
    del alone


if __name__ == '__main__':
    main()
