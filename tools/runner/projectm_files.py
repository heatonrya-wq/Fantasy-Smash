"""Starts Project M 3.6+mf on the unmodified Brawl disc, without its launcher.

Project M is a set of files on an SD card and a 64 KB list of Gecko codes. On a Wii, its launcher puts the codes and the
handler that runs them in memory, then starts the disc. Dolphin does the same here from a Riivolution patch, before the
game's first instruction, so there is no launcher menu and the disc image is never changed:

- The handler is Dolphin's own (Sys/codehandler.bin). The launcher's never clears the instruction cache, which a real Wii
  gets away with and Dolphin's recompiler does not.
- The code list goes where the release's gameconfig.txt says (0x80570000), with that file's four pokes.
- The hook is the end of AXNextFrame (hooktype 7), a branch to the handler. Project M's own codes move it to the video
  interrupt once the Wii Remote safety screen has passed.
- One developer code is left out: it patches the launcher's handler at fixed places to take codes over a USB Gecko.
- The code that loads alternate stages looks at the buttons held on the stage select. The runner never opens that screen,
  so it would read leftover memory and pick an alternate at random (seen December 22, 2026). Its button test is turned
  off, so every stage is the normal one, the one its name stands for.

Everything is in .runner-local/project-m: files (the release, unpacked), boot (written here) and user (Dolphin's settings,
save and the SD card image). Brawl's own Dolphin settings and save are never touched.

The release is not in the repository or the installer. On a PC that will play Project M, get projectm_homebrew3.6-mf.zip
(linked from pmunofficial.com) and unpack it here once; the command center then lists the game:

    python projectm_files.py PATH_TO_ZIP
"""

import json
import struct
import sys
import zipfile

from adapter import GameFailed
from games import ROOT, sha256

HOME = ROOT / '.runner-local' / 'project-m'
ZIP_SHA256 = 'ec7c9dd5f86617cc46a626e6b7a7f29afa50a01c6bead39c42684f696a5b056b'
CARD = HOME / 'files' / 'homebrew3.6-mf'  # what goes on the SD card
CODES = CARD / 'codes' / 'RSBE01.gct'
CODES_SHA256 = 'c857a8e4a8c901fc79d4ad3caa6ea0ec22bd92e5c6b4233ccddda25a964812f1'
USER = HOME / 'user'
IMAGE = USER / 'Load' / 'WiiSD.raw'
BOOT = HOME / 'boot'

HANDLER_AT, HANDLER_ENTRY, LIST_AT = 0x80001800, 0x800018A8, 0x80570000
LIST_END = 0x80580000
HOOK_AT, RETURN = 0x80200984, 0x4E800020
USB_GECKO = bytes.fromhex('C2001CE0000000023D808058618C0FE0818C000000000000C2001ECC00000005'
                          '3C80805860840FE0806400002C03000040A2000C386FFFF8906400008092000060000000' '00000000')
ALTERNATE = bytes.fromhex('7CE718394082000C')  # and. r7,r7,r3 / bne: a held button matches one of the stage's alternates
NEVER = bytes.fromhex('6000000060000000')
POKES = [(0x800042B8, 0x60000000, None), *((at, 0x60000000, 0x4BFECA1D) for at in (0x803E9930, 0x803E99A8, 0x803E9D5C))]
# Project M makes the InfoResource heap bigger and the Effect heap smaller by the same amount. The Effect heap is made before
# the code list first runs, so its size is set here too. Without it InfoResource doesn't fit and the boot stops in scBoot.
EFFECT_HEAP = (0x804218EC, 0x00095F00, 0x0009ED00)


def codes(raw):
    """The release's code list without the USB Gecko code, and with alternate stages off."""
    if raw.count(USB_GECKO) != 1 or raw.count(ALTERNATE) != 1:
        raise GameFailed('This is not the Project M 3.6+mf code list')
    kept = raw.replace(USB_GECKO, b'').replace(ALTERNATE, NEVER)
    if len(kept) > LIST_END - LIST_AT:
        raise GameFailed('The Project M code list does not fit')
    return kept


def handler(raw):
    """Dolphin's code handler, reading its list from LIST_AT instead of the space right after itself."""
    data = bytearray(raw)
    own = HANDLER_AT + len(data) - 8  # Dolphin puts its list over the last 8 bytes
    load = struct.pack('>II', 0x3DE08000, 0x61EF0000 | own & 0xFFFF)  # lis r15 / ori r15: the list's address
    if data.count(load) != 1:
        raise GameFailed("Dolphin's code handler is not the expected one")
    at = data.index(load)
    data[at:at + 8] = struct.pack('>II', 0x3DE00000 | LIST_AT >> 16, 0x61EF0000 | LIST_AT & 0xFFFF)
    return bytes(data)


def patch_xml():
    branch = 0x48000000 | (HANDLER_ENTRY - HOOK_AT) & 0x3FFFFFC
    words = [*POKES, EFFECT_HEAP, (HOOK_AT, branch, RETURN)]
    lines = [f'    <memory offset="0x{at:08X}" value="{new:08X}"' + (f' original="{old:08X}"' if old else '') + '/>' for at, new, old in words]
    return '\n'.join(['<wiidisc version="1">', '  <id game="RSBE01"/>', '  <options><section name="Project M"><option id="pm" name="Project M" default="1">',
                      '    <choice name="On"><patch id="pm"/></choice>', '  </option></section></options>', '  <patch id="pm">',
                      f'    <memory offset="0x{HANDLER_AT:08X}" valuefile="handler.bin"/>',
                      f'    <memory offset="0x{LIST_AT:08X}" valuefile="codes.bin"/>', *lines, '  </patch>', '</wiidisc>', ''])


def prepare(disc, dolphin):
    """Write the boot files for this disc image. Returns the file Dolphin starts."""
    if not CODES.is_file():
        raise GameFailed('Project M 3.6+mf is not unpacked in .runner-local/project-m/files')
    if sha256(CODES) != CODES_SHA256:
        raise GameFailed('The Project M files are not the 3.6+mf release')
    BOOT.mkdir(parents=True, exist_ok=True)
    USER.mkdir(parents=True, exist_ok=True)
    (BOOT / 'codes.bin').write_bytes(codes(CODES.read_bytes()))
    (BOOT / 'handler.bin').write_bytes(handler((dolphin / 'Sys' / 'codehandler.bin').read_bytes()))
    (BOOT / 'projectm.xml').write_text(patch_xml(), encoding='utf8')
    start = BOOT / 'projectm.json'
    start.write_text(json.dumps({'type': 'dolphin-game-mod-descriptor', 'version': 1, 'base-file': disc.resolve().as_posix(),
                                 'display-name': 'Project M', 'riivolution': {'patches': [{
                                     'xml': (BOOT / 'projectm.xml').as_posix(), 'root': BOOT.as_posix(),
                                     'options': [{'section-name': 'Project M', 'option-id': 'pm', 'choice': 1}]}]}}, indent=1), encoding='utf8')
    return start


def card_settings():
    """Dolphin's SD card settings. The first start packs the files into the card image; later starts use it as it is,
    read-only, so no match can change what the next one plays."""
    return {'Core': {'WiiSDCard': 'True', 'WiiSDCardAllowWrites': 'False', 'WiiSDCardEnableFolderSync': str(not IMAGE.is_file())},
            'General': {'WiiSDCardPath': IMAGE.as_posix(), 'WiiSDCardSyncFolder': CARD.as_posix()}}


def unpack(release):
    """Unpack the checked release where the runner looks for it."""
    if sha256(release) != ZIP_SHA256:
        raise GameFailed('This is not projectm_homebrew3.6-mf.zip')
    with zipfile.ZipFile(release) as file:
        file.extractall(CARD.parent)  # the zip holds the homebrew3.6-mf folder
    if sha256(CODES) != CODES_SHA256:
        raise GameFailed('Project M did not unpack correctly')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    unpack(sys.argv[1])
    print(f'Project M 3.6+mf is in {CARD}')
