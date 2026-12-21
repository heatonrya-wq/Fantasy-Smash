"""Gets a PC ready to run Ultimate matches with the player's own files.

The project and the installer never include Switch keys, firmware, a save or the game. On a new PC they come from an Eden
folder the player already has there and that plays Ultimate: bring() copies the keys, the firmware and the Ultimate save into
the runner's own Eden. The original folder is only read.

The ten league Miis are saved Mii fighters. They come along when that save is a copy of the first PC's. For any other save,
save_miis() on the first PC writes them to one small file and load_miis() keeps them beside the runner's Eden:
  python tools/runner/ultimate_pc.py status
  python tools/runner/ultimate_pc.py bring "<Eden folder>"
  python tools/runner/ultimate_pc.py save-miis "<file>.miis.zip"      python tools/runner/ultimate_pc.py load-miis "<file>.miis.zip"
"""

import shutil
import sys
import zipfile
from pathlib import Path

import ultimate_catalog as catalog
import ultimate_eden
import ultimate_rules
import ultimate_setup

FIRMWARE = Path('nand', 'system', 'Contents', 'registered')
PROFILES = Path('nand', 'system', 'save', '8000000000000010')
SAVES = Path('nand', 'user', 'save')


def missing(eden=ultimate_eden.EDEN):
    """What this PC still needs before a match, in words."""
    user, needs = ultimate_eden.user(eden), []
    if not (user / 'keys' / 'prod.keys').is_file():
        needs.append('Switch keys')
    if not any((user / FIRMWARE).glob('*')):
        needs.append('Switch firmware')
    if not ultimate_rules.paths(eden):
        needs.append('an Ultimate save')
    return needs


def missing_miis(eden=ultimate_eden.EDEN):
    """The league Miis this PC has no saved Mii fighter for."""
    records = ultimate_setup.mii_records(eden)
    return [build['name'] for build in catalog.MII_BUILDS.values() if (build['name'], build['kind']) not in records]


def user_folder(source):
    """The user folder of an Eden the player chose: the folder itself, or the one with eden.exe in it."""
    for folder in (Path(source) / 'user', Path(source)):
        if (folder / 'keys' / 'prod.keys').is_file():
            return folder
    raise ValueError('Choose the Eden folder that already plays your Ultimate. It has a user folder with keys in it.')


def bring(source, eden=ultimate_eden.EDEN):
    """Copies keys, firmware and the Ultimate save from another Eden. A save the runner already has is kept."""
    old, new = user_folder(source), ultimate_eden.user(eden)
    if old.resolve() == new.resolve():
        raise ValueError("That is the runner's own Eden.")
    if not any((old / FIRMWARE).glob('*')):
        raise ValueError('That Eden has no firmware installed.')
    saves = sorted((old / SAVES).glob(f'*/*/{ultimate_eden.TITLE}/save_data/system_data.bin'))
    if not saves and not ultimate_rules.paths(eden):
        raise ValueError('That Eden has no Ultimate save. Start the game in it once, then choose it again.')
    shutil.copytree(old / 'keys', new / 'keys', dirs_exist_ok=True)
    shutil.copytree(old / FIRMWARE, new / FIRMWARE, dirs_exist_ok=True)
    if not ultimate_rules.paths(eden):
        if (old / PROFILES).is_dir():
            shutil.copytree(old / PROFILES, new / PROFILES, dirs_exist_ok=True)
        for save in saves:
            folder = save.parents[1]
            shutil.copytree(folder, new / folder.relative_to(old), dirs_exist_ok=True)


def save_miis(file, eden=ultimate_eden.EDEN):
    """Writes the ten league Miis, and nothing else of the save, to one file."""
    records = ultimate_setup.mii_records(eden)
    with zipfile.ZipFile(file, 'w') as archive:
        for fighter_id in catalog.MII_BUILDS:
            archive.writestr(f'{fighter_id}.mii', ultimate_setup.mii_record(fighter_id, records))


def load_miis(file, eden=ultimate_eden.EDEN):
    """Keeps the league Miis of a save_miis file for this PC's matches. Checks every one first."""
    with zipfile.ZipFile(file) as archive:
        sizes = {info.filename: info.file_size for info in archive.infolist()}
        if any(sizes.get(f'{fighter_id}.mii') != ultimate_setup.MII_LEN for fighter_id in catalog.MII_BUILDS):
            raise ValueError('That file does not have the ten league Miis.')
        miis = {fighter_id: archive.read(f'{fighter_id}.mii') for fighter_id in catalog.MII_BUILDS}
    for fighter_id, record in miis.items():
        if ultimate_setup.mii_name(record) != catalog.MII_BUILDS[fighter_id]['name']:
            raise ValueError('That file does not have the ten league Miis.')
    folder = ultimate_setup.mii_folder(eden)
    folder.mkdir(parents=True, exist_ok=True)
    for fighter_id, record in miis.items():
        (folder / f'{fighter_id}.mii').write_bytes(record)


def main():
    command, *rest = sys.argv[1:] or ['status']
    if command != 'status':
        {'bring': bring, 'save-miis': save_miis, 'load-miis': load_miis}[command](*rest)
    needs, miis = missing(), missing_miis()
    print('Missing: ' + ', '.join(needs) if needs else 'Keys, firmware and save are in place.')
    print('Miis missing: ' + ', '.join(miis) if miis else 'All ten league Miis are in place.')


if __name__ == '__main__':
    main()
