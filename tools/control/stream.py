"""Send matches to YouTube with a private copy of OBS that can see only the game window, its sound, two of the site's pages and one folder of music.

OBS gets its whole setup from here each time it starts, so nothing added by hand lasts. stream_guard.lua runs inside OBS, carries out
requests and stops the stream if anything else could be shown. The stream key is kept encrypted for this Windows account.
"""

import json
import random
import re
import shutil
import subprocess
import threading
import time
import urllib.parse

import pywintypes
import win32crypt

import jobs
from background import BackgroundProcess

OBS = jobs.ROOT / '.runner-local' / 'obs' / 'app'
PROGRAM = OBS / 'bin' / '64bit' / 'obs64.exe'
FOLDER = jobs.FOLDER / 'stream'
SECRETS = jobs.FOLDER / 'stream.bin'
MUSIC = jobs.FOLDER / 'music'  # plays between games. Any files put here are used
MUSIC_KINDS = {'.mp3', '.m4a', '.ogg', '.opus', '.flac', '.wav'}
MUSIC_VOLUME = 0.35
GUARD = jobs.ROOT / 'tools' / 'control' / 'stream_guard.lua'
NAME = 'FantasySmash'
GAME_PROGRAM = 'Slippi_Dolphin_worker2.exe'  # league.py plays with worker 2. Nothing else on this PC has this name.
GAME = f'Fantasy Smash:none:{GAME_PROGRAM}'  # OBS matches on the program alone, because of EXACT_PROGRAM
EXACT_PROGRAM = 2
FASTEST = 3  # how often OBS tries to attach to the game
AWAY = -5000.0  # outside the picture, where the game waits until its match is on
LOUDER = 3.0  # the game's loudest moments measured 18 dB below full, which is too quiet next to other videos
DELAY = 15  # seconds the video is behind the game, until someone measures it
MAX_DELAY = 120
START_SECONDS, CHECK_SECONDS, RETRY_SECONDS = 60, 2, 30


def video_id(link):
    """The 11-character ID in a YouTube link. Raises ValueError if there isn't one."""
    link = link.strip()
    parts = urllib.parse.urlsplit(link if '//' in link else f'https://{link}')
    host, path = (parts.hostname or '').removeprefix('www.').removeprefix('m.'), parts.path.strip('/').split('/')
    found = None
    if host == 'youtu.be':
        found = path[0]
    elif host == 'studio.youtube.com' and path[0] == 'video' and len(path) > 1:
        found = path[1]
    elif host in ('youtube.com', 'youtube-nocookie.com'):
        found = path[1] if path[0] in ('live', 'embed') and len(path) > 1 else urllib.parse.parse_qs(parts.query).get('v', [''])[0]
    if not found or not re.fullmatch(r'[\w-]{11}', found, re.ASCII):
        raise ValueError('That isn’t a link to a YouTube video')
    return found


def load():
    try:
        return json.loads(win32crypt.CryptUnprotectData(SECRETS.read_bytes(), None, None, None, 0)[1])
    except (OSError, ValueError, pywintypes.error):
        return {}


def save(**changes):
    kept = {**load(), **changes}
    SECRETS.parent.mkdir(parents=True, exist_ok=True)
    SECRETS.write_bytes(win32crypt.CryptProtectData(json.dumps(kept).encode(), 'Fantasy Smash', None, None, None, 0))


def view():
    """What the page may know. Never the key itself."""
    kept = load()
    return {'installed': PROGRAM.exists(), 'key': bool(kept.get('key')), 'video': kept.get('video'), 'delay': kept.get('delay', DELAY)}


def graphics_card_encodes():
    """Whether OBS can use the graphics card for the video. It needs a recent NVIDIA driver. Without it the processor does the work, at a smaller size."""
    try:
        found = subprocess.run([PROGRAM.with_name('obs-nvenc-test.exe')], capture_output=True, text=True, timeout=20, cwd=PROGRAM.parent, creationflags=jobs.NO_WINDOW)
        return 'nvenc_supported=true' in found.stdout.replace(' ', '')
    except (OSError, subprocess.TimeoutExpired):
        return False


def source(name, kind, settings, sound=False):
    return {'name': name, 'id': kind, 'versioned_id': kind, 'settings': settings, 'enabled': True, 'muted': sound, 'volume': LOUDER if sound else 1.0, 'mixers': 255 if sound else 0, 'filters': []}


def tracks():
    """The music, in a new order each night. None is fine: the show is just quiet."""
    found = sorted(f for f in MUSIC.glob('*') if f.suffix.lower() in MUSIC_KINDS and f.is_file()) if MUSIC.is_dir() else []
    random.shuffle(found)
    return [f.resolve().as_posix() for f in found]


def scene(web):
    """Like the TV: the scoreboard page, the game over its empty 4:3 space, and the pop-ups over both. Between games the game is off, so menus are never seen or heard, and OBS leaves them alone."""
    pages = {'scoreboard': f'{web}/live?tv', 'popups': f'{web}/live/overlay'}

    def page(url):
        return {'url': url, 'width': 1920, 'height': 1080, 'fps': 60, 'shutdown': False, 'restart_when_active': False, 'reroute_audio': True, 'is_local_file': False, 'webpage_control_level': 0}

    sources = [
        source('Scoreboard', 'browser_source', page(pages['scoreboard'])),
        source('Game', 'game_capture', {'capture_mode': 'window', 'window': GAME, 'priority': EXACT_PROGRAM, 'capture_cursor': False, 'capture_overlays': False, 'capture_audio': False, 'hook_rate': FASTEST}),
        source('Pop-ups', 'browser_source', page(pages['popups'])),
        source('Game sound', 'wasapi_process_output_capture', {'window': GAME, 'priority': EXACT_PROGRAM}, sound=True)]
    music = tracks()
    if music:  # the guard fades it in and out, and goes on to the next track
        sources.append({**source('Music', 'ffmpeg_source', {'is_local_file': True, 'local_file': music[0], 'looping': len(music) == 1, 'restart_on_activate': False, 'close_when_inactive': False}), 'volume': 0.0, 'mixers': 255})
    items = [{'name': s['name'], 'id': n, 'visible': s['name'] != 'Game', 'locked': True, 'pos': {'x': AWAY if s['name'] == 'Game' else 0.0, 'y': 0.0}, 'scale': {'x': 1.0, 'y': 1.0}, 'align': 5,
              'bounds_type': 2, 'bounds_align': 0, 'bounds': {'x': 1440.0 if s['name'] == 'Game' else 1920.0, 'y': 1080.0}} for n, s in enumerate(sources, 1)]
    sources.append({'name': 'Match', 'id': 'scene', 'versioned_id': 'scene', 'settings': {'id_counter': len(items), 'custom_size': False, 'items': items}, 'enabled': True, 'mixers': 0, 'filters': []})
    script = {'path': GUARD.as_posix(), 'settings': {'folder': FOLDER.as_posix(), 'game': GAME, 'music': [{'path': path} for path in music], 'music_volume': MUSIC_VOLUME, **pages}}
    return {'name': NAME, 'current_scene': 'Match', 'current_program_scene': 'Match', 'scene_order': [{'name': 'Match'}], 'sources': sources, 'groups': [], 'transitions': [],
            'modules': {'scripts-tool': [script]}}


def prepare(web, key):
    """Write OBS's whole setup, replacing whatever was there."""
    config = OBS / 'config' / 'obs-studio'
    for attempt in range(25):
        try:
            if config.exists():
                shutil.rmtree(config)
            break
        except PermissionError:  # Windows is still closing the last copy
            if attempt == 24:
                raise
            time.sleep(0.2)
    profile, scenes = config / 'basic' / 'profiles' / NAME, config / 'basic' / 'scenes'
    profile.mkdir(parents=True)
    scenes.mkdir(parents=True)
    # OBS's own remote control stays off, so nothing on the network can reach it.
    remote = config / 'plugin_config' / 'obs-websocket'
    remote.mkdir(parents=True)
    (remote / 'config.json').write_text(json.dumps({'server_enabled': False, 'first_load': False}))
    shared = '[General]\nFirstRun=true\nEnableAutoUpdates=false\n'
    (config / 'global.ini').write_text(shared)
    (config / 'user.ini').write_text(f'{shared}ConfirmOnExit=false\n[Basic]\nProfile={NAME}\nProfileDir={NAME}\nSceneCollection={NAME}\nSceneCollectionFile={NAME}\nConfigOnNewProfile=false\n'
                                     '[BasicWindow]\nSysTrayEnabled=true\nSysTrayWhenStarted=true\nPreviewEnabled=false\nWarnBeforeStartingStream=false\nWarnBeforeStoppingStream=false\n')
    card = graphics_card_encodes()
    width, height, rate, encoder = (1920, 1080, 6000, 'nvenc') if card else (1280, 720, 4000, 'x264')
    (profile / 'basic.ini').write_text(
        f'[General]\nName={NAME}\n[Output]\nMode=Simple\nDynamicBitrate=true\nReconnect=true\nRetryDelay=2\nMaxRetries=60\n'
        f'[SimpleOutput]\nStreamEncoder={encoder}\nUseAdvanced=true\nPreset=superfast\nVBitrate={rate}\nABitrate=160\nFilePath={(FOLDER / "recordings").as_posix()}\nRecQuality=Stream\nRecFormat2=hybrid_mp4\n'
        f'[Video]\nBaseCX=1920\nBaseCY=1080\nOutputCX={width}\nOutputCY={height}\nFPSType=0\nFPSCommon=60\n[Audio]\nSampleRate=48000\nChannelSetup=Stereo\n')
    (profile / 'service.json').write_text(json.dumps({'type': 'rtmp_custom', 'settings': {'server': 'rtmps://a.rtmps.youtube.com:443/live2', 'key': key, 'use_auth': False}}))
    (scenes / f'{NAME}.json').write_text(json.dumps(scene(web)))
    (FOLDER / 'recordings').mkdir(parents=True, exist_ok=True)
    return profile / 'service.json'


class Stream:
    """OBS while it is needed. A match never depends on it: every problem ends up in `state`, not in an exception."""

    def __init__(self, web, key, record=False):
        self.web, self.key, self.record = web, key, record  # record: to a file here instead of YouTube, for testing
        self.process = self.secret = None
        self.want = {'stream': False, 'record': False, 'near': False, 'game': False}
        self.state, self.error = 'off', None
        self.lock, self.closed = threading.RLock(), threading.Event()
        self.started = 0

    def start(self):
        if self.state != 'off':
            return
        self.want['record' if self.record else 'stream'] = True
        self.state = 'starting'
        self.closed.clear()
        threading.Thread(target=self._watch, daemon=True).start()

    def attach(self):
        """Get hold of the game just before its match starts, so the stream has the countdown. People don't see it yet."""
        self._ask(near=True)

    def show_game(self, on):
        self._ask(game=on, near=False)

    def stop(self):
        """End the stream, then OBS."""
        if self.state == 'off':
            return
        self._ask(stream=False, record=False, near=False, game=False)
        deadline = time.monotonic() + 15
        while self._running() and time.monotonic() < deadline:
            status = jobs.read_json(FOLDER / 'status.json') or {}
            if not status.get('streaming') and not status.get('recording'):
                break
            time.sleep(0.2)
        self.closed.set()
        with self.lock:
            self._close()
            self.state = 'off'

    def _running(self):
        return self.process is not None and self.process.poll() is None

    def _ask(self, **changes):
        with self.lock:
            self.want.update(changes)
            jobs.write_json(FOLDER / 'want.json', self.want)

    def _open(self):
        with self.lock:
            self._close()
            (FOLDER / 'status.json').unlink(missing_ok=True)
            self.secret = prepare(self.web, self.key)
            self._ask()
            self.process = BackgroundProcess([PROGRAM, '--portable', '--multi', '--minimize-to-tray', '--disable-updater', '--disable-missing-files-check',
                                              '--profile', NAME, '--collection', NAME, '--scene', 'Match'], window=True, folder=PROGRAM.parent)
            self.started = time.monotonic()

    def _close(self):
        if self.process:
            self.process.kill_all()
            self.process.wait()
            self.process = None
        if self.secret:
            self.secret.unlink(missing_ok=True)  # the key only lies open while OBS runs
            self.secret = None

    def _watch(self):
        while not self.closed.is_set():
            try:
                if not self._running() and (not self.started or time.monotonic() - self.started > RETRY_SECONDS):
                    self._open()
                self._read()
            except Exception as error:  # noqa: BLE001
                self.state, self.error = 'failed', f'{type(error).__name__}: {error}'
            self.closed.wait(CHECK_SECONDS)

    def _read(self):
        status = jobs.read_json(FOLDER / 'status.json') or {}
        if status.get('problem'):
            self.state, self.error = 'blocked', status['problem']
        elif self._running() and (status.get('streaming') or status.get('recording')):
            self.state, self.error = 'live', None
        elif time.monotonic() - self.started > START_SECONDS:
            self.state, self.error = 'failed', 'YouTube isn’t getting the video. Check the stream key and the internet connection'
