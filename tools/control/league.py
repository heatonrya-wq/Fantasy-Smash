"""Play the live site's matches on a screen here, as they come up, or one practice match. The command center starts this.

Each match goes to the site game by game. What is happening is written to league.json for the command center.
"""

import ctypes
import datetime
import json
import os
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'runner'))

import connection
from rehearsal import Rehearsal
import jobs
import service
from adapter import GameFailed
from background import take_turn
from melee_adapter import MeleeAdapter
import games as game_list
from screen import OFF_SCREEN, Frame, PopUps, Scoreboard, screens
from highlights import Highlights
from stream import Stream
import stream
import youtube
from lives import ShowLive

TURN_SECONDS = 60
RESULT_SECONDS = 45  # how long a practice result stays up. On a match night the site decides
GAME_BREAK_SECONDS = 35  # between games. Choosing characters takes about 25 more, so people get a minute
NOTICE_SECONDS = 2
# How long before its time a game is launched. These take long to get through their menus, and can wait at the stage select
# until the match is on. Meanwhile the site keeps up its countdown or break screen.
LEAD_SECONDS = {'smash4': 130, 'smash4-3ds': 45, 'ultimate': 75}
BREAK_SECONDS = 60  # the site's break between games (SHOW.break in apps/api/src/services/show.ts)
ON_AIR_SECONDS = 20  # YouTube has the video this long, past the site's delay, before the first game, so people watching see it from "Ready"
ON_AIR_LIMIT = 150  # but a stream that never gets going doesn't hold up a match for longer than this
CHECK_SECONDS = 15  # YouTube turns "Allow embedding" off again when a stream goes live, so it is checked all along
CLIPS_LIMIT = 90  # the longest the end of a stream waits for its clips
END_SECONDS = 12  # the result stays up after the last clip, so YouTube has the whole of it before the stream stops
TAIL_SECONDS = 10  # how long a video goes on after its match
HIDDEN = 'hidden'  # play without showing anything
ES_CONTINUOUS, ES_SYSTEM_REQUIRED, ES_DISPLAY_REQUIRED = 0x80000000, 1, 2


def stay_awake(screen_too):
    """Windows may not sleep while this program runs. It forgets this when the program ends."""
    ctypes.windll.kernel32.SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED | (ES_DISPLAY_REQUIRED if screen_too else 0))


def game_files():
    """The games this PC can play in league matches, with the game file the app was given for each."""
    saved = jobs.read_json(jobs.FOLDER / 'disc.json') or {}
    found = {}
    for game in game_list.playable():
        path = saved.get('games', {}).get(game.id, {}).get('path')
        if game.id == 'melee':
            path = os.environ.get('FS_LOCAL_DISC') or path or saved.get('path') or next((str(p) for p in ROOT.glob('*v1.02).iso')), None)
        if path and Path(path).is_file():
            found[game.id] = Path(path)
    return found


def emulator(screen, scoreboard, broadcast=None, game='melee', image=None, ready=lambda: None):
    """On a screen the game has a window and sound. Hidden, it can't draw at all: it freezes on a desktop nobody can see."""
    def near():
        ready()
        if broadcast:
            broadcast.stream.attach()
    frame = Frame(screen, scoreboard, broadcast.show_game if broadcast else lambda shown: None, near, wide=game_list.get(game).wide) if screen else None
    if image is None:
        image = game_files().get(game)
    if image is None:
        raise GameFailed(f'Choose the {game_list.get(game).name} game file in the app first')
    if game == 'melee':
        shown = {'window': True, 'frame': frame} if screen else {'graphics': False}
        return MeleeAdapter(ROOT / '.runner-local/mainline-beta21/app/Slippi_Dolphin.exe', image, worker=2, live=True, **shown)
    # Smash 64 and Smash Remix run in BizHawk, read from memory.
    return game_list.get(game).adapter(image, worker=2, window=bool(screen), frame=frame)


def show_popups(link, screen):
    """Knockouts over the game. The scoreboard shows the points as well, so a match never depends on this."""
    try:
        return PopUps(stream.page_url(link['web'], '/live/overlay?key'), screen, jobs.FOLDER / 'edge-popups')
    except Exception as error:  # noqa: BLE001
        print(f'No pop-ups: {type(error).__name__}: {error}')


class Broadcast:
    """The stream and what the site knows about it, and the videos kept on this PC. A match goes on whatever happens here."""

    def __init__(self, link, api, kept=None, record=False, clips=None, make_live=lambda: None):
        """kept is what the stream needs. Without it nothing goes to YouTube. make_live gives each show its own live on YouTube, or None to use the saved link. A video of one match has every knockout in it, so it gets no clips."""
        clips = bool(kept) if clips is None else clips
        self.api, self.kept, self.record, self.told = api, kept, record, False
        self.stream = Stream(link['web'], kept and kept['key'], clips=clips)
        self.highlights = Highlights(self.stream) if clips else None
        self.warning = self.unplayable = None  # a problem with the YouTube video that doesn't stop the stream
        self.make_live, self.opened, self.live = make_live, False, None
        self.checking = None

    def film(self, match):
        """Save a video of this match, if videos are on."""
        if self.record and self.stream.ready():
            self.stream.record(' vs '.join(' + '.join(name.replace('-', ' ').title() for name in match[side]) for side in ('home', 'away')))

    def show_game(self, on):
        if self.highlights and not on:
            self.highlights.flush()  # while the last knockout is still in the picture
        self.stream.show_game(on)

    def wrap(self):
        """The match is over. Its result is in the video too."""
        if self.highlights:
            self.highlights.show()
        if self.record:
            threading.Timer(TAIL_SECONDS, self.stream.keep).start()

    def start(self):
        if self.kept and not self.opened:
            self.opened, self.live = True, self.make_live()
            if self.live:
                self.open_live()  # before the video arrives, because that starts it
        if self.kept and not self.told:
            self.tell_video()
        self.stream.start()
        if self.kept and not (self.checking and self.checking.is_alive()):
            self.checking = threading.Thread(target=self._check_video, daemon=True)
            self.checking.start()

    def open_live(self):
        video = self.live.open()
        self.kept = {**self.kept, 'video': video}
        self.warning = self.live.problem
        if video:
            stream.save(video=video)

    def tell_video(self):
        if self.kept.get('video'):
            self.told = self._tell({'videoId': self.kept['video'], 'delay': self.kept.get('delay', stream.DELAY)})

    def _check_video(self):
        while True:
            self.check_video()
            if self.stream.state == 'off':
                return
            time.sleep(CHECK_SECONDS)

    def check_video(self):
        live = self.live
        if live and live.live:
            live.check(self.stream.on_air_for())
        elif live and time.monotonic() >= live.next:
            self.open_live()
            self.tell_video()
        found = stream.embeddable(self.kept.get('video'))
        if found is False and live:
            live.fix_embedding()  # the next look says whether that helped
        self.unplayable = stream.NOT_EMBEDDABLE if found is False else None if found else self.unplayable  # offline: no change
        warning = live and live.problem or self.unplayable
        if warning != self.warning:
            print(warning or 'The YouTube video is fine again')
        self.warning = warning

    def on_air_long_enough(self):
        """Without a stream there is nothing to wait for."""
        if not (self.kept and self.kept.get('key')):
            return True
        return self.stream.on_air_for() >= self.kept.get('delay', stream.DELAY) + ON_AIR_SECONDS and not self.warning and not (self.live and self.live.live and not self.live.started)

    def wait_on_air(self, stopping=lambda: False):
        """Hold a game until YouTube has had the video long enough that people watching on the site see it from the start.
        False if the stream didn't get going in time; the match goes on anyway."""
        deadline = time.monotonic() + ON_AIR_LIMIT
        while not self.on_air_long_enough():
            if time.monotonic() > deadline or self.stream.state == 'blocked' or stopping():
                print(f'Starting without the video: YouTube had it for {self.stream.on_air_for():.0f} s ({self.stream.state})')
                return False
            time.sleep(0.5)
        return True

    def let_clips_finish(self):
        """At the end of a stream: let the clips of the last match play out, then keep the result up a little, so nothing is cut off."""
        if not (self.highlights and self.highlights.shown):
            return
        deadline, quiet = time.monotonic() + CLIPS_LIMIT, None
        while time.monotonic() < deadline:
            if self.highlights.waiting() or self.stream.clip_on():
                quiet = None
            elif quiet is None:
                quiet = time.monotonic()
            elif time.monotonic() - quiet >= 2:  # OBS rests a moment between clips
                break
            time.sleep(0.2)
        time.sleep(END_SECONDS)

    def stop(self):
        if self.stream.state != 'off':
            self.let_clips_finish()
            self.stream.stop()
        elif not self.live:
            return
        if not self.kept:
            return
        time.sleep(self.kept.get('delay', stream.DELAY))  # people watching see the end this much later
        if self.live:
            self.live.close()
        elif self.opened and self.kept.get('hand'):
            stream.save(hand=False)  # a pasted link is for one show
        self._tell({'videoId': None})
        self.told = self.opened = False
        self.live = self.warning = self.unplayable = None

    def _tell(self, video):
        try:
            self.api.post('/runner/video', video)
            return True
        except (service.ApiError, *service.CONNECTION_ERRORS) as error:
            print(f'The site doesn’t know about the video: {error}')
            return False


class ShowRecording(Broadcast):
    """One recording per show, including the opening, breaks, clips and wrap-up."""
    def __init__(self, link, api, kept=None, record=False, make_live=lambda: None):
        super().__init__(link, api, kept, record, clips=True, make_live=make_live)

    def start(self):
        super().start()
        if self.record and self.stream.name is None and self.stream.ready():
            self.stream.record('Test season rehearsal')

    def film(self, match):
        pass

    def wrap(self):
        self.highlights.show()

    def follow(self, cue):
        """Clips belong to the result. Next segment ends them."""
        if cue.get('label') != 'postgame':
            self.highlights.hide()


class LeagueRunner(service.Runner):
    def __init__(self, api, adapter, folder, save, broadcast=None, show_on=lambda: None, games=None, make_adapter=None):
        super().__init__(api, adapter, folder, games)
        self.make_adapter = make_adapter  # game id -> a new adapter, for a match in another game
        self.save, self.practice = save, None
        self.rehearsal = isinstance(api, Rehearsal)
        self.broadcast, self.show_on = broadcast, show_on
        self.between = True  # no match is part-way through
        self.finished = 0  # when the last match ended
        self.recorded = 0  # when the last game ended
        self.stop = threading.Event()
        self.announce, self.start_at = None, 0  # the news that a game has started, until it is told, and when that may be

    def lead(self, job):
        return LEAD_SECONDS.get(job.get('game'), 0) if getattr(self.adapter, 'frame', None) else 0  # hidden games can't be held

    def starting(self, announce):
        self.announce = announce
        if self.rehearsal and self.start_at > time.time():
            threading.Thread(target=self._keep_time, args=(announce,), daemon=True).start()

    def _keep_time(self, announce):
        """A test season's clock moves only when the PC says so, also while a game is being launched."""
        told = time.monotonic()
        while self.announce is announce and time.time() < self.start_at:
            time.sleep(1)
            now = time.monotonic()
            try:
                self.api.wait(now - told)
                told = now
            except (service.ApiError, *service.CONNECTION_ERRORS) as error:
                print(f'The test clock stands still: {error}')
                return

    def ready(self):
        """The game waits in its menus until its time, and only then does the site leave the countdown or break screen."""
        if self.announce:  # not when a start is tried again
            while self.start_at > time.time():
                time.sleep(min(0.2, max(0.01, self.start_at - time.time())))
            announce, self.announce = self.announce, None  # only now: until then the test clock goes on
            announce()

    def stopping(self):
        return jobs.STOP_AFTER.exists()

    def use_game(self, game):
        """A match in another game: close this emulator and open that one. The stream captures the new window."""
        if self.adapter is not None and self.adapter.game_id == game:
            return
        if self.make_adapter is None:
            return super().use_game(game)
        if self.adapter is not None:
            self.adapter.close()
            self.adapter = None
        if self.broadcast and self.broadcast.stream.game != game:
            self.broadcast.stream.stop()
            self.broadcast.stream.game = game
        self.adapter = self.make_adapter(game)
        self.adapter.launch()

    def play_next(self):
        if self.between and self.stopping():
            self.stop.set()
            return False
        found = super().play_next()
        if not found and not self.stop.is_set():
            if self.rehearsal:
                cue = self.api.cue
                if cue.get('finished'):
                    self.stop.set()
                    return False
                self.save(state='waiting', match=None, cue=cue)
                if self.broadcast:
                    self.broadcast.follow(cue)
                    if cue.get('onAir'):
                        self.broadcast.start()
                    elif not cue.get('seeking'):
                        self.broadcast.stop()
            else:
                self.save(state='waiting', match=None)
                self.follow_show()
        return found

    def follow_show(self):
        """With no match to play: start the stream when the show opens and end it when the show is over. Videos alone need OBS only during a match."""
        if not self.broadcast:
            return
        try:
            on = self.show_on()  # its game
        except (OSError, ValueError):
            return  # ask again next time
        if on and self.broadcast.kept:
            if on in self.games:
                self.use_game(on)  # changing games restarts the stream, so that comes before the show opens, not at its first match
            self.broadcast.start()
        elif self.broadcast.stream.state != 'off' and time.time() >= self.finished + RESULT_SECONDS:
            self.broadcast.stop()

    def before_game(self, job, number):
        """Nothing starts early: a match waits for its time, which is later if the one before it ran long, and games have a break between them."""
        names = {side: [p['character'] for _, p in sorted(job['ports'].items()) if p['team'] == side] for side in ('home', 'away')}
        match = {'game': number, 'bestOf': job['set']['bestOf'], 'score': job['set']['score'], 'practice': job['kind'] == 'exhibition', **names}
        if self.broadcast:
            self.broadcast.start()
        lead, self.start_at = self.lead(job), 0
        if self.rehearsal:  # the PC claims the game this long before its cue
            self.start_at = time.time() + job.get('startsIn', 0)
        elif number == 1:
            at = job['set'].get('startsAt') or job['set']['scheduledAt']
            self.start_at = max(datetime.datetime.fromisoformat(at.replace('Z', '+00:00')).timestamp(), self.finished + RESULT_SECONDS)
            start = self.start_at - lead
            if start > time.time():
                self.save(state='soon', match=match, startsAt=self.start_at)
            while start > time.time():
                if self.stopping():
                    # Give it back, so it can be played later.
                    self.post(f'/runner/jobs/{job["job"]["id"]}/fail', body={'error': 'stopped before the match began'})
                    self.stop.set()
                    return False
                time.sleep(min(NOTICE_SECONDS, max(0.05, start - time.time())))
        elif lead:
            self.start_at = self.recorded + BREAK_SECONDS
        else:
            time.sleep(max(0, self.recorded + GAME_BREAK_SECONDS - time.time()))
        if self.broadcast and not self.broadcast.on_air_long_enough():
            self.save(state='soon', match=match, startsAt=time.time(), waitingFor='YouTube')
            self.broadcast.wait_on_air(self.stop.is_set)
        if self.broadcast:
            self.broadcast.film(match)
        if self.broadcast and self.broadcast.highlights:
            self.broadcast.highlights.begin(number, job['ports'], job['set'].get('id'))
        self.between = False
        self.save(state='playing', match=match, since=time.time())
        return True

    def watching(self, number, state):
        if self.broadcast and self.broadcast.highlights:
            try:
                self.broadcast.highlights.watch(number, state)
            except Exception as error:  # noqa: BLE001 - the live scores come from the same place and must go on
                print(f'No clip: {type(error).__name__}: {error}')

    def after_game(self, job, score):
        self.recorded = time.time()
        best_of = job['set']['bestOf']
        # Trio clubs play every regular-season game; other sets end once a side has won enough.
        over = score is not None and (sum(score) >= best_of if job['set'].get('playAll') else max(score) >= best_of // 2 + 1)
        if score is None or over:
            # A lost reply leaves the score unknown. The next claim shows whether the match goes on.
            self.between, self.finished = True, time.time()
            if self.broadcast:
                self.broadcast.wrap()
            if self.practice and score is not None:
                self.save(state='finished', score=score)
                self.stop.set()

    def play_practice(self, home, away):
        job, _ = self.post('/runner/practice', body={'homeTeamId': home, 'awayTeamId': away, 'finalSmashMeter': True})
        self.practice = job['set']['id']

    def drop_practice(self):
        """Ends a practice match that is not over, so it doesn't stand in the way of the next one or of a rehearsal."""
        try:
            self.api.post('/runner/practice/drop', timeout=10)
        except (service.ApiError, *service.CONNECTION_ERRORS) as error:
            print(f'The site ends the practice match by itself in two minutes: {error}')


def watch_stream(broadcast, save):
    """Keep the command center up to date about the stream."""
    told, sending = None, broadcast.stream
    while True:
        now = {'state': sending.state, 'error': sending.error, 'warning': broadcast.warning}
        if now != told:
            save(streaming=now)
            told = now
        time.sleep(1)


def main():
    status = json.loads(jobs.LEAGUE.read_text())
    sys.stdout = sys.stderr = (jobs.FOLDER / 'league.log').open('a', encoding='utf8', buffering=1)  # pythonw has no console
    print(f'--- {datetime.datetime.now():%Y-%m-%d %H:%M}')

    saving = threading.Lock()

    def save(**changes):
        with saving:
            status.update(changes)
            jobs.write_json(jobs.LEAGUE, status)
    save(pid=os.getpid(), created=jobs.created(os.getpid()))
    turn = scoreboard = popups = adapter = broadcast = rehearsal = runner = None
    try:
        link = connection.load(status.get('testSite') is True)
        turn = take_turn(TURN_SECONDS)
        if turn is None:
            raise GameFailed('Another run is still using the emulator')
        if status.get('testSeason'):
            rehearsal = Rehearsal(link, status['testSeason'], status.get('gamesOnly') is True)
            rehearsal.lead = LEAD_SECONDS.get(rehearsal.game, 0) if status['screen'] != HIDDEN else 0
            link = {**link, 'web': {'site': link['web'], 'ticket': rehearsal.ticket}}
        screen = None
        if status['screen'] == OFF_SCREEN['id']:
            screen = OFF_SCREEN
        elif status['screen'] != HIDDEN:
            found = screens()
            screen = next((s for s in found if s['id'] == status['screen']), found[0])
            scoreboard = Scoreboard(stream.page_url(link['web'], '/live?tv'), screen, jobs.FOLDER / 'edge')
            popups = show_popups(link, screen)
        stay_awake(screen and screen is not OFF_SCREEN)
        api = rehearsal or service.Api(link['api'], link['token'])
        if status.get('stream') or status.get('record'):
            broadcaster = ShowRecording if rehearsal else Broadcast

            def make_live():
                if stream.load().get('hand') or not youtube.connected():
                    return None  # someone pasted a link
                return ShowLive(api, 'test' if rehearsal else 'practice' if status['practice'] else 'night', status.get('testSeason'))
            broadcast = broadcaster(link, api, stream.load() if status.get('stream') else None, bool(status.get('record')), make_live=make_live)
            threading.Thread(target=watch_stream, args=(broadcast, save), daemon=True).start()
        files = game_files()
        if not files:
            raise GameFailed('Choose a game file in the app first')
        made = []

        def make_adapter(game):
            made.append(emulator(screen, scoreboard, broadcast, game, files.get(game), lambda: runner and runner.ready()))
            return made[-1]
        first = 'melee' if 'melee' in files else next(iter(files))
        if rehearsal and rehearsal.game in files:
            first = rehearsal.game
        if broadcast:
            broadcast.stream.game = first
        adapter = make_adapter(first)
        adapter.launch()
        recordings = jobs.FOLDER / 'league'
        if rehearsal:
            recordings = recordings / 'tests' / rehearsal.season
        runner = LeagueRunner(api, adapter, recordings, save, broadcast, lambda: connection.show_on(link), games=list(files), make_adapter=make_adapter)
        if not rehearsal:
            runner.post('/runner/practice/drop')  # left over from a practice match that was stopped
        if status['practice']:
            runner.play_practice(*status['practice'])
        runner.run(poll_seconds=1 if rehearsal else 5, stop=runner.stop)
        if status['practice']:
            time.sleep(RESULT_SECONDS)  # let people see the result
        save(state='off' if status['state'] != 'finished' else 'finished', match=status.get('match'))
    except service.ApiError as error:
        if status.get('testSeason'):
            message = 'The rehearsal was interrupted. Check the connection and start it again.'
            if 'real_match_pending' in str(error):
                message = 'A real match is waiting. Turn on league matches to play it first.'
            elif 'rehearsal_active' in str(error):
                message = 'Another rehearsal is active. After an interruption, allow two minutes for it to expire.'
            elif error.status == 401:
                message = 'Connect this PC again.'
            save(state='failed', error=message)
            return
        save(state='failed', error={400: 'The site doesn’t have those teams. Reload this page and choose again',
                                         401: 'The site no longer accepts this PC. Connect it again', 409: 'A league match is already under way. Turn on league matches to finish it'}.get(error.status, str(error)))
    except GameFailed as error:
        save(state='failed', error=str(error))
    except Exception as error:
        save(state='failed', error=f'{type(error).__name__}: {error}')
        raise
    finally:
        for each in made if 'made' in locals() else ([adapter] if adapter else []):
            each.close()
        if runner and runner.practice and status['state'] != 'finished':
            runner.drop_practice()
        if scoreboard:
            scoreboard.close()
        if popups:
            popups.close()
        if broadcast:
            broadcast.stop()
        if rehearsal:
            try:
                rehearsal.close()
            except (service.ApiError, *service.CONNECTION_ERRORS):
                print('Rehearsal will expire automatically')
        if turn is not None:
            turn.Close()
        jobs.STOP_AFTER.unlink(missing_ok=True)
        jobs.resume_balance(status)


if __name__ == '__main__':
    main()
