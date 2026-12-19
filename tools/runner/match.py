"""Play one automated CPU doubles match from a JSON description and save its replay."""

import argparse
import configparser
import json
import tempfile
import time
from pathlib import Path

import melee
import melee.console as console_module
from melee.slippstream import EnetDisconnected

from background import launch
from match_codes import Match, install
from smoke import finalized_capture


STALL_SECONDS = 15


class MatchFailed(RuntimeError):
    pass


def dolphin_is_mainline(path):
    return Path(path).name == 'Slippi_Dolphin.exe'


_read_version = console_module.get_dolphin_version


def _dolphin_version(path):
    """libmelee runs the emulator just to read its version. Identify mainline by name instead."""
    if dolphin_is_mainline(path):
        return console_module.DolphinVersion(mainline=True, version='unknown', build=console_module.DolphinBuild.NETPLAY)
    return _read_version(path)


console_module.get_dolphin_version = _dolphin_version


def skip_dialogs(ini_path):
    """Answer mainline Dolphin's prompts in advance. Nobody can click them on a hidden desktop."""
    config = configparser.ConfigParser()
    config.optionxform = str
    config.read(ini_path)
    for section, values in {'Analytics': {'PermissionAsked': 'True', 'Enabled': 'False'},
                            'Interface': {'ConfirmStop': 'False', 'UsePanicHandlers': 'False'},
                            'AutoUpdate': {'UpdateTrack': ''}}.items():
        if not config.has_section(section):
            config.add_section(section)
        config[section].update(values)
    with ini_path.open('w') as file:
        config.write(file)


def play(match, dolphin, disc, replay_dir, port=51443, stop_after=None, speed=1, graphics=True, log=print):
    """Run the match and return its replay. With stop_after, end early after that many frames.

    Speed and graphics only take effect with the mainline Slippi build. Speed 0 is unlimited.
    """
    if not dolphin_is_mainline(dolphin) and (speed != 1 or not graphics):
        raise ValueError('Faster or graphics-free matches need the mainline Slippi build')
    console = melee.Console(path=str(dolphin), fullscreen=False, disable_audio=True, polling_mode=True, polling_timeout=1,
                            replay_dir=str(replay_dir), replay_monthly_folders=False, save_replays=True, slippi_port=port, emulation_speed=speed,
                            gfx_backend='' if graphics else 'Null')
    started = time.monotonic()
    try:
        if console.is_mainline:
            skip_dialogs(Path(console.dolphin_home_path) / 'Config' / 'Dolphin.ini')
        install(Path(console.dolphin_home_path) / 'GameSettings' / 'GALE01r2.ini', match)
        # Two menu players are enough to start a game. The setup code supplies all four CPUs.
        controllers = [melee.Controller(console, number) for number in (1, 2)]
        menus = [melee.MenuHelper() for _ in controllers]
        launch(console, disc)
        time.sleep(4)
        if not console.connect():
            raise MatchFailed('Slippi did not accept the spectator connection')
        for controller in controllers:
            if not controller.connect():
                raise MatchFailed(f'Could not connect controller {controller.port}')
        deadline = time.monotonic() + 60 + match.delay_frames / 60
        last_state = time.monotonic()
        waited, in_game_at, first_frame, next_check, menu = 0, None, None, 0, None
        while time.monotonic() < deadline:
            if console._process.poll() is not None:
                raise MatchFailed('Dolphin exited')
            state = console.step()
            if in_game_at is not None and time.monotonic() >= next_check:
                next_check = time.monotonic() + 1
                capture = finalized_capture(replay_dir)
                if capture:
                    log(f'Match ended {time.monotonic() - in_game_at:.0f}s after loading')
                    return capture
            if state is None:
                if time.monotonic() - last_state > STALL_SECONDS:
                    raise MatchFailed(f'No game state for {STALL_SECONDS}s after {menu.name if menu else "startup"}')
                continue
            last_state = time.monotonic()
            if state.menu_state != menu:
                menu = state.menu_state
                log(f'{time.monotonic() - started:5.1f}s {menu.name}')
            if menu == melee.Menu.IN_GAME:
                if in_game_at is None:
                    for controller in controllers:
                        controller.release_all()
                    in_game_at = time.monotonic()
                    # Allow for a stalled emulator beyond the in-game clock.
                    deadline = in_game_at + match.minutes * 60 + 120
                if stop_after is not None:
                    first_frame = state.frame if first_frame is None else first_frame
                    if state.frame > first_frame + stop_after:
                        return next(replay_dir.glob('*.slp'))
            elif in_game_at is not None:
                continue
            elif menu == melee.Menu.CHARACTER_SELECT:
                ready = all((player := state.players.get(c.port)) and player.coin_down and player.character == melee.Character.FOX
                            for c in controllers)
                waited += ready
                for controller, helper in zip(controllers, menus):
                    helper.choose_character(melee.Character.FOX, state, controller,
                                            start=ready and waited > match.delay_frames and controller.port == 1)
            else:
                menus[0].menu_helper_simple(state, controllers[0], melee.Character.FOX, melee.Stage.BATTLEFIELD, autostart=True)
        raise MatchFailed(f'Timed out at {menu.name if menu else "startup"}')
    finally:
        console.stop()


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
