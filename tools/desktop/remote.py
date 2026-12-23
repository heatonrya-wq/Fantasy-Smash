"""Lets admins run this PC's match nights from the website. The PC asks the site for its orders; nothing connects to the PC.

Only the orders in ORDERS exist, and each goes through the same checks as the buttons in the League matches window.
"""
import queue
import threading

import connection
import jobs
import server
import service
import stream
import youtube

FILE = jobs.FOLDER / 'remote.json'
SOUND = stream.SOUND
SECONDS, RETRY_SECONDS = 4, 20


def allowed():
    """On unless someone turned it off on this PC."""
    return (jobs.read_json(FILE) or {}).get('on') is not False


def allow(on):
    jobs.write_json(FILE, {'on': bool(on)})


def report(panel):
    """What the website shows about this PC. Never the stream key or the site's code."""
    job, kept, sound = jobs.league() or {}, stream.view(), stream.sound()
    return {
        'role': panel.session.role if panel.enabled() else 'Off', 'on': jobs.league_on(),
        'job': {k: job.get(k) for k in ('state', 'error', 'match', 'cue', 'streaming', 'stopping', 'practice', 'testSeason', 'waitingFor')},
        'screens': [{'id': s['id'], 'name': f"Screen {n}{' (main)' if s['primary'] else ''}, {s['width']} × {s['height']}"} for n, s in enumerate(server.screens(), 1)],
        'screen': (jobs.read_json(jobs.FOLDER / 'display.json') or {}).get('screen'),
        'stream': {'installed': kept['installed'], 'key': kept['key'], 'video': kept['video'], 'delay': kept['delay'], 'auto': youtube.connected()},
        'room': stream.room(), 'musicVolume': sound['music'], 'loudness': sound['games'],
    }


def settings(data):
    if data.get('keyLost'):
        raise server.Refused('The stream key was lost on the way. Send it again')
    if {'video', 'delay', 'key'} & set(data):
        kept = stream.view()
        server.set_stream({'video': data.get('video') or kept['video'] or '', 'delay': data.get('delay', kept['delay']), 'key': data.get('key', '')})
    if {'musicVolume', 'loudness'} & set(data):
        stream.save_sound(data.get('musicVolume'), data.get('loudness'))


class Remote:
    """A thread talks to the site. The panel runs the orders, because starting a night belongs to the app's own thread."""

    def __init__(self, panel):
        self.panel = panel
        self.orders, self.done = queue.Queue(), queue.Queue()
        self.stop = threading.Event()
        self.unsent = []

    def start(self):
        threading.Thread(target=self.run, daemon=True).start()

    def run(self):
        while not self.stop.is_set():
            wait = SECONDS
            link = connection.load() if allowed() else None
            if link:
                try:
                    self.ask(service.Api(link['api'], link['token']))
                except (service.ApiError, *service.CONNECTION_ERRORS):
                    wait = RETRY_SECONDS  # an older site, a replaced code or no internet
                except Exception as error:  # noqa: BLE001 - the app and its matches go on without the website
                    print(f'Website orders: {type(error).__name__}: {error}')
                    wait = RETRY_SECONDS
            self.stop.wait(wait)

    def ask(self, api):
        while not self.done.empty():
            self.unsent.append(self.done.get())
        answer = api.post('/runner/orders', {'state': report(self.panel), 'done': self.unsent}, timeout=15)
        self.unsent = []
        for order in answer['orders']:
            self.orders.put(order)

    def poll(self):
        """From the app's own thread."""
        while not self.orders.empty():
            order = self.orders.get()
            if not allowed():
                self.finish(order['id'], 'Website control was turned off on the PC')
                continue
            try:
                later = ORDERS[order['kind']](self.panel, order['data'], lambda error=None, number=order['id']: self.finish(number, error))
            except KeyError:
                self.finish(order['id'], 'This PC needs an app update for that')
            except Exception as error:  # noqa: BLE001 - said on the website
                self.finish(order['id'], str(error) or type(error).__name__)
            else:
                if later is not LATER:
                    self.finish(order['id'])

    def finish(self, number, error=None):
        self.done.put({'id': number, 'error': error})


LATER = object()  # the order says itself when it is done


def in_background(work, finished):
    """For orders that wait for the internet, so the app's window never freezes."""
    def run():
        try:
            work()
        except Exception as error:  # noqa: BLE001
            finished(str(error) or type(error).__name__)
        else:
            finished()
    threading.Thread(target=run, daemon=True).start()
    return LATER


def form(data):
    return {k: data[k] for k in ('screen', 'stream', 'record')}


def rehearsal(panel, data, finished):
    panel.available()
    # The admin chose the stream for this rehearsal on the website, which is what this asks for.
    chosen = panel.checked(form(data)) | {'testSeason': data['season'], 'testYouTube': data['stream']}
    return in_background(lambda: server.start_league(chosen), finished)


def stop(panel, data, _):
    if not (panel.enabled() or jobs.league_on()):
        raise server.Refused('Nothing is on')
    panel.stop(data['now'])


ORDERS = {
    'league': lambda panel, data, _: panel.begin('league', form(data)),
    'practice': lambda panel, data, _: panel.begin('practice', form(data) | {'practice': [data['home'], data['away']]}),
    'rehearsal': rehearsal,
    'stop': stop,
    'next': lambda panel, data, _: server.next_segment({}),
    'settings': lambda panel, data, finished: in_background(lambda: settings(data), finished),
}
