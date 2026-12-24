"""Super Smash Bros. Ultimate 13.0.5 in Eden nightly 8aeb5cdd3d, run through our Skyline plugin (ultimate/plugin).

The plugin runs inside the game. It reports scene changes and, once a frame during a battle, every fighter's stocks,
damage and the game's own death, self-destruct and KO counts (ultimate_trace.py turns those into the shared match trace).
It also takes commands from the runner: menu presses on the first controller, and forced fighters for CPU cards on Random.
Match setup is in ultimate_setup.py.
"""

import shutil
import threading
import time
from pathlib import Path

import match_trace as trace
import ultimate_catalog as catalog
import ultimate_eden as eden
import ultimate_rules as rules
import ultimate_songs
import ultimate_spirits
import ultimate_trace
from adapter import GameAdapter, GameFailed
from background import BackgroundProcess
from games import ROOT, sha256

FPS = 60
START_SECONDS = 420  # on a busy PC the menus alone passed 240 (December 22, 2026)
BEGINNING = 3  # frames
STALL_SECONDS = 60
BOOT_TRIES = 3


# What the game builds a battle's fighters from, a block for each port (plugin/src/spirits.rs), and where it holds how strong its CPU is
PLAYERS, PLAYER_SIZE, STRENGTH = 0x52c5730, 0x260, 0x79


class UltimateAdapter(GameAdapter):
    game_id = 'ultimate'

    def __init__(self, image, worker=0, speed=1, graphics=True, window=False, fullscreen=False, frame=None, stay=0, tune=None, **_):
        import games
        self.game = games.get('ultimate')
        self.speed, self.tune = speed, tune
        self.booted = 0
        self.stay, self.played = stay, 0  # play up to this many matches in one launch (0: one)
        self.image, self.worker, self.window, self.fullscreen, self.frame = Path(image), worker, window, fullscreen, frame
        self.process = self.thread = self.trace = self.link = self.order = self.folder = None
        self.states, self.changed, self.done, self.error = [], threading.Condition(), False, None
        self.appeared = set()  # every item kind seen in the battle, fighters' own items included
        self.gifts = set()  # the kinds that traits gave
        self.pickups, self.refused = [], []  # [frame, fighter, item], taken and stopped (team-only items)
        self.weak = []  # [frame, fighter, what, more] a weakness of ours did: 'sleep', 'woke', 'drop', 'poison', 'mates'
        self.summons = []  # [frame, fighter or None, 'pokemon' or 'assist', item kind] that came out of a ball or trophy
        self.meters, self.finals = {}, []  # fighter: [its Final Smash meter at its highest, Final Smashes started], and [frame, fighter] for each one

    def launch(self):
        exe = eden.EDEN / 'eden.exe'
        for path in (exe, self.image, eden.BUILT):
            if not path.is_file():
                raise FileNotFoundError(path)
        if sha256(exe) != eden.EDEN_SHA256:
            raise GameFailed('Ultimate needs the verified Eden nightly 8aeb5cdd3d build')
        return {'runtimeBuild': f'Eden 8aeb5cdd3d {eden.EDEN_SHA256[:16]} plugin {eden.file_sha256(eden.BUILT)[:16]}',
                'gameImageSha256': self.game.check_image(self.image)}

    def setup_match(self, settings, folder):
        import ultimate_link
        import ultimate_pc
        import ultimate_setup
        again = self.process is not None and self.process.poll() is None and self.played < self.stay
        if not again:
            self.close()
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        if len(settings['fighters']) not in (2, 4, 6, 8):
            raise GameFailed('Ultimate matches need one to four fighters a side')
        unknown = set(settings.get('items') or []) - set(catalog.ITEMS)
        if unknown:
            raise GameFailed(f'Not Ultimate items: {sorted(unknown)}')
        ultimate_spirits.check(settings)
        needs = ultimate_pc.missing()
        if needs:
            raise GameFailed(f"Ultimate still needs {', '.join(needs)} on this PC (tools/runner/ultimate_pc.py)")
        last, self.start_seconds, asked = self.settings if again else None, None, time.monotonic()
        self.missed, self.began, self.began_wrong = None, None, []  # why another match in the same launch did not start; every fighter's percent as the battle began
        self.settings, self.folder = settings, folder
        self.states, self.done, self.error, self.appeared, self.gifts = [], False, None, set(), set()
        self.pickups, self.refused, self.summons, self.weak = [], [], [], []
        self.meters, self.finals = {}, []
        self.numbers = {}
        if again and self._again(last):
            self.start_seconds = round(time.monotonic() - asked, 1)
            return
        self.mod = eden.install()  # what this launch plays with: the file may be replaced while the game is open
        eden.configure(fullscreen=self.window and self.fullscreen, image=self.image, speed=self.speed, tune=self.tune)
        rules.write(settings)
        # The game sometimes crashes in its first seconds (a file read out of range, seen twice on December 21, 2026) and
        # starts fine the next time.
        for attempt in range(BOOT_TRIES):
            self.link = ultimate_link.Link(eden.sdmc())
            self.log_from = 0
            started = self.booted = time.time()
            self.process = BackgroundProcess([eden.EDEN / 'eden.exe', '-g', self.image], window=self.window, folder=eden.EDEN, low=self.low)
            if self.frame:
                self.frame.hold(self.process.pid)
            try:
                read = ultimate_setup.start(self.link, settings, alive=lambda: self.process.poll() is None and not eden.crashed(started),
                                            seconds=START_SECONDS, frame=self.frame, more=self.stay > 1)
                self.order = read.pop('order')
                read['rules'] = rules.problems(settings)
                if settings.get('final_smash_meter'):  # and from the battle itself, not only the save
                    read['rules'] += rules.battle_problems(self.link, settings)
                break
            except Exception:
                again = eden.crashed(started) and attempt + 1 < BOOT_TRIES
                self.close()
                if not again:
                    raise
        self._record(read)
        self.start_seconds = round(time.monotonic() - asked, 1)

    def _again(self, last):
        """Another match in the same launch, from the results screen of the last one. False if the game would not take it: it is
        closed then, for a fresh start. A game that someone closed meanwhile stays closed."""
        import ultimate_link
        import ultimate_setup
        self.link.poll()
        self.log_from, self.link.events = self.link.position - len(self.link.partial), []
        self.link.song, self.link.streams = None, set()  # nothing read for the last match counts for this one
        alive = lambda: self.process.poll() is None and not eden.crashed(self.booted)  # noqa: E731
        try:
            # The victory screen still belongs to the battle's scene, so nothing is changed before the scene after it.
            if self.link.scene not in ('StageSelectScene', 'CharaSelectScene'):
                ultimate_setup.wait_scene(self.link, ('UnlockSequenceScene', 'StageSelectScene'), alive, 60, press=ultimate_link.A)
            rules.change(self.link, last, self.settings)
            # clears everything the last match sent, then presses A on to the character select
            read = ultimate_setup.start(self.link, self.settings, alive=alive, seconds=START_SECONDS, frame=self.frame, more=True)
            read['rules'] = rules.battle_problems(self.link, self.settings)  # the save still has the first match's
            wrong = ultimate_setup.mismatches({'read': read}, self.settings)
            if wrong:  # something of the last match is left: a fresh start now, not after a match that can't count
                raise GameFailed('; '.join(wrong))
        except Exception as error:
            fresh = isinstance(error, GameFailed) and (alive() or eden.crashed(self.booted))  # a crash is nobody closing it
            self.close()
            if not fresh:
                raise
            print(f'Starting Ultimate again: {error}', flush=True)
            self.missed = str(error)
            return False
        self.order = read.pop('order')
        self._record(read)
        return True

    def _strengths(self, read):
        """Adds how strong each CPU is to what was read, for `mismatches`. A strength that can't be read is left out: that alone may
        not stop a match."""
        try:
            for entry, fighter in zip(self.order, read['fighters']):
                if got := self.link.peek(f't+{PLAYERS + entry * PLAYER_SIZE + STRENGTH:x}', 1):
                    fighter['strength'] = got[0]
        except Exception as error:
            print(f'The CPU strengths could not be read, the match goes on: {error!r}', flush=True)

    def _record(self, read):
        if self.ask_numbers:  # before the log is followed: a read waits for its answer in the same log
            self._strengths(read)
        self.early = self._begun(self.link.events)
        self.played += 1
        self.fight = self.played  # of this launch
        self.trace = trace.TraceWriter(self.folder / 'Game.trace.jsonl', self.game_id, self.settings, read, FPS, measures=('item', 'zone', 'spike'))
        self.thread = threading.Thread(target=self._follow, daemon=True)
        self.thread.start()

    early = ()  # what the game told of this battle before it was followed

    @staticmethod
    def _begun(events):
        """The lines of a battle that began while something was still read from the game: everything from its first frame on. A read
        waits for its answer in the same log, and what came meanwhile was lost: on December 23, 2026 a hit in the first half second
        looked like a wrong starting percent."""
        since = max((i for i, event in enumerate(events) if event.get('t') == 'scene'), default=-1) + 1
        go = next((event['n'] for event in events[since:] if event.get('t') == 'f' and event.get('go')), None)
        return [] if go is None else [event for event in events[since:] if event.get('n', -1) >= go]

    def _follow(self):
        players = len(self.settings['fighters'])
        fighter_of = {entry: i for i, entry in enumerate(self.order)}
        before, first, last, quiet = None, None, 0, time.monotonic()
        going = over = False
        beginning = None  # the battle's first frame, and the players' rows a moment after it
        try:
            while True:
                if self.process.poll() is not None:
                    raise GameFailed('Eden closed before the battle ended')
                fresh, self.early = [*self.early, *self.link.poll()], ()
                for event in fresh:
                    kind = event.get('t')
                    if over and kind not in ('result', 'scene'):
                        quiet = time.monotonic()
                        continue
                    if kind == 'f':
                        now = ultimate_trace.rows(event)
                        if first is None:
                            first = event['n']
                        frame = event['n'] - first
                        last, quiet = frame, time.monotonic()
                        self._tell(self.trace.sample(frame, ultimate_trace.to_sample(now, before, players, self.order)))
                        before = now
                        # The game's "go" is on from the start until time runs out or the last knockout, which is on this same
                        # line. Hits still land for two seconds after it, and sudden death gives everyone 300%: none of it counts.
                        over = going and not event.get('go')
                        # The percents show a frame after the battle begins. A line comes only when something changed, so what
                        # counts is each fighter's highest one of the first frames, before anybody can be hit: a trait can heal
                        # it a frame after it began.
                        if beginning and event['n'] > beginning[0] + BEGINNING:
                            self._check_beginning(beginning[1])
                            beginning = None
                        elif event.get('go') and (beginning or not going):
                            was = beginning[1] if beginning else {}
                            beginning = beginning[0] if beginning else event['n'], {
                                e: max(was.get(e, row), row, key=lambda r: r[ultimate_trace.DAMAGE]) for e, row in now.items()}
                        going = going or bool(event.get('go'))
                    elif kind == 'item':
                        self.appeared.add(event['kind'])
                    elif kind == 'params' and event['e'] in fighter_of:
                        self.numbers[fighter_of[event['e']]] = {name: value for name, value in event.items() if name not in ('t', 'e')}
                    elif kind == 'weak' and event['e'] in fighter_of:
                        more = {name: value for name, value in event.items() if name not in ('t', 'n', 'e', 'what')}
                        if 'to' in more:
                            more['to'] = fighter_of.get(more['to'])
                        self.weak.append([max(0, event['n'] - first) if first is not None else 0, fighter_of[event['e']], event['what'], more])
                    elif kind == 'meter' and event['e'] in fighter_of:
                        fighter = fighter_of[event['e']]
                        if event['finals'] > self.meters.get(fighter, [0, 0])[1]:
                            self.finals.append([max(0, event['n'] - first) if first is not None else 0, fighter])
                        self.meters[fighter] = [event['most'], event['finals']]
                    elif kind == 'gift':
                        self.gifts.add(event['kind'])
                    elif kind in ('pickup', 'refused') and event['e'] in fighter_of:
                        took = [max(0, event['n'] - first) if first is not None else 0, fighter_of[event['e']], event['kind']]
                        (self.pickups if kind == 'pickup' else self.refused).append(took)
                    elif kind == 'summon' and event['out'] >= 0:
                        self.summons.append([max(0, event['n'] - first) if first is not None else 0, fighter_of.get(event['e']),
                                             catalog.OPENS[event['ball']], event['out']])
                    # On level stocks the league decides by damage, so sudden death is not waited for.
                    if kind == 'result' or (kind == 'scene' and before is not None and 'Melee' not in event.get('to', '')) or \
                            over and ultimate_trace.level(before, self.order, self.settings['fighters']):
                        if self.frame:
                            self.frame.over()
                        self._tell(self.trace.end(last, ultimate_trace.reason(before, self.order, self.settings['fighters']),
                                                  pickups=self.pickups, refused=self.refused,
                                                  began=self.began, began_wrong=self.began_wrong, appeared=sorted(self.appeared), gifts=sorted(self.gifts),
                                                  song=ultimate_songs.playing(self.settings['stage'], self.link.song, self.link.streams),
                                                  **({'numbers': [self.numbers.get(i) for i in range(len(self.order))]} if self.numbers else {}),
                                                  **({'weak': self.weak} if self.weak else {}), **({'meters': self.meters, 'finals': self.finals} if self.meters else {}),
                                                  **({'summons': self.summons} if self.settings.get('summons') else {})))
                        return
                if not fresh and time.monotonic() - quiet > STALL_SECONDS:
                    raise GameFailed('Ultimate stopped responding')
                time.sleep(1 / 30)
        except Exception as error:  # noqa: BLE001 - reported by wait_for_end
            self.error = error if isinstance(error, GameFailed) else GameFailed(f'{type(error).__name__}: {error}')
        finally:
            with self.changed:
                self.done = True
                self.changed.notify_all()

    # What ends the match when it is wrong as the battle begins: 'percents', 'song'. Only the trait tests set it. Any other match
    # may have people watching: it plays on, and verify tells the admin afterwards.
    ends_match, began, began_wrong, mod = (), None, (), None
    low = False  # a window whose game gives way to everything else on the PC. Only the trait tests ask
    ask_numbers, numbers = False, {}  # each fighter's own jump, speed, weight and so on, after its traits. Only the trait tests ask

    def _check_beginning(self, now):
        """As the battle begins: the last things that can be read of what was asked, the percents and the song."""
        self.began = [round(now[entry][ultimate_trace.DAMAGE], 1) if entry in now else None for entry in self.order]
        percents = [f'fighter {i + 1} {problem}' for i, (fighter, percent) in enumerate(zip(self.settings['fighters'], self.began))
                    if percent is not None and percent >= 0 and (problem := ultimate_spirits.wrong_beginning(fighter, percent))]
        # The plugin says which song it set. When it had no chance to, any of the stage's songs will do unless one was asked for.
        asked = self.link.song or int(self.settings.get('song') or 0)
        playing = ultimate_songs.playing(self.settings['stage'], asked, self.link.streams) if self.settings.get('stage') is not None else None
        song = [f'song: asked {asked}, the game plays {playing}'] if asked and playing is not None and playing != asked else []
        self.began_wrong = percents + song
        if percents and 'percents' in self.ends_match or song and 'song' in self.ends_match:
            raise GameFailed('The battle did not begin as asked: ' + '; '.join(self.began_wrong))
        if self.began_wrong:
            print('The battle did not begin as asked, and plays on: ' + '; '.join(self.began_wrong), flush=True)
        if self.ask_numbers:
            self.link.send('params')

    def _tell(self, state):
        with self.changed:
            self.states.append(state)
            self.changed.notify_all()

    def follow(self, folder):
        sent = 0
        while True:
            with self.changed:
                self.changed.wait_for(lambda: self.done or len(self.states) > sent)
                fresh, finished = self.states[sent:], self.done
            sent += len(fresh)
            yield from fresh
            if finished and sent == len(self.states):
                return

    def wait_for_end(self):
        try:
            self.thread.join()
            if self.error:
                raise self.error
            if self.played >= self.stay:
                self.close()
            return self.folder / 'Game.trace.jsonl'
        except BaseException:
            self.close()
            raise

    def plugin_log(self, path):
        """Copies the plugin's own lines about the last match."""
        with self.link.out.open('rb') as log:
            log.seek(self.log_from)
            Path(path).write_bytes(log.read())
        return path

    def finished_recording(self, folder):
        return trace.finished(folder)

    def extract_stats(self, recording):
        return trace.read(recording)[1]

    def played_song(self, recording, settings):
        song = (trace.end_record(recording) or {}).get('song')  # at the end: the music can start after the first frame
        return str(song) if song and settings.get('song') else None

    def verify(self, recording, settings):
        start, _ = trace.read(recording)
        import ultimate_setup
        end = trace.end_record(recording)
        return ultimate_setup.mismatches(start, settings) + trace.wrong_pickups(end, {**settings, 'item_owners': ultimate_setup.owners(settings)}, {(f['team'], item) for f in settings['fighters'] for item in ultimate_spirits.gifts(f)}) + trace.wrong_summons(end, settings) \
            + ultimate_setup.unlisted(end, settings) + [f'as the battle began, {problem}' for problem in (end or {}).get('began_wrong', [])]

    def _keep_evidence(self, code):
        """How this launch ended: Eden's exit code, its own log and the plugin's, next to the match."""
        if not self.folder or not Path(self.folder).is_dir() or not self.booted:
            return
        how = 'closed by the runner' if code is None else f'ended by itself with code {code}'
        how += ', the game had crashed' if eden.crashed(self.booted) else ''
        try:
            (self.folder / 'ended.txt').write_text(f'{time.strftime("%Y-%m-%d %H:%M:%S")} Eden {how}\n', encoding='utf8')
            for name, source in (('eden_log.txt', eden.user(eden.EDEN) / 'log' / 'eden_log.txt'), ('plugin-end.jsonl', self.link and self.link.out)):
                if source and Path(source).is_file():
                    shutil.copyfile(source, self.folder / name)
        except OSError as error:
            print(f'The logs of this launch were not kept: {error}', flush=True)

    def close(self):
        if self.process is not None:
            if self.frame:
                self.frame.release()
            process, self.process, self.played = self.process, None, 0
            code = process.poll()  # None: it still runs, and is closed here
            process.kill_all()
            process.wait()
            self._keep_evidence(code)
