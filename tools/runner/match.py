"""Play one automated CPU doubles match from a JSON description and save its replay."""

import argparse
import configparser
import json
import os
import shutil
import tempfile
import time
from pathlib import Path

import melee
import melee.console as console_module
from melee.slippstream import EnetDisconnected

from adapter import GameFailed
from background import launch
from match_codes import Match, install
from smoke import finalized_capture


STALL_SECONDS = 15
REPLAY_STALL_SECONDS = 60
LAUNCH_SECONDS = 120
STAGE_RETRY_STEPS = 180
VICTORY_SECONDS = 8  # how long a watched match stays open after it ends


class MatchFailed(GameFailed):
    pass


def dolphin_is_mainline(path):
    return Path(path).name.startswith('Slippi_Dolphin')


PIPE_NAME = 'slippibot'


def pipe_name(dolphin, worker):
    """Controller pipe prefix for a worker. Only the mainline build gets its own."""
    return f'fsbot{worker:04d}' if dolphin_is_mainline(dolphin) else PIPE_NAME


def private_emulator(dolphin, worker):
    """A copy of mainline Slippi with its own controller pipe names, so several can run at once.

    Every Slippi emulator creates pipes called slippibot1 to slippibot4, and they cannot be renamed in its settings.
    """
    dolphin = Path(dolphin)
    if not dolphin_is_mainline(dolphin):
        return dolphin
    copy = dolphin.with_name(f'Slippi_Dolphin_worker{worker}.exe')
    original = dolphin.read_bytes()
    old, new = (f'\\\\.\\pipe\\{name}\0'.encode() for name in (PIPE_NAME, pipe_name(dolphin, worker)))
    if original.count(old) != 1 or len(old) != len(new):
        raise ValueError(f'{dolphin} does not have the expected controller pipe name')
    patched = original.replace(old, new)
    if not copy.exists() or copy.read_bytes() != patched:
        copy.write_bytes(patched)
    return copy


_read_version = console_module.get_dolphin_version


def _dolphin_version(path):
    """libmelee runs the emulator just to read its version. Identify mainline by name instead."""
    if dolphin_is_mainline(path):
        return console_module.DolphinVersion(mainline=True, version='unknown', build=console_module.DolphinBuild.NETPLAY)
    return _read_version(path)


console_module.get_dolphin_version = _dolphin_version


def skip_dialogs(ini_path):
    """Answer mainline Dolphin's prompts in advance: nobody can click them on a hidden desktop. Keep its own text off the picture too."""
    write_settings(ini_path, {'Analytics': {'PermissionAsked': 'True', 'Enabled': 'False'},
                              'Interface': {'ConfirmStop': 'False', 'UsePanicHandlers': 'False', 'OnScreenDisplayMessages': 'False'},
                              'AutoUpdate': {'UpdateTrack': ''}})
    write_settings(ini_path.with_name('GFX.ini'), {'Settings': {'ShowFPS': 'False'}})


def write_settings(ini_path, sections):
    config = configparser.ConfigParser()
    config.optionxform = str
    config.read(ini_path)
    for section, values in sections.items():
        if not config.has_section(section):
            config.add_section(section)
        config[section].update(values)
    with ini_path.open('w') as file:
        config.write(file)


def keep_shaders(kept, cache):
    """Copy Dolphin's shader caches. Building them again froze the first seconds of every game.

    Dolphin drops a damaged end by itself, so a cache from a game that was cut off is fine.
    """
    for source in kept.rglob('*.*cache'):
        target = cache / source.relative_to(kept)
        partial = target.with_name(f'{target.name}.{os.getpid()}')
        try:
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, partial)
            os.replace(partial, target)
        except OSError:
            partial.unlink(missing_ok=True)  # only costs a stutter


def wait_for_pipes(prefix=PIPE_NAME, log=print, poll_seconds=2):
    """Wait until no other emulator owns the controller pipes.

    Slippi's replay player creates the standard ones. If it is open, our button presses go to it.
    """
    warned = False
    while any(name.startswith(prefix) for name in os.listdir('//./pipe/')):
        if not warned:
            log('Waiting: another Slippi emulator is open (perhaps the replay player)')
            warned = True
        time.sleep(poll_seconds)


class Session:
    """One emulator playing one match."""

    def __init__(self, match, dolphin, disc, replay_dir, port=51443, speed=1, graphics=True, log=print, worker=0, window=False, fullscreen=False, frame=None):
        """With window, the match opens on screen with sound. Otherwise nobody sees or hears it.

        A frame decides where the window goes: frame.hold(pid) keeps it out of sight until frame.show(). frame.near() says the match is about to load, and frame.over() that it has ended and Melee is going back to its menus.
        """
        if not dolphin_is_mainline(dolphin) and (speed != 1 or not graphics):
            raise ValueError('Faster or graphics-free matches need the mainline Slippi build')
        self.graphics, self.window, self.frame = graphics, window, frame
        self.match, self.disc, self.replay_dir, self.log = match, disc, replay_dir, log
        self.menu = None
        self.pipes = pipe_name(dolphin, worker)
        dolphin = private_emulator(dolphin, worker)
        self.console = melee.Console(path=str(dolphin), fullscreen=fullscreen, disable_audio=not window, polling_mode=True, polling_timeout=1,
                                     replay_dir=str(replay_dir), replay_monthly_folders=False, save_replays=True, slippi_port=port,
                                     emulation_speed=speed, gfx_backend='' if graphics else 'Null')
        # Every game gets a new settings folder, so its shaders are kept next to the emulator.
        self.keeps_shaders = graphics and self.console.is_mainline
        self.shaders = dolphin.with_name('ShaderCache')

    def step(self):
        """Next game state, or None. Raises if the emulator has exited or stalled."""
        if self.console._process.poll() is not None:
            raise MatchFailed('Dolphin exited')
        state = self.console.step()
        if state is None:
            if time.monotonic() - self.last_state > STALL_SECONDS:
                raise MatchFailed(f'No game state for {STALL_SECONDS}s after {self.menu.name if self.menu else "startup"}')
            return None
        self.last_state = time.monotonic()
        if state.menu_state != self.menu:
            self.menu = state.menu_state
            self.log(f'{time.monotonic() - self.started:5.1f}s {self.menu.name}')
        return state

    def load(self):
        """Boot the game and go through the menus. Returns once the match has loaded."""
        wait_for_pipes(self.pipes, self.log)
        self.started = time.monotonic()
        home = Path(self.console.dolphin_home_path)
        if self.console.is_mainline:
            skip_dialogs(home / 'Config' / 'Dolphin.ini')
        install(home / 'GameSettings' / 'GALE01r2.ini', self.match, draw=self.graphics)
        if self.keeps_shaders:
            keep_shaders(self.shaders, home / 'Cache')
        # Two menu players are enough to start a game. The setup code supplies all four CPUs.
        self.controllers = [melee.Controller(self.console, number) for number in (1, 2)]
        for controller in self.controllers:
            controller.pipe_path = rf'\\.\pipe\{self.pipes}{controller.port}'
        menus = [melee.MenuHelper() for _ in self.controllers]
        launch(self.console, self.disc, self.window)
        if self.frame:
            self.frame.hold(self.console._process.pid)
        # libmelee only allows five seconds, which is too short on a busy PC.
        deadline = time.monotonic() + LAUNCH_SECONDS
        while sum(name.startswith(self.pipes) for name in os.listdir('//./pipe/')) < len(self.controllers):
            if self.console._process.poll() is not None:
                raise MatchFailed('Dolphin exited')
            if time.monotonic() > deadline:
                raise MatchFailed(f'Dolphin was not ready within {LAUNCH_SECONDS}s')
            time.sleep(0.25)
        if not self.console.connect():
            raise MatchFailed('Slippi did not accept the spectator connection')
        for controller in self.controllers:
            if not controller.connect():
                raise MatchFailed(f'Could not connect controller {controller.port}')
        self.last_state = time.monotonic()
        deadline = time.monotonic() + LAUNCH_SECONDS + self.match.delay_frames / 30
        waited = choosing = 0
        while time.monotonic() < deadline:
            state = self.step()
            if state is None:
                continue
            if self.menu == melee.Menu.IN_GAME:
                for controller in self.controllers:
                    controller.release_all()
                self.loaded = time.monotonic()
                if self.frame:
                    self.frame.show()
                return
            if self.menu == melee.Menu.CHARACTER_SELECT:
                ready = all((player := state.players.get(c.port)) and player.coin_down and player.character == melee.Character.FOX
                            for c in self.controllers)
                waited += ready
                for controller, helper in zip(self.controllers, menus):
                    helper.choose_character(melee.Character.FOX, state, controller,
                                            start=ready and waited > self.match.delay_frames and controller.port == 1)
            else:
                if self.menu == melee.Menu.STAGE_SELECT:
                    # The helper presses A only once, and the game can miss it. Choose again if the screen stays.
                    choosing += 1
                    if choosing == 1 and self.frame:
                        self.frame.near()
                    if choosing % STAGE_RETRY_STEPS == 0:
                        menus[0].stage_selected = False
                menus[0].menu_helper_simple(state, self.controllers[0], melee.Character.FOX, melee.Stage.BATTLEFIELD, autostart=True)
        raise MatchFailed(f'Timed out at {self.menu.name if self.menu else "startup"}')

    def finish(self, stop_after=None):
        """Wait for the match to end and return its replay. With stop_after, end early after that many frames."""
        # Allow for slow emulation and sudden death beyond the in-game clock.
        deadline = self.loaded + self.match.minutes * 60 + 180
        if stop_after is None:
            return self._wait_for_replay(deadline)
        first_frame, next_check = None, 0
        while time.monotonic() < deadline:
            if time.monotonic() >= next_check:
                next_check = time.monotonic() + 1
                capture = finalized_capture(self.replay_dir)
                if capture:
                    self.log(f'Match ended {time.monotonic() - self.loaded:.0f}s after loading')
                    return capture
            state = self.step()
            if state is not None and stop_after is not None and self.menu == melee.Menu.IN_GAME:
                first_frame = state.frame if first_frame is None else first_frame
                if state.frame > first_frame + stop_after:
                    return next(self.replay_dir.glob('*.slp'))
        raise MatchFailed('The match did not end in time')

    def _wait_for_replay(self, deadline):
        """Wait without reading game states, which saves a lot of work for the emulator and for us."""
        self._stop_worker()
        size, grew = 0, time.monotonic()
        while time.monotonic() < deadline:
            capture = finalized_capture(self.replay_dir)
            if capture:
                self.log(f'Match ended {time.monotonic() - self.loaded:.0f}s after loading')
                if self.frame:
                    self.frame.over()
                if self.window:
                    time.sleep(VICTORY_SECONDS)
                return capture
            if self.console._process.poll() is not None:
                raise MatchFailed('Dolphin exited')
            now = sum(path.stat().st_size for path in self.replay_dir.glob('*.slp'))
            if now != size:
                size, grew = now, time.monotonic()
            elif time.monotonic() - grew > REPLAY_STALL_SECONDS:
                raise MatchFailed(f'The replay stopped growing for {REPLAY_STALL_SECONDS}s')
            time.sleep(0.5)
        raise MatchFailed('The match did not end in time')

    def _stop_worker(self):
        """End the connection worker. libmelee waits for it forever, and it never exits while blocked on states nobody reads."""
        client = self.console._slippstream
        worker = client._worker
        if worker is None:
            return
        if worker.pid is None:
            client._worker = None
            return
        client._shutdown.set()
        worker.join(1)
        if worker.is_alive():
            worker.terminate()

    def close(self):
        if self.frame:
            self.frame.release()
        process = self.console._process
        if process is not None:
            process.kill()
            process.wait()
        if self.keeps_shaders:
            keep_shaders(Path(self.console.dolphin_home_path) / 'Cache', self.shaders)
        self._stop_worker()
        self.console.stop()


def play(match, dolphin, disc, replay_dir, port=51443, stop_after=None, speed=1, graphics=True, log=print):
    """Run one match and return its replay.

    Speed and graphics only take effect with the mainline Slippi build. Speed 0 is unlimited.
    """
    session = Session(match, dolphin, disc, replay_dir, port, speed, graphics, log)
    try:
        session.load()
        return session.finish(stop_after)
    finally:
        session.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dolphin', required=True, type=Path, help='Slippi Dolphin executable')
    parser.add_argument('--disc', required=True, type=Path, help='Local Melee disc image')
    parser.add_argument('--match', required=True, type=Path, help='Match description (JSON)')
    parser.add_argument('--output', required=True, type=Path, help='Parent directory for the recording')
    parser.add_argument('--port', type=int, default=51443, help='Local Slippi spectator port')
    parser.add_argument('--setup-only', action='store_true', help='Stop a few seconds after the match loads')
    parser.add_argument('--speed', type=float, default=1, help='Emulation speed, 0 for unlimited (mainline build only)')
    parser.add_argument('--no-graphics', action='store_true', help='Skip drawing the game (mainline build only)')
    args = parser.parse_args()
    for path in (args.dolphin, args.disc, args.match):
        if not path.is_file():
            parser.error(f'File missing: {path}')
    try:
        match = Match.from_dict(json.loads(args.match.read_text()))
    except (TypeError, ValueError, KeyError) as error:
        parser.error(f'Bad match description: {error}')
    args.output.mkdir(parents=True, exist_ok=True)
    replay_dir = Path(tempfile.mkdtemp(prefix='match-', dir=args.output.resolve()))
    try:
        replay = play(match, args.dolphin.resolve(), args.disc.resolve(), replay_dir, args.port, 240 if args.setup_only else None,
                      args.speed, not args.no_graphics)
    except (MatchFailed, EnetDisconnected) as error:
        parser.exit(1, f'Match failed: {error or type(error).__name__}\n')
    print(f'Replay: {replay}')


if __name__ == '__main__':
    main()
