"""The command center: a web page on this PC only, for running matches and balance games. See README.md."""

import json
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
from common import HERE, PORT, code_version

import jobs  # adds tools/runner to the path
import batch
import connection
import nightly
from reports import stats
import service
import rehearsal
import stream
import testsite
import youtube
from match_codes import ITEM_FREQUENCY, Match
from screen import screens

VERSION = code_version()
PAGE = (HERE / 'index.html').read_bytes() if (HERE / 'index.html').is_file() else b''  # read once, so refreshing never shows a newer page than this program can fill
HOSTS = {f'127.0.0.1:{PORT}', f'localhost:{PORT}'}
HOME_BOOST = 0.1875  # keep in step with homeHandicap in apps/api/src/services/season.ts
changing = threading.Lock()  # one start or stop at a time


class Refused(Exception):
    """A request that cannot be done, with a message for the person."""


def options():
    return {'fighters': [{'id': number, 'name': name} for number, name in enumerate(batch.CHARACTER_NAMES)],
            'stages': [{'id': number, 'name': name} for number, name in batch.STAGE_NAMES.items()],
            'items': [{'id': number, 'name': batch.ITEM_NAMES[number]} for number in batch.ITEMS], 'frequencies': list(ITEM_FREQUENCY)}


def state():
    return {'watch': jobs.watching(), 'league': jobs.league(), 'balance': jobs.balance_status(), 'memory': nightly.free_memory_mb(), 'history': jobs.history()}


def match_settings(form):
    """Turn the page's form into match settings, or refuse it with a reason."""
    try:
        fighters = [{'character': int(fighter['character']), 'level': int(fighter['level']), 'team': index // 2, 'costume': 0,
                     'handicap': batch.BASE_HANDICAP + (HOME_BOOST if form['home'] == index // 2 else 0)} for index, fighter in enumerate(form['fighters'])]
        owners = {str(int(item)): team for team in (0, 1) for item in form['items'][team]}
        if len(owners) != sum(len(items) for items in form['items']):
            raise Refused('Each item can belong to only one team')
        settings = {'fighters': fighters, 'stage': int(form['stage']), 'items': [int(item) for item in owners], 'item_owners': owners,
                    'item_frequency': form['frequency'] if owners else 'off', 'stocks': int(form['stocks']), 'minutes': 8, 'team_attack': True}
        Match.from_dict(settings)
    except (KeyError, TypeError, ValueError, IndexError) as error:
        raise Refused(f'That match is not possible: {error}') from error
    return settings


def refuse_if_busy():
    if jobs.is_watching():
        raise Refused('A match is already playing')
    if jobs.league_on():
        raise Refused('League matches are on. Turn them off first')


def refuse_video():
    if not stream.view()['installed']:
        raise Refused('OBS is missing from this PC, so no video can be saved')
    if not stream.room():
        raise Refused(f'Less than {stream.ROOM_GB} GB is free on this PC. Delete some videos first')


def open_videos(_):
    stream.RECORDINGS.mkdir(parents=True, exist_ok=True)
    os.startfile(stream.RECORDINGS)


def play(form):
    settings = match_settings(form)
    refuse_if_busy()
    record = form.get('record') is True
    if record:
        refuse_video()
    jobs.start_watch(settings, bool(form.get('fullscreen')), record)


def stop_match(_):
    if not jobs.is_watching():
        raise Refused('No match is playing')
    jobs.stop_watch()


def start_balance(form):
    refuse_if_busy()
    if jobs.balance():
        raise Refused('Balance games are already running')
    try:
        jobs.start_balance(form['until'])
    except (KeyError, TypeError, ValueError) as error:
        raise Refused('Choose a stop time') from error


def stop_balance(_):
    running, watch = jobs.balance(), jobs.watching()
    if watch and watch.get('resume') and jobs.is_watching() or jobs.league_on():
        raise Refused('They are already paused for the match')
    if not running:
        raise Refused('Balance games are not running')
    jobs.stop(running)


def league():
    link = connection.load()
    return {'site': link['web'] if link else connection.SITE, 'connected': bool(link), 'screens': screens(), 'stream': stream.view()}


def teams():
    link = connection.load()
    try:
        return connection.teams(link) if link else []
    except (OSError, ValueError) as error:
        raise Refused('The live site didn’t answer. Try again in a minute') from error


def connect(form):
    if jobs.league_on():
        raise Refused('Turn off league matches first')
    try:
        link = connection.read_code(str(form.get('code', '')))
        service.Api(link['api'], link['token']).post('/runner/heartbeat', {'status': 'online'})
    except ValueError as error:
        raise Refused(str(error)) from error
    except service.ApiError as error:
        raise Refused('The site didn’t accept that code. Get a new one') from error
    except service.CONNECTION_ERRORS as error:
        raise Refused('The live site didn’t answer. Try again in a minute') from error
    connection.save(link)


def test_seasons():
    """Test seasons that can be played, from the live site and from this PC's test site when it is open."""
    link, found = connection.load(), []
    if testsite.on():
        here = connection.load(test=True)
        try:
            found = [{**s, 'name': f"{s['name']} (test site)", 'testSite': True} for s in service.Api(here['api'], here['token']).post('/runner/rehearsal/list', timeout=5)]
        except (service.ApiError, *service.CONNECTION_ERRORS):
            pass  # it is still starting
    if not link and not testsite.on():
        raise Refused('Connect this PC first')
    try:
        return found + (service.Api(link['api'], link['token']).post('/runner/rehearsal/list') if link else [])
    except (service.ApiError, *service.CONNECTION_ERRORS) as error:
        if found:
            return found
        raise Refused('The site could not list test seasons. Check the connection and site version.') from error


def next_segment(form):
    job = jobs.league() or {}
    if not job.get('testSeason') or job.get('state') != 'waiting' or not job.get('cue', {}).get('onAir'):
        raise Refused('Wait for a show segment. Games always play to the end.')
    rehearsal.NEXT.touch()


def start_league(form):
    refuse_if_busy()
    if not connection.load() and not (form.get('testSeason') and testsite.on()):
        raise Refused('Connect this PC to the live site first')
    practice = form.get('practice')
    if practice is not None and (len(practice) != 2 or practice[0] == practice[1] or not all(practice)):
        raise Refused('Choose two different teams')
    screen, sending, record = str(form.get('screen', '')), form.get('stream') is True, form.get('record') is True
    season = form.get('testSeason')
    if season is not None:
        if practice is not None or screen == 'hidden' or not season:
            raise Refused('Select a test season and a screen, recording or stream')
        if sending and form.get('testYouTube') is not True:
            raise Refused('Select YouTube explicitly for this rehearsal')
        chosen = next((s for s in test_seasons() if s['id'] == season), None)
        if not chosen:
            raise Refused('Choose an active, unpaused test season')
    if screen == 'hidden' and (sending or record):
        raise Refused('A hidden match has no picture. Choose a screen, or “Off screen”')
    if record:
        refuse_video()
    if sending:
        kept = stream.view()
        if not (kept['installed'] and kept['key'] and (kept['video'] or youtube.connected())):
            raise Refused('Save the YouTube link and stream key first')
    elif screen == 'offscreen' and not record:
        raise Refused('Turn on the YouTube stream or the video, or choose a screen')
    if season is not None:
        jobs.start_league(screen, None, sending, record, test_season=season, games_only=form.get('gamesOnly') is True, test_site=chosen.get('testSite') is True)
    else:
        jobs.start_league(screen, practice, sending, record)


def stop_league(form):
    if not jobs.league_on():
        raise Refused('League matches are not on')
    now, sending = form.get('now') is True, jobs.league().get('stream')
    season = jobs.league().get('testSeason')
    jobs.stop_league(now)
    if now and season:
        link = connection.load(jobs.league().get('testSite') is True)
        if sending:
            stream.forget_key()
        try:
            service.Api(link['api'], link['token']).post('/runner/rehearsal/stop', {'season': season}, timeout=5)
        except (service.ApiError, *service.CONNECTION_ERRORS):
            pass  # expires if disconnected
        return
    if now and sending:
        stream.forget_key()
        threading.Thread(target=take_video_down, daemon=True).start()


def take_video_down():
    """The program that would have told the site was ended."""
    link = connection.load()
    try:
        service.Api(link['api'], link['token']).post('/runner/video', {'videoId': None})
    except (service.ApiError, *service.CONNECTION_ERRORS) as error:
        print(f'The site still shows the video: {error}')


def set_stream(form):
    if jobs.league_on():
        raise Refused('Turn off league matches first')
    changes, itself = {}, youtube.connected()  # lives are made without anyone, unless a link is pasted
    try:
        if itself and not str(form.get('video') or '').strip():
            changes.update(video=None, hand=False)
        else:
            changes['video'] = stream.video_id(str(form.get('video', '')))
            if itself and changes['video'] != stream.load().get('video'):
                changes['hand'] = True
        changes['delay'] = int(form.get('delay', stream.DELAY))
    except ValueError as error:
        raise Refused('Copy the link from YouTube again' if 'video' not in changes else 'The delay is a number of seconds') from error
    if not 0 <= changes['delay'] <= stream.MAX_DELAY:
        raise Refused(f'The delay is 0 to {stream.MAX_DELAY} seconds')
    key = str(form.get('key', '')).strip()
    if key:
        changes['key'] = key
    stream.save(**changes)


def set_nightly(form):
    jobs.set_nightly(form.get('on') is True)


GETS = {'/api/test-seasons': test_seasons, '/api/options': options, '/api/state': state, '/api/stats': stats, '/api/nightly': lambda: {'on': jobs.nightly_on()}, '/api/league': league, '/api/teams': teams}
POSTS = {'/api/league/next': next_segment, '/api/play': play, '/api/stop': stop_match, '/api/balance/start': start_balance, '/api/balance/stop': stop_balance, '/api/nightly': set_nightly,
         '/api/connect': connect, '/api/stream': set_stream, '/api/videos': open_videos, '/api/league/start': start_league, '/api/league/stop': stop_league}


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, body, kind='application/json'):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        for name, value in {'Content-Type': kind, 'Content-Length': len(data), 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY'}.items():
            self.send_header(name, str(value))
        self.end_headers()
        self.wfile.write(data)

    def allowed(self):
        """Other websites open in the browser must not be able to use this page's controls."""
        if self.headers.get('Host') in HOSTS and (self.command == 'GET' or self.headers.get('X-Fantasy-Smash') == '1'):
            return True
        self.reply(403, {'error': 'Not allowed'})
        return False

    def do_GET(self):
        if not self.allowed():
            return
        if self.path == '/api/version':
            return self.reply(200, VERSION.encode(), 'text/plain')
        if self.path in ('/', '/icon.ico'):
            if self.path == '/':
                return self.reply(200, PAGE, 'text/html; charset=utf-8')
            return self.reply(200, (HERE / 'icon.ico').read_bytes(), 'image/x-icon')
        if self.path not in GETS:
            return self.reply(404, {'error': 'Not found'})
        try:
            self.reply(200, GETS[self.path]())
        except Refused as error:
            self.reply(409, {'error': str(error)})

    def do_POST(self):
        if not self.allowed():
            return
        form = json.loads(self.rfile.read(int(self.headers.get('Content-Length') or 0)) or b'{}')
        if self.path == '/api/quit':  # the launcher replaces an old copy; games keep running
            self.reply(200, {'ok': True})
            return threading.Thread(target=self.server.shutdown).start()
        if self.path not in POSTS:
            return self.reply(404, {'error': 'Not found'})
        try:
            with changing:
                POSTS[self.path](form)
            self.reply(200, {'ok': True})
        except (Refused, RuntimeError) as error:
            self.reply(409, {'error': str(error)})

    def log_message(self, *_):
        pass


class Server(ThreadingHTTPServer):
    allow_reuse_address = False  # on Windows, reuse would let two copies share the port


def main():
    jobs.FOLDER.mkdir(parents=True, exist_ok=True)
    if sys.stderr is None:  # pythonw has no console
        sys.stdout = sys.stderr = (jobs.FOLDER / 'server.log').open('a', encoding='utf8', buffering=1)
    with Server(('127.0.0.1', PORT), Handler) as server:
        server.serve_forever()


if __name__ == '__main__':
    main()
