"""The best knockouts of a match, shown on the stream after it.

OBS keeps the last few seconds in memory. A moment after each knockout it saves them, and after the match it plays the best three,
with a title, a curtain between them and who did what, which the site draws (apps/web/components/reel.tsx).
Nothing here can hold up a match: without clips the stream just stays on the result.
"""

import threading
import time

AFTER_SECONDS = 2.5  # how long a clip goes on after its knockout
MOST_SECONDS = 5  # knockouts close together share a clip, up to this long after the first. stream.py's CLIP_MEMORY_SECONDS leaves room for what came before
SHOWN = 3
RESULT_FIRST_SECONDS = 15  # people see the result before the clips


def worth(event):
    """How good a knockout is to watch again. Self-destructs and knocked-out partners are left out."""
    if event['killer'] is None or event['teamKill']:
        return 0
    percent = event['percent']
    return 1 + 4 * event['spike'] + 2 * event['itemKo'] + 1.5 * (event['blastZone'] == 'star') + (2 if percent < 60 else 1 if percent < 90 else 0)


def how(event):
    """What the pop-ups on the site call this knockout (look in apps/web/components/pop-ups.tsx)."""
    if event['spike']:
        return 'Spike'
    if event['itemKo']:
        return 'Item KO'
    if event.get('screenKo'):
        return 'Screen KO'
    return {'side': 'Blast KO', 'bottom': 'Pit KO', 'top': 'Sky KO', 'star': 'Star KO'}.get(event['blastZone'], 'KO')


def decided(state):
    """Whether the last knockout ended the game: the fighter it took and their partner have no stocks left. When time runs out, it didn't."""
    lines = state.get('lines') or []
    team = next((line.get('teamId') for line in lines if line['playerIndex'] == state['events'][-1].get('victim')), None)
    return team is not None and all(line.get('stocks_remaining') == 0 for line in lines if line.get('teamId') == team)


class Highlights:
    def __init__(self, stream):
        self.stream, self.lock = stream, threading.RLock()
        self.clips, self.game, self.seen, self.pending, self.timer, self.ports = [], None, 0, None, None, {}
        self.showing, self.shown = None, False
        self.match = None  # whose clips these are, so a match that goes on after a restart still has them

    def begin(self, game, ports=None, match=None):
        """A game is about to start. One that failed is played again, so what was kept of it goes."""
        with self.lock:
            self._drop()
            if self.showing:
                self.showing.cancel()
            if game == 1:
                self.clips = []
                self.stream.clear_clips()
            elif match and match != self.match:  # this program has just started, or another match went on
                self.clips = self.stream.clip_list(match)
            self.match = match
            self.clips = [clip for clip in self.clips if clip['game'] != game]
            self.game, self.seen, self.ports = game, 0, ports or {}

    def watch(self, game, state):
        """Called with everything known about the game so far, each time something changed."""
        with self.lock:
            if game != self.game:
                return
            events, self.seen = state['events'][self.seen:], max(self.seen, len(state['events']))
            players = {line['playerIndex']: self.ports.get(str(line['port'])) for line in state.get('lines', [])}
            for event in events:
                if worth(event):
                    self._add(worth(event), self._told(event, players))
            if state['done'] and state['events'] and worth(state['events'][-1]) and self.clips and decided(state):
                self.clips[-1]['worth'] += 4  # it won the game
                self.clips[-1]['won'] = True
            if state['done']:
                self.flush()  # the game is about to leave the picture
                self._write()

    @staticmethod
    def _told(event, players):
        """Who knocked out whom, or None if this PC doesn't know the fighters."""
        killer, victim = (players.get(event.get(who)) for who in ('killer', 'victim'))
        if not killer or not victim:
            return None
        return {'killer': {'slug': killer['character'], 'side': killer['team']}, 'victim': {'slug': victim['character'], 'side': victim['team']}, 'percent': event['percent'], 'how': how(event)}

    def _add(self, points, told=None):
        now = time.monotonic()
        if self.pending and now - self.pending['at'] < MOST_SECONDS - AFTER_SECONDS:
            self.pending['worth'] += points + 2  # two at once
            self.pending['kos'] += [told] if told else []
            self.timer.cancel()
        else:
            self.flush()
            self.pending = {'game': self.game, 'at': now, 'worth': points, 'won': False, 'kos': [told] if told else []}
            self.clips.append(self.pending)
        self.timer = threading.Timer(AFTER_SECONDS, self.flush)
        self.timer.daemon = True
        self.timer.start()

    def flush(self):
        """Save the clip that is waiting, if any. Also called just before the game leaves the picture."""
        with self.lock:
            clip, self.pending = self.pending, None
            if clip:
                self.timer.cancel()
                clip['number'] = self.stream.save_clip()
                self._write()

    def _write(self):
        if self.match:
            self.stream.keep_clip_list(self.match, [clip for clip in self.clips if 'number' in clip])

    def _drop(self):
        if self.pending:
            self.timer.cancel()
            self.clips.remove(self.pending)
            self.pending = None

    def best(self, kept=None):
        """The clips worth showing, in the order they happened. kept: the numbers that really have a file, so a lost clip makes room for the next best."""
        saved = [clip for clip in self.clips if 'number' in clip and (kept is None or clip['number'] in kept)]
        chosen = sorted(saved, key=lambda clip: -clip['worth'])[:SHOWN]
        return [clip for clip in saved if clip in chosen]

    def hide(self):
        """The result is gone, so its clips go too."""
        if self.shown:
            self.shown = False
            self.showing.cancel()
            self.stream.stop_clips()

    def waiting(self):
        """Whether the clips are still to come: the result is up and they haven't been asked for yet."""
        return bool(self.shown and self.showing and self.showing.is_alive())

    def show(self):
        """The match is over: play the best ones once people have seen the result."""
        self.shown = True
        self.showing = threading.Timer(RESULT_FIRST_SECONDS, lambda: self.stream.play_clips({clip['number']: {key: clip[key] for key in ('game', 'won', 'kos')} for clip in self.best(self.stream.collect_clips())}))
        self.showing.daemon = True
        self.showing.start()
