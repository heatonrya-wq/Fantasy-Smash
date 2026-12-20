"""A game that exists only for tests. It plays a scripted match into a trace, the way a real game's memory reader will."""

import queue
import random
import threading
from pathlib import Path

import match_trace as trace
from adapter import GameAdapter, GameFailed
from games import sha256


class FakeAdapter(GameAdapter):
    game_id = 'fake'

    def __init__(self, image, seconds=0.0, fail=False, **_):
        self.image, self.seconds, self.fail = Path(image), seconds, fail
        self.thread = self.path = None
        self.states = queue.Queue()

    def launch(self):
        if not self.image.is_file():
            raise FileNotFoundError(self.image)
        return {'runtimeBuild': 'fake', 'gameImageSha256': sha256(self.image)}

    def setup_match(self, settings, folder):
        self.close()
        self.path = Path(folder) / 'Game.trace.jsonl'
        read = {'stage': settings['stage'], 'stocks': settings['stocks'],
                'fighters': [{k: f[k] for k in ('character', 'level', 'team')} for f in settings['fighters']]}
        writer = trace.TraceWriter(self.path, 'fake', settings, read, measures=('item',))
        self.thread = threading.Thread(target=self._play, args=(writer, settings), daemon=True)
        self.thread.start()

    def _play(self, writer, settings):
        """Team 1 knocks out team 0 one stock at a time. Every fourth knockout is a self-destruct."""
        rand = random.Random(settings.get('seed', 0))
        fighters = [{'stocks': settings['stocks'], 'percent': 0.0, 'hitBy': None, 'item': False} for _ in settings['fighters']]
        victims = [i for i, f in enumerate(settings['fighters']) if f['team'] == 0]
        attackers = [i for i, f in enumerate(settings['fighters']) if f['team'] == 1]
        frame, knocked = 0, 0
        while any(fighters[v]['stocks'] for v in victims):
            victim = next(v for v in victims if fighters[v]['stocks'])
            for _ in range(3):
                frame += 60
                fighters[victim] = {**fighters[victim], 'percent': fighters[victim]['percent'] + rand.randint(20, 40), 'hitBy': rand.choice(attackers)}
                self.states.put(writer.sample(frame, [dict(f) for f in fighters]))
            knocked += 1
            frame += 60 if knocked % 4 else 700  # long enough that nobody gets the credit
            fighters[victim] = {'stocks': fighters[victim]['stocks'] - 1, 'percent': 0.0, 'hitBy': None, 'item': False}
            self.states.put(writer.sample(frame, [dict(f) for f in fighters]))
            if self.fail and knocked == 2:
                writer.file.close()
                self.states.put(None)
                return
        self.states.put(writer.end(frame + 60, 'stocks'))
        self.states.put(None)

    def follow(self, folder):
        while (state := self.states.get()) is not None:
            yield state

    def wait_for_end(self):
        self.thread.join()
        if trace.finished(self.path.parent) is None:
            raise GameFailed('The test game stopped part-way')
        return self.path

    def finished_recording(self, folder):
        return trace.finished(folder)

    def extract_stats(self, recording):
        return trace.read(recording)[1]

    def verify(self, recording, settings):
        return trace.mismatches(trace.read(recording)[0], settings)

    def close(self):
        if self.thread:
            self.thread.join()
            self.thread = None
