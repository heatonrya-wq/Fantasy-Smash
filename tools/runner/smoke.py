"""Run a local four-CPU Slippi match as a foundation diagnostic."""

import argparse
import tempfile
import time
from pathlib import Path

import melee
from melee.slippstream import EnetDisconnected

from background import launch


def finalized_capture(replay_dir):
    for capture in replay_dir.glob('*.slp'):
        with capture.open('rb') as replay:
            header = replay.read(15)
        # Slippi fills in the UBJSON raw array length when it finalizes the file.
        if len(header) == 15 and header[:11] == b'{U\x03raw[$U#l':
            raw_length = int.from_bytes(header[11:], 'big')
            if raw_length and capture.stat().st_size > 15 + raw_length:
                return capture
    return None


def run_match(dolphin, disc, replay_dir, port, speed):
    console = melee.Console(
        path=str(dolphin),
        fullscreen=False,
        disable_audio=True,
        polling_mode=True,
        polling_timeout=1,
        replay_dir=str(replay_dir),
        replay_monthly_folders=False,
        save_replays=True,
        slippi_port=port,
        emulation_speed=speed,
    )
    controllers = []
    characters = (melee.Character.FOX, melee.Character.MARTH, melee.Character.FALCO, melee.Character.PEACH)
    levels = (5, 6, 8, 9)
    stage = melee.Stage.BATTLEFIELD
    try:
        controllers = [melee.Controller(console, number) for number in range(1, 5)]
        menus = [melee.MenuHelper() for _ in controllers]
        launch(console, disc)
        # The Windows emulator needs time to boot and bind its spectator port.
        time.sleep(4)
        if not console.connect():
            raise RuntimeError('Slippi did not accept the spectator connection')
        for controller in controllers:
            if not controller.connect():
                raise RuntimeError(f'Could not connect controller {controller.port}')
        print('Slippi stream and four controller pipes connected', flush=True)
        deadline = time.monotonic() + 55
        gameplay_started = None
        previous_menu = None
        next_capture_check = 0
        while time.monotonic() < deadline:
            state = console.step()
            if gameplay_started is not None and time.monotonic() >= next_capture_check:
                next_capture_check = time.monotonic() + 1
                capture = finalized_capture(replay_dir)
                if capture:
                    seconds = time.monotonic() - gameplay_started
                    print(f'Gameplay ended after {seconds:.1f} wall-clock seconds. Replay: {capture}', flush=True)
                    return
            if state is None:
                continue
            if state.menu_state != previous_menu:
                previous_menu = state.menu_state
                print(f'Menu: {previous_menu.name}', flush=True)
            if state.menu_state == melee.Menu.IN_GAME:
                if gameplay_started is not None or len(state.players) < 4:
                    continue
                if state.stage != stage:
                    raise RuntimeError(f'Expected {stage.name}, got {state.stage.name}')
                gameplay_started = time.monotonic()
                deadline = gameplay_started + 12 * 60
                print(f'Four CPU ports in game, on {state.stage.name}; teams={state.is_teams}', flush=True)
                continue
            if gameplay_started is not None:
                continue
            if state.menu_state == melee.Menu.CHARACTER_SELECT:
                ready = all(
                    (player := state.players.get(controller.port)) is not None
                    and player.controller_status == melee.ControllerStatus.CONTROLLER_CPU
                    and player.cpu_level == level and player.character == character
                    for controller, character, level in zip(controllers, characters, levels)
                )
                for controller, menu, character, level in zip(controllers, menus, characters, levels):
                    menu.choose_character(character, state, controller, cpu_level=level,
                                          start=ready and controller.port == 1)
            else:
                menus[0].menu_helper_simple(state, controllers[0], characters[0], stage, autostart=True)
        else:
            raise RuntimeError(f'Match timed out at {previous_menu}')

    finally:
        console.stop()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dolphin', required=True, type=Path, help='Slippi Dolphin executable')
    parser.add_argument('--disc', required=True, type=Path, help='Local Melee disc image')
    parser.add_argument('--output', required=True, type=Path, help='Parent directory for the recording')
    parser.add_argument('--port', type=int, default=51443, help='Local Slippi spectator port')
    parser.add_argument('--speed', type=float, default=1, help='Emulation speed as a multiple of normal speed')
    args = parser.parse_args()
    for path in (args.dolphin, args.disc):
        if not path.is_file():
            parser.error(f'File missing: {path}')
    if not 1 <= args.speed <= 10:
        parser.error('Speed must be between 1 and 10')
    args.output.mkdir(parents=True, exist_ok=True)
    replay_dir = Path(tempfile.mkdtemp(prefix='smoke-', dir=args.output.resolve()))
    try:
        run_match(args.dolphin.resolve(), args.disc.resolve(), replay_dir, args.port, args.speed)
    except (RuntimeError, EnetDisconnected) as error:
        parser.exit(1, f'Match probe failed: {error or type(error).__name__}\n')


if __name__ == '__main__':
    main()
