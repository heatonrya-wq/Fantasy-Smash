"""The match PC drives a single private test clock. Never fall back to the normal queue."""

import time

import jobs
import service

NEXT = jobs.FOLDER / 'next-show-segment'


class Rehearsal(service.Api):
    def __init__(self, link, season, games_only=False):
        super().__init__(link['api'], link['token'])
        self.season, self.games_only = season, games_only  # games only: every countdown, vote and break is passed over
        begun = super().post('/runner/rehearsal/start', {'season': season})
        self.ticket, self.game = begun['ticket'], begun.get('game')  # which emulator the show needs from its opening on
        self.lead = 0  # seconds the PC needs to launch this season's game
        self.last = None
        self.cue = {}
        NEXT.unlink(missing_ok=True)

    def post(self, path, body=None, **options):
        if path == '/runner/jobs/claim':
            now = time.monotonic()
            skip = self.games_only or NEXT.exists()
            NEXT.unlink(missing_ok=True)
            elapsed = 0 if self.last is None else now - self.last
            answer = super().post('/runner/rehearsal/step', {'ticket': self.ticket, 'elapsed': elapsed, 'skip': skip, 'lead': self.lead,
                                                                  **{key: body[key] for key in ('traits', 'finalSmashMeter') if (body or {}).get(key)}}, **options)
            self.last = now if answer['kind'] == 'idle' else None
            self.cue = answer if self.last is not None else {}
            return answer
        if path == '/runner/video':
            path = '/runner/rehearsal/video'
        if path in ('/runner/rehearsal/video', '/runner/heartbeat'):
            body = {**(body or {}), 'ticket': self.ticket}
        return super().post(path, body, **options)

    def wait(self, seconds):
        """Moves the test clock on while a launched game waits for its cue."""
        return super().post('/runner/rehearsal/wait', {'ticket': self.ticket, 'elapsed': seconds}, timeout=10)

    def close(self):
        NEXT.unlink(missing_ok=True)
        super().post('/runner/rehearsal/stop', {'season': self.season}, timeout=10)
