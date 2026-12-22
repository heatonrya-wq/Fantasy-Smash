"""Send matches to YouTube, save them as videos, or both, with a private copy of OBS that can see only the game window, its sound, two of the site's pages, one folder of music and its own clips of the match.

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
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import pywintypes
import win32crypt
from win32com.shell import shell, shellcon

import jobs
from background import BackgroundProcess

OBS = jobs.ROOT / '.runner-local' / 'obs' / 'app'
PROGRAM = OBS / 'bin' / '64bit' / 'obs64.exe'
FOLDER = jobs.FOLDER / 'stream'
SECRETS = jobs.FOLDER / 'stream.bin'
MUSIC = jobs.FOLDER / 'music'  # plays between games. Any files put here are used
MUSIC_KINDS = {'.mp3', '.m4a', '.ogg', '.opus', '.flac', '.wav'}
MUSIC_VOLUME = 0.6
SOUND = jobs.FOLDER / 'sound.json'  # volumes an admin chose, instead of MUSIC_VOLUME and LOUDER
CLIP = 'FantasySmashClip'  # how OBS names a clip, which tells it from a video
CLIP_MEMORY_SECONDS = 11  # the longest clip. OBS can only cut where the video has a whole picture, every 4 seconds, so the shortest is about 7
GUARD = jobs.ROOT / 'tools' / 'control' / 'stream_guard.lua'
NAME = 'FantasySmash'
RECORDINGS = Path(shell.SHGetKnownFolderPath(shellcon.FOLDERID_Videos)) / 'Fantasy Smash'
GAME_PROGRAM = 'Slippi_Dolphin_worker2.exe'  # league.py and play.py play with worker 2. Nothing else on this PC has this name.
GAME = f'Fantasy Smash:none:{GAME_PROGRAM}'  # OBS matches on the program alone, because of EXACT_PROGRAM
CAPTURE = {'melee': GAME, 'ssb64': 'Fantasy Smash:none:EmuHawk.exe', 'smash-remix': 'Fantasy Smash:none:EmuHawk.exe',
           'brawl': 'Fantasy Smash:none:Dolphin.exe', 'project-m': 'Fantasy Smash:none:Dolphin.exe', 'smash4': 'Fantasy Smash:none:Cemu.exe', 'smash4-3ds': 'Fantasy Smash:none:azahar.exe', 'ultimate': 'Fantasy Smash:none:eden.exe'}
WIDE = {'project-m', 'smash4', 'smash4-3ds', 'ultimate'}  # games with a 16:9 picture (games.py, wide); the others are 4:3
EXACT_PROGRAM = 2
FASTEST = 3  # how often OBS tries to attach to the game
AWAY = -5000.0  # outside the picture, where the game waits until its match is on
# How much each game's own sound is raised or lowered, so they are all about as loud (near -16 LUFS). At 3 for every game,
# Melee measured -22 and Ultimate -14.5, and the others went past full and distorted. Smash 4 is worked out from a recording made
# with Cemu's older sound system, which cut 7 dB more.
LOUDER = {'melee': 5.5, 'ssb64': 0.7, 'smash-remix': 0.7, 'brawl': 0.7, 'project-m': 0.7, 'smash4': 4.0, 'smash4-3ds': 0.6, 'ultimate': 2.5}
DELAY = 15  # seconds the video is behind the game, until someone measures it
MAX_DELAY = 120
START_SECONDS, READY_SECONDS, CHECK_SECONDS, RETRY_SECONDS = 60, 40, 2, 30
QUIET_SECONDS = 10  # one unreadable answer from OBS is not a failure
ROOM_GB = 5  # a best of 3 takes about half of one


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


def embeddable(video):
    """Whether YouTube lets other sites play this video: True, False, or None when it can't tell.
    With "Allow embedding" off, the site's live page shows "Video unavailable" instead of the match. YouTube's oEmbed answer says so without a sign-in."""
    if not video:
        return None
    url = 'https://www.youtube.com/oembed?format=json&url=' + urllib.parse.quote(f'https://www.youtube.com/watch?v={video}', safe='')
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'FantasySmash'}), timeout=10) as answer:
            return answer.status == 200
    except urllib.error.HTTPError as error:
        return False if error.code in (401, 403) else None
    except (OSError, ValueError):
        return None


NOT_EMBEDDABLE = 'YouTube won’t play this video on the site. In YouTube Studio open the stream’s Video details, tick “Allow embedding” and save'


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
    return {'installed': PROGRAM.exists(), 'folder': str(RECORDINGS), 'key': bool(kept.get('key')), 'video': kept.get('video'), 'delay': kept.get('delay', DELAY)}


def sound():
    """How loud the music and each game are. The next time OBS starts it uses these."""
    chosen = jobs.read_json(SOUND) or {}
    return {'music': chosen.get('music', MUSIC_VOLUME), 'games': {**LOUDER, **chosen.get('games', {})}}


def save_sound(music=None, games=None):
    chosen = jobs.read_json(SOUND) or {}
    if music is not None:
        chosen['music'] = float(music)
    if games:
        chosen['games'] = {**chosen.get('games', {}), **{game: float(volume) for game, volume in games.items() if game in LOUDER}}
    jobs.write_json(SOUND, chosen)


def room():
    """Whether there is space on the disk to save a night of matches."""
    RECORDINGS.mkdir(parents=True, exist_ok=True)
    return shutil.disk_usage(RECORDINGS).free > ROOM_GB * 1024 ** 3


def forget_key():
    """Delete the key's open copy. OBS's own program does this, unless it was ended."""
    (OBS / 'config' / 'obs-studio' / 'basic' / 'profiles' / NAME / 'service.json').unlink(missing_ok=True)


def graphics_card_encodes():
    """Whether OBS can use the graphics card for the video. It needs a recent NVIDIA driver. Without it the processor does the work, at a smaller size."""
    try:
        found = subprocess.run([PROGRAM.with_name('obs-nvenc-test.exe')], capture_output=True, text=True, timeout=20, cwd=PROGRAM.parent, creationflags=jobs.NO_WINDOW)
        return 'nvenc_supported=true' in found.stdout.replace(' ', '')
    except (OSError, subprocess.TimeoutExpired):
        return False


def source(name, kind, settings, sound=None):
    """sound: how loud, for the game's own sound and its clips. Those start muted, until the guard shows them."""
    return {'name': name, 'id': kind, 'versioned_id': kind, 'settings': settings, 'enabled': True, 'muted': sound is not None, 'volume': 1.0 if sound is None else sound, 'mixers': 0 if sound is None else 255, 'filters': []}


def tracks():
    """The music, in a new order each night. None is fine: the show is just quiet."""
    found = sorted(f for f in MUSIC.glob('*') if f.suffix.lower() in MUSIC_KINDS and f.is_file()) if MUSIC.is_dir() else []
    random.shuffle(found)
    return [f.resolve().as_posix() for f in found]


def clip_folder():
    return FOLDER / 'clips'


def page_url(web, path):
    """A rehearsal uses a read-only ticket in the fragment. The guard checks the full URL."""
    if isinstance(web, dict):
        return web['site'] + path + ('&' if '?' in path else '?') + 'rehearsal#show=' + web['ticket']
    return web + path


def scene(web, clips=False, width=1920, game='melee'):
    """Like the TV: the scoreboard page, the game over its empty 4:3 space, and the pop-ups over both. Between games the game is off, so menus are never seen or heard, and OBS leaves them alone.

    A wide game takes the top 16:9 part of that space, and the page puts the teams under it. Without a site there is only the game. Clips of the match play over the game's empty space, cut down to the game itself, inside the highlights page's frame. width is that of the finished video.
    """
    target = CAPTURE[game]
    wide = game in WIDE
    spots = {'Game': (1440.0, 810.0) if web and wide else (1920.0, 1080.0) if wide else (1440.0, 1080.0), 'Clip': (1440.0, 1080.0)}
    pages = {'scoreboard': page_url(web, '/live?tv'), 'popups': page_url(web, '/live/overlay'), **({'highlights': page_url(web, '/live/highlights')} if clips else {})} if web else {}

    def page(url):
        return {'url': url, 'width': 1920, 'height': 1080, 'fps': 60, 'shutdown': False, 'restart_when_active': False, 'reroute_audio': True, 'is_local_file': False, 'webpage_control_level': 0}

    sources = [
        *([source('Scoreboard', 'browser_source', page(pages['scoreboard']))] if web else []),
        source('Game', 'game_capture', {'capture_mode': 'window', 'window': target, 'priority': EXACT_PROGRAM, 'capture_cursor': False, 'capture_overlays': False, 'capture_audio': False, 'hook_rate': FASTEST}),
        *([source('Pop-ups', 'browser_source', page(pages['popups']))] if web else []),
        *([source('Highlights', 'browser_source', page(pages['highlights']))] if web and clips else []),  # the curtain and the frame around the clips
        source('Game sound', 'wasapi_process_output_capture', {'window': target, 'priority': EXACT_PROGRAM}, sound=sound()['games'][game])]
    if clips:  # the guard chooses the file, and brings it into the picture only while it plays
        sources.insert(2, source('Clip', 'ffmpeg_source', {'is_local_file': True, 'local_file': '', 'looping': False, 'restart_on_activate': False, 'close_when_inactive': False, 'clear_on_media_end': True}, sound=1.0))  # its sound was already raised or lowered
    music = tracks() if web else []
    if music:  # the guard fades it in and out, and goes on to the next track
        sources.append({**source('Music', 'ffmpeg_source', {'is_local_file': True, 'local_file': music[0], 'looping': len(music) == 1, 'restart_on_activate': False, 'close_when_inactive': False}), 'volume': 0.0, 'mixers': 255})
    items = [{'name': s['name'], 'id': n, 'visible': s['name'] != 'Game', 'locked': True, 'pos': {'x': AWAY if s['name'] in ('Game', 'Clip') else 0.0, 'y': 0.0}, 'crop_right': width // 4 if s['name'] == 'Clip' else 0, 'scale': {'x': 1.0, 'y': 1.0}, 'align': 5,
              'bounds_type': 2, 'bounds_align': 0, 'bounds': dict(zip('xy', spots.get(s['name'], (1920.0, 1080.0))))} for n, s in enumerate(sources, 1)]
    sources.append({'name': 'Match', 'id': 'scene', 'versioned_id': 'scene', 'settings': {'id_counter': len(items), 'custom_size': False, 'items': items}, 'enabled': True, 'mixers': 0, 'filters': []})
    script = {'path': GUARD.as_posix(), 'settings': {'folder': FOLDER.as_posix(), 'game': target, 'music': [{'path': path} for path in music], 'music_volume': sound()['music'], 'clips': clip_folder().as_posix() if clips else '', **pages}}
    return {'name': NAME, 'current_scene': 'Match', 'current_program_scene': 'Match', 'scene_order': [{'name': 'Match'}], 'sources': sources, 'groups': [], 'transitions': [],
            'modules': {'scripts-tool': [script]}}


def prepare(web, key, clips=False, game='melee'):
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
    full = 1920 if web or game in WIDE else 1440  # most games alone are 4:3
    width, height, rate, encoder = (full, 1080, 6000, 'nvenc') if card else (full * 2 // 3, 720, 4000, 'x264')
    (profile / 'basic.ini').write_text(
        f'[General]\nName={NAME}\n[Output]\nMode=Simple\nDynamicBitrate=true\nReconnect=true\nRetryDelay=2\nMaxRetries=60\n'
        f'[SimpleOutput]\nStreamEncoder={encoder}\nUseAdvanced=true\nPreset=superfast\nVBitrate={rate}\nABitrate=160\nFilePath={RECORDINGS.as_posix()}\nRecQuality=Stream\nRecFormat2=hybrid_mp4\n'
        f'RecRB={str(clips).lower()}\nRecRBTime={CLIP_MEMORY_SECONDS}\nRecRBSize=64\nRecRBPrefix={CLIP}\n'
        f'[Video]\nBaseCX={full}\nBaseCY=1080\nOutputCX={width}\nOutputCY={height}\nFPSType=0\nFPSCommon=60\n[Audio]\nSampleRate=48000\nChannelSetup=Stereo\n')
    (profile / 'service.json').write_text(json.dumps({'type': 'rtmp_custom', 'settings': {'server': 'rtmps://a.rtmps.youtube.com:443/live2', 'key': key or '', 'use_auth': False}}))
    (scenes / f'{NAME}.json').write_text(json.dumps(scene(web, clips, width, game)))
    RECORDINGS.mkdir(parents=True, exist_ok=True)
    return profile / 'service.json'


class Stream:
    """OBS while it is needed. A match never depends on it: every problem ends up in `state`, not in an exception."""

    def __init__(self, web, key=None, clips=False, game='melee'):
        """Without a key nothing goes to YouTube. Without a site the picture is only the game. With clips, OBS can save and show the last few seconds."""
        self.web, self.key, self.clips = web, key, clips
        self.game = game
        self.name, self.before, self.filing = None, set(), threading.Lock()
        self.process = self.secret = None
        self.want = {'stream': False, 'record': False, 'near': False, 'game': False, 'clip': 0, 'play': 0, 'list': []}
        self.state, self.error = 'off', None
        self.lock, self.closed = threading.RLock(), threading.Event()
        self.started = self.worked = 0  # when OBS was started, and when it last did what was asked
        self.on_air = 0  # since when YouTube has been getting the video without a break, 0 while it isn't
        if clips:  # a match that goes on after a restart has clips already: the new ones are numbered after them
            self.want['clip'] = max(self.collect_clips(), default=0)

    def start(self):
        if self.state != 'off':
            return
        self.want['stream'] = bool(self.key)
        self.state = 'starting'
        self.closed.clear()
        threading.Thread(target=self._watch, daemon=True).start()

    def attach(self):
        """Get hold of the game just before its match starts, so the stream has the countdown. People don't see it yet."""
        self._ask(near=True)

    def show_game(self, on):
        self._ask(game=on, near=False)

    def ready(self):
        """Wait until OBS runs, so a video has the start of its match. False if it doesn't."""
        deadline = time.monotonic() + READY_SECONDS
        while time.monotonic() < deadline and self.state not in ('blocked', 'off'):  # YouTube failing doesn't matter here
            if self._running() and jobs.read_json(FOLDER / 'status.json'):
                return True
            time.sleep(0.2)
        return False

    def record(self, name):
        """Start saving a video of this match, unless it is already being saved."""
        if self.name not in (None, name):
            self.keep()  # the last match never finished
        with self.filing:
            if self.name is None:
                self.name, self.before = name, self._videos()
                self._ask(record=True)

    @staticmethod
    def _videos():
        return {video for video in RECORDINGS.glob('*.mp4') if not video.name.startswith(CLIP)}

    def save_clip(self):
        """Keep the last few seconds. Returns the clip's number."""
        with self.lock:
            self._ask(clip=self.want['clip'] + 1)
            return self.want['clip']

    def collect_clips(self):
        """OBS saves clips next to the videos. Move them to where only this program looks. Returns their files by number."""
        with self.filing:
            clip_folder().mkdir(parents=True, exist_ok=True)
            for line in ((jobs.read_json(FOLDER / 'status.json') or {}).get('clips') or '').splitlines():
                number, _, path = line.partition(' ')
                saved = Path(path)
                if saved.parent == RECORDINGS and saved.name.startswith(CLIP) and saved.exists():
                    try:
                        shutil.move(saved, clip_folder() / f'{int(number)}.mp4')
                    except OSError:
                        pass  # OBS is still closing it
            return {int(file.stem): file for file in clip_folder().glob('*.mp4')}

    def keep_clip_list(self, match, clips):
        """What is known about each clip, so it isn't lost if this program stops during the match."""
        jobs.write_json(FOLDER / 'clips.json', {'match': match, 'clips': clips})

    def clip_list(self, match):
        kept = jobs.read_json(FOLDER / 'clips.json') or {}
        return kept['clips'] if kept.get('match') == match else []

    def clear_clips(self):
        """Delete every clip."""
        self.collect_clips()
        (FOLDER / 'clips.json').unlink(missing_ok=True)
        for file in [*clip_folder().glob('*.mp4'), *RECORDINGS.glob(f'{CLIP}*.mp4')]:
            try:
                file.unlink()
            except OSError:  # still in use. The next match or the end of the night deletes it
                pass

    def play_clips(self, wanted):
        """Play the clips with these numbers over the result. wanted is {number: what the page says about it}, in order."""
        files = self.collect_clips()
        found = [number for number in wanted if number in files]
        if found:
            self._ask(play=self.want['play'] + 1, list=[{'path': files[number].as_posix()} for number in found], about=json.dumps([wanted[number] for number in found]))

    def clip_on(self):
        """Whether OBS is playing a clip now."""
        return bool((jobs.read_json(FOLDER / 'status.json') or {}).get('clip'))

    def stop_clips(self):
        self._ask(play=self.want['play'] + 1, list=[])

    def cut(self):
        """The video ends here."""
        self._ask(record=False)

    def keep(self):
        """End the video and add the match to its file name."""
        with self.filing:
            if self.name is None:
                return
            self.cut()
            time.sleep(1)  # OBS looks at requests five times a second, and answers once
            deadline = time.monotonic() + 15
            while self._running() and time.monotonic() < deadline and (jobs.read_json(FOLDER / 'status.json') or {}).get('recording', True):
                time.sleep(0.2)
            name, self.name = re.sub(r'[<>:"/\\|?*]', '', self.name), None
            for video in self._videos() - self.before:
                for _ in range(20):
                    try:
                        video.rename(video.with_stem(f'{video.stem} {name}'))
                        break
                    except OSError:  # OBS is still closing it
                        time.sleep(0.2)

    def on_air_for(self):
        """How long YouTube has been getting the video without a break, in seconds."""
        return time.monotonic() - self.on_air if self.on_air else 0

    def stop(self):
        """End the stream and the video, then OBS."""
        self.on_air = 0
        if self.state == 'off':
            return
        self.keep()
        self._ask(stream=False, record=False, near=False, game=False)
        deadline = time.monotonic() + 15
        while self._running() and time.monotonic() < deadline:
            status = jobs.read_json(FOLDER / 'status.json') or {}
            if status and not status.get('streaming') and not status.get('recording'):
                break
            time.sleep(0.2)
        self.closed.set()
        with self.lock:
            self._close()
            self.state = 'off'
        if self.clips:
            self.clear_clips()

    def _running(self):
        return self.process is not None and self.process.poll() is None

    def _ask(self, **changes):
        with self.lock:
            self.want.update(changes)
            jobs.write_json(FOLDER / 'want.json', self.want)

    def _open(self):
        if self.clips:
            self.collect_clips()  # OBS may have crashed during a match, and only its old status says which clip is which
        with self.lock:
            self._close()
            (FOLDER / 'status.json').unlink(missing_ok=True)
            self.secret = prepare(self.web, self.key, self.clips, self.game)
            self.want['clips'] = self.clips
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
        self.on_air = self.on_air if status.get('streaming') and self.key else 0
        if status.get('problem'):
            self.state, self.error = 'blocked', status['problem']
        elif self._running() and (status.get('streaming') if self.key else status and (status.get('recording') or not self.want['record'])):
            self.state, self.error, self.worked = 'live', None, time.monotonic()
            if self.key:
                self.on_air = self.on_air or self.worked
        elif time.monotonic() - self.started > START_SECONDS and time.monotonic() - self.worked > QUIET_SECONDS:
            self.state, self.error = 'failed', 'YouTube isn’t getting the video. Check the stream key and the internet connection' if self.key else 'OBS isn’t saving it'
