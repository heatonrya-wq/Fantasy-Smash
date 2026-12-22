"""Project M tests that need no emulator. Those that read the release's own files are skipped on a PC without them."""

import configparser
import re
import struct
import tempfile
import unittest
import xml.etree.ElementTree as xml
from pathlib import Path
from unittest import mock

import export_projectm_catalog as export
import games
import projectm_files as files
from adapter import GameFailed
from brawl_adapter import BrawlAdapter, configure
from projectm_adapter import ProjectMAdapter

LIST = b'\x00\xd0\xc0\xde' * 2 + files.USB_GECKO + files.ALTERNATE + b'\xf0' + bytes(7)


class Codes(unittest.TestCase):
    def test_the_usb_code_goes_and_alternate_stages_are_off(self):
        kept = files.codes(LIST)
        self.assertEqual(len(kept), len(LIST) - len(files.USB_GECKO))
        self.assertNotIn(files.USB_GECKO, kept)
        self.assertNotIn(files.ALTERNATE, kept)
        self.assertEqual(kept[8:16], struct.pack('>II', 0x60000000, 0x60000000))

    def test_any_other_code_list_is_refused(self):
        for wrong in (b'', LIST.replace(files.USB_GECKO, b''), LIST.replace(files.ALTERNATE, b''), LIST + files.ALTERNATE):
            with self.assertRaises(GameFailed):
                files.codes(wrong)

    @unittest.skipUnless(files.CODES.is_file(), 'Project M is not on this PC')
    def test_the_release_code_list(self):
        self.assertEqual(games.sha256(files.CODES), files.CODES_SHA256)
        raw = files.CODES.read_bytes()
        kept = files.codes(raw)
        self.assertEqual(len(raw) - len(kept), 72)
        self.assertEqual(len(kept) % 8, 0)

    def test_the_handler_reads_the_list_from_its_new_place(self):
        size = 0x100
        own = files.HANDLER_AT + size - 8
        raw = bytearray(size)
        raw[0x20:0x28] = struct.pack('>II', 0x3DE08000, 0x61EF0000 | own & 0xFFFF)
        moved = files.handler(bytes(raw))
        self.assertEqual(struct.unpack('>II', moved[0x20:0x28]), (0x3DE08057, 0x61EF0000))
        with self.assertRaises(GameFailed):
            files.handler(bytes(size))

    def test_the_hook_branches_to_the_handler(self):
        memory = {int(m.get('offset'), 16): m for m in xml.fromstring(files.patch_xml()).iter('memory')}
        word = int(memory[files.HOOK_AT].get('value'), 16)
        self.assertEqual(word >> 26, 18)
        self.assertEqual(word & 3, 0)  # a plain branch: absolute and link bits off
        jump = ((word & 0x3FFFFFC) ^ 0x2000000) - 0x2000000
        self.assertEqual(files.HOOK_AT + jump, files.HANDLER_ENTRY)
        self.assertEqual(memory[0x804218EC].get('value'), '00095F00')
        self.assertEqual(memory[files.LIST_AT].get('valuefile'), 'codes.bin')

    def test_a_wrong_zip_is_refused_before_anything_is_unpacked(self):
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(files, 'CARD', Path(folder) / 'card'):
            wrong = Path(folder) / 'wrong.zip'
            wrong.write_bytes(b'PK')
            with self.assertRaises(GameFailed):
                files.unpack(wrong)
            self.assertFalse((Path(folder) / 'card').exists())


class Start(unittest.TestCase):
    def test_only_the_first_start_packs_the_card(self):
        with tempfile.TemporaryDirectory() as folder:
            image = Path(folder) / 'WiiSD.raw'
            with mock.patch.object(files, 'IMAGE', image):
                self.assertEqual(files.card_settings()['Core']['WiiSDCardEnableFolderSync'], 'True')
                image.write_bytes(b'')
                settings = files.card_settings()
            self.assertEqual(settings['Core']['WiiSDCardEnableFolderSync'], 'False')
            self.assertEqual(settings['Core']['WiiSDCardAllowWrites'], 'False')
            ini = Path(folder) / 'Dolphin.ini'
            configure(ini, fast=False, watched=True, fullscreen=False, more=settings)
            config = configparser.ConfigParser()
            config.read(ini)
            self.assertEqual(config['Core']['EmulationSpeed'], '1.0')
            self.assertEqual(config['Core']['WiiSDCard'], 'True')
            self.assertEqual(config['General']['WiiSDCardPath'], image.as_posix())

    def test_its_settings_and_save_are_apart_from_brawls(self):
        self.assertNotEqual(ProjectMAdapter('unused').user, BrawlAdapter('unused').user)
        self.assertIsInstance(games.get('project-m').adapter('unused'), ProjectMAdapter)
        self.assertIs(type(games.get('brawl').adapter('unused')), BrawlAdapter)


class Catalog(unittest.TestCase):
    def test_brawls_fighters_with_roy_and_mewtwo(self):
        game, brawl = games.get('project-m'), games.get('brawl')
        names = [game.characters[i] for i in game.fighter_ids]
        self.assertEqual(len(set(names)), 41)
        self.assertEqual(set(names) - {brawl.characters[i] for i in brawl.fighter_ids}, {'Roy', 'Mewtwo'})
        self.assertEqual((game.characters[0x32], game.characters[0x33]), ('Roy', 'Mewtwo'))

    def test_every_stage_is_in_a_brawl_slot(self):
        game = games.get('project-m')
        self.assertEqual(set(game.stages), set(games.get('brawl').stages))
        self.assertEqual(len(set(game.stages.values())), 41)
        self.assertEqual(game.stages[0x1F], 'Fountain of Dreams')
        self.assertNotIn(0x37, game.stages)  # the Training Room

    def test_the_website_has_the_same_ids(self):
        game = games.get('project-m')
        text = export.OUT.read_text(encoding='utf8')
        found = [(int(i), slug) for i, slug in re.findall(r'\[(\d+), "([^"]+)"', text)]
        league = [(i, export.slug(game.characters[i])) for i in game.fighter_ids if game.characters[i] not in export.LEFT_OUT]
        self.assertEqual(len(league), 39)
        self.assertEqual(found, league + [(i, export.slug(n)) for i, n in sorted(game.stages.items())]
                         + [(i, export.slug(n)) for i, n in sorted(game.items.items())])

    def test_every_league_fighter_has_a_portrait(self):
        faces = games.ROOT / 'apps/web/public/faces'
        game = games.get('project-m')
        for i in game.fighter_ids:
            name = f'{export.slug(game.characters[i])}.png'  # Brawl's own pictures, and Melee's for Roy and Mewtwo (apps/web/lib/faces.ts)
            self.assertTrue(any((faces / folder / name).is_file() for folder in ('brawl', 'melee')), game.characters[i])


if __name__ == '__main__':
    unittest.main()
