"""Eden (the Switch emulator) and the Skyline plugin, as the Ultimate runner uses them.

The runner's own Eden copy is .runner-local/eden-8aeb5cdd3d/app, in portable mode (its user folder beside eden.exe), with keys,
firmware 22.1.0 and a save copied from Ryan's D:\\Fantasy Smash Games setup. The installer has Eden itself, Skyline and
the plugin, but never the user folder: ultimate_pc.py fills that from the player's own files.
Skyline (exefs) and our plugin (romfs) go in user\\load\\01006A800016E000\\fantasy-smash, Eden's layered mod folder.
"""

import configparser
import hashlib
import shutil
from pathlib import Path

from games import ROOT

EDEN = ROOT / '.runner-local' / 'eden-8aeb5cdd3d' / 'app'
EDEN_SHA256 = '2ea6f9e3d563d8e601d2c1ae1da48adca9badaa3d5eaab546b205efd1599b066'  # Eden nightly 8aeb5cdd3d, clang-pgo, eden.exe
TITLE = '01006A800016E000'
SKYLINE_SHA256 = 'd677c5bbbfbf55674b047c8d5d11f8a4d71b6a42fbc7ee4bf70f462b077c4ab0'  # skyline.zip, release "beta" (2026-04-12)
PLUGIN = ROOT / 'tools' / 'runner' / 'ultimate' / 'plugin'
BUILT = PLUGIN / 'target' / 'aarch64-skyline-switch' / 'release' / 'libfantasy_smash.nro'  # the installer puts its copy there too
SETTINGS = ROOT / 'tools' / 'runner' / 'ultimate' / 'qt-config.ini'  # Eden's settings on a fresh install
SKYLINE_ZIP = ROOT / '.runner-local' / 'skyline' / 'skyline.zip'


def user(eden=EDEN):
    return Path(eden) / 'user'


def sdmc(eden=EDEN):
    return user(eden) / 'sdmc'


def mod_folder(eden=EDEN):
    return user(eden) / 'load' / TITLE / 'fantasy-smash'


def file_sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def install(eden=EDEN, plugin=BUILT, skyline_zip=SKYLINE_ZIP):
    """Put Skyline and the plugin in Eden's mod folder for Ultimate. Returns the plugin's fingerprint."""
    import zipfile
    mod = mod_folder(eden)
    if file_sha256(skyline_zip) != SKYLINE_SHA256:
        raise ValueError(f'{skyline_zip} is not the verified Skyline release')
    exefs = mod / 'exefs'
    exefs.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(skyline_zip) as archive:
        for name in ('exefs/main.npdm', 'exefs/subsdk9'):
            (exefs / Path(name).name).write_bytes(archive.read(name))
    plugins = mod / 'romfs' / 'skyline' / 'plugins'
    plugins.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(plugin, plugins / 'libfantasy_smash.nro')
    return file_sha256(plugin)


def crashed(since, eden=EDEN):
    """Whether the game has crashed in the run started at `since` (time.time()). Eden stays open on its loading picture then."""
    log = user(eden) / 'log' / 'eden_log.txt'
    try:
        if log.stat().st_mtime < since:
            return False
        with log.open('rb') as file:  # it is the last thing in the log
            file.seek(max(0, log.stat().st_size - 65536))
            return b'Userspace PANIC' in file.read()
    except OSError:
        return False  # not written yet, or being swapped for a new one


def library(image):
    """The folder Eden searches for the update and DLC: the one above base, update and dlc folders, else the game's own."""
    folder = Path(image).parent
    return folder.parent if any((folder.parent / name).is_dir() for name in ('update', 'dlc')) else folder


GRAPHICS = {'use_vsync', 'use_asynchronous_shaders'}


def configure(eden=EDEN, fullscreen=False, resolution=2, image=None, speed=1, tune=None):
    """Eden's own settings for one run, changed in place in qt-config.ini. Airplane mode stays on: Eden builds after
    0ce29be608 crash Skyline plugins at boot with it off. resolution is Eden's resolution_setup: 2 is 1x (1080p docked),
    3 is 1.5x. Eden keeps running at full speed when it isn't the window in front. speed 0 runs as fast as the PC can, for
    battles nobody watches. tune is Eden settings of one's own on top."""
    path = user(eden) / 'config' / 'qt-config.ini'
    values = {'airplane_mode': 'true', 'confirmStop': '0', 'pauseWhenInBackground': 'false', 'muteWhenInBackground': 'false',
              'check_for_updates': 'false', 'fullscreen': 'true' if fullscreen else 'false', 'use_speed_limit': 'true' if speed else 'false',
              'speed_limit': '100', 'use_docked_mode': '1', 'resolution_setup': str(resolution), 'showStatusBar': 'false',
              'use_vsync': '2', 'use_asynchronous_shaders': 'false', **(tune or {})}
    if image is not None:
        values['Paths\\gamedirs\\4\\path'] = library(image).as_posix()
    if not path.exists():  # a fresh install
        path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(SETTINGS, path)
    lines = path.read_text(encoding='utf8').splitlines()
    seen = set()
    for i, line in enumerate(lines):
        key, sep, _ = line.partition('=')
        name = key[:-len('\\default')] if key.endswith('\\default') else key
        if sep and name in values:
            lines[i] = f'{key}=false' if key.endswith('\\default') else f'{key}={values[name]}'
            seen.add(name)
    missing = set(values) - seen
    for name in sorted(missing & GRAPHICS):  # not in the settings a fresh install starts with
        at = lines.index('[Renderer]') + 1 if '[Renderer]' in lines else len(lines)
        lines[at:at] = ([] if '[Renderer]' in lines else ['[Renderer]']) + [f'{name}\\default=false', f'{name}={values[name]}']
    missing -= GRAPHICS
    if missing:
        raise ValueError(f'Eden settings not found: {sorted(missing)}')
    path.write_text('\n'.join(lines) + '\n', encoding='utf8')
