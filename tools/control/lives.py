"""Keeps the channel's lives as the site wants them, and gives each show its own. youtube.py does the talking to YouTube."""

import threading
import time

import connection
import service
import stream
import youtube

SECONDS = 60
SHOW_SECONDS = 45  # how long a show waits while another program makes its live
RETRY_SECONDS = 120
START_SECONDS = 20  # YouTube starts a live by itself a few seconds after the video arrives. After this it's told to
EMBED_TRIES = 3
OFFLINE = (service.ApiError, *service.CONNECTION_ERRORS)


def told(live, **more):
    return {'id': live['id'], **more}


def made(live, video, **more):
    return told(live, video=video, title=live['title'], startsAt=live['startsAt'], **more)


def do(work):
    """One piece of work for the site. Returns what came of it."""
    try:
        if work['do'] == 'create':
            return made(work, youtube.create(work))
        if work['do'] == 'update':
            return made(work, work['video']) if youtube.update(work) else told(work, state='lost')
        if work['do'] == 'end':
            return told(work, state='ended' if youtube.finish(work) else 'unused')
        if work['do'] == 'remove':
            youtube.remove(work)
            return told(work, state='removed')
        return told(work, error='This PC needs an app update for that')
    except youtube.Problem as error:
        return told(work, error=str(error))


class Worker:
    """Runs as long as the app is open, so tomorrow's live is made without anyone asking."""

    def __init__(self):
        self.problem, self.done = None, []
        self.stop, self.now = threading.Event(), threading.Event()

    def start(self):
        threading.Thread(target=self.run, daemon=True).start()

    def words(self):
        """For the app's window."""
        return self.problem or youtube.channel() or ''

    def run(self):
        while not self.stop.is_set():
            try:
                link = connection.load()
                if link:
                    self.once(service.Api(link['api'], link['token']))
            except OFFLINE:
                pass  # an older site or no internet. What was done is told next time
            except Exception as error:  # noqa: BLE001 - the app goes on without it
                print(f'YouTube lives: {type(error).__name__}: {error}')
            self.now.wait(SECONDS)
            self.now.clear()

    def once(self, api):
        signed_in, self.problem = youtube.connected(), None
        if signed_in:
            try:
                youtube.access()
            except youtube.Problem as error:
                self.problem = str(error)
        for _ in range(5):  # what was done is told at once, and may lead to more
            answer = api.post('/runner/youtube', {'connected': signed_in, 'problem': self.problem, 'channel': youtube.channel(), 'done': self.done}, timeout=30)
            self.done = [do(work) for work in answer['work']]
            self.problem = self.problem or next((d['error'] for d in self.done if d.get('error')), None)
            if not self.done:
                return


class ShowLive:
    """The live of the show this PC is streaming. A problem is a sentence in `problem`, never an exception."""

    def __init__(self, api, kind, season=None):
        self.api, self.kind, self.season = api, kind, season
        self.live = self.problem = None
        self.started = False  # YouTube has it on air
        self.tries, self.next = 0, 0

    def tell(self, *done):
        try:
            self.api.post('/runner/youtube', {'done': list(done)}, timeout=30)
        except OFFLINE as error:
            print(f'The site doesn’t know about the live: {error}')

    def ask(self, over=None):
        deadline = time.monotonic() + SHOW_SECONDS
        while True:
            answer = self.api.post('/runner/youtube/show', {'kind': self.kind, 'season': self.season, **({'over': over} if over else {})}, timeout=30)
            if not answer['busy']:
                return answer['live']
            if time.monotonic() > deadline:
                raise youtube.Problem('Another PC is still making the YouTube live')
            time.sleep(3)

    def open(self):
        """Get this show's live ready for the stream. Returns its video, or None."""
        live = None
        self.next = time.monotonic() + RETRY_SECONDS
        try:
            live = self.ask()
            if live is None:  # an admin pasted a link on the website
                self.problem, self.next = None, float('inf')
                return None
            for _ in range(3):
                video = live['video'] or youtube.create(live)
                live = {**live, 'video': video}
                self.tell(made(live, video))  # before anything else can go wrong
                phase = youtube.attach(live)
                if phase and phase not in youtube.OVER:
                    break
                live = self.ask(over=live['id'])  # ended or deleted in YouTube Studio
            else:
                raise youtube.Problem('YouTube ends every live at once')
            self.live, self.problem, self.started, self.tries = live, None, phase == 'live', 0
            self.tell(told(live, state='live'))
            return live['video']
        except youtube.Problem as error:
            self.problem = f'No YouTube live. {error}'
            if live:
                self.tell(told(live, error=str(error)))
        except OFFLINE as error:
            self.problem = 'No YouTube live. The site didn’t answer'
            print(f'{self.problem}: {error}')
        return None

    def check(self, on_air):
        """Called every few seconds during the stream. on_air: how long YouTube has been getting the video."""
        if not self.live or self.started or on_air < START_SECONDS:
            return
        try:
            self.started, self.problem = youtube.go_live(self.live), None
        except youtube.Problem as error:
            if on_air > 3 * START_SECONDS:
                self.problem = str(error)

    def fix_embedding(self):
        """True if YouTube was asked to allow it again."""
        if not self.live or self.tries >= EMBED_TRIES:
            return False
        self.tries += 1
        try:
            youtube.allow_embedding(self.live)
            return True
        except youtube.Problem as error:
            print(f'Embedding: {error}')
            return False

    def close(self):
        """The show is over."""
        live, self.live, self.problem = self.live, None, None
        if live:
            try:
                ended = youtube.finish(live)
                if not ended:  # it never went on air
                    youtube.remove(live)
                self.tell(told(live, state='ended' if ended else 'removed'))
            except youtube.Problem as error:
                print(f'The live is ended later: {error}')  # the site asks for it again, because the stream stopped
