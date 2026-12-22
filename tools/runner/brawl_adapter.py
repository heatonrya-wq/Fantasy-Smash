"""Super Smash Bros. Brawl (USA, RSBE01 revision 2) in Dolphin 2609b. Python reads and writes the game's memory from
outside (dolphin_memory.py); nothing is patched into the game.

Layouts and names come from BrawlHeaders (Sammi-Husky) and its RSBE01.lst symbol map, checked live on this disc:

- Boot reaches VS mode without menus. The scene manager (gfSceneManager at 0x805B8BA0) finds the next sequence by
  name, so swapping the names of sqTitle and sqVsMelee makes boot go to VS mode's character select. The VS sequence then
  runs its own steps: told the stage select ended with a stage (step 7, result 1), it loads the battle the normal way.
- Battle settings are gmGlobalModeMelee (GameGlobal+0x08) and gmSetRule (GameGlobal+0x1C), written until the battle
  has started, so nothing the menus copy over them survives.
- During the battle, each fighter's ftOwnerData holds its damage (+0x24), stocks (+0x34), the stocks it took from each
  player (+0x38), its self-destructs (+0x58) and the damage it took from each player (+0x850). The game's own counters
  decide who gets the credit, as in Smash 64.
"""

import configparser
import random
import struct
import threading
import time
from pathlib import Path

import brawl_songs
import match_trace as trace
from adapter import GameAdapter, GameFailed
from background import BackgroundProcess
from dolphin_memory import DolphinMemory
from games import BRAWL, ROOT, sha256

DOLPHIN = ROOT / '.runner-local' / 'dolphin-2609b' / 'app'
DOLPHIN_SHA256 = '7d686bbe88539a0373ec2f0c29d6a810263ecd23a06ace89df9ed02101f3a2a2'
GAME_ID = 'RSBE01'
FPS = 60
WATCHED_SIZE = (1600, 900)  # Brawl draws 16:9
START_SECONDS = 150
STALL_SECONDS = 60
SAMPLE_SECONDS = 1 / 30

SCENE_MANAGER = 0x805B8BA0  # gfSceneManager: current scene +0x04, next +0x08, current sequence +0x10, scene tables +0x18 and +0x1A8
GAME_GLOBAL = 0x805A00E0  # g_GameGlobal
STAGE_FRAMES = 30  # from the first fighter's arrival until the stage has replaced the menu on screen; the countdown's 3 comes later
FRAME_COUNTER = 0x805A084C  # counts every frame since boot (0x805A07BC next to it restarts now and then)
MELEE_MODULE = 27  # sora_melee; g_ftManager is at its .bss + 0x2E68 (RSBE01.lst)
RULE_STOCK, PLAYERS = 1, 4
STEP_STAGE_CHOSEN, RESULT_CHOSEN = 7, 1  # sqVsMelee's step after the stage select, and that scene's "a stage was chosen" result
EXIT = 2  # the scene manager's state for "the current scene has ended"
STRAP_PHASE, STRAP_WAITING, STRAP_DONE_WAITING = 0x28, 5, 6  # scStrap's phase: 5 shows the Wii Remote safety screen
PAD_SYSTEM = 0x805A0040  # g_gfPadSystem (BrawlHeaders gf_pad_system.h): pads at +0x40 (raw), +0x244 (debug, game, menu), +0x844 (merged)
PAD_STATUSES = [0x40 + 0x40 * k for k in range(8)] + [0x244 + 0x40 * k for k in range(24)] + [0x844, 0x884, 0x8C4, 0x904]
PRESS_A = struct.pack('>I', 0x100) * 6  # gfPadStatus: buttons now, now again, held, pressed, released, pressed again
BOOT_PROMPT_SECONDS = 3  # a boot with a save passes scBoot well within this; a fresh install's save prompt waits there
# until the boot's background loading has run and a timer runs out (about 21 seconds); 6 starts its fade-out. Moving it
# on at once still waits for the loading, so the boot is about 8 seconds shorter. Ending the scene from outside instead
# cut the loading short and the boot stuck later (December 21, 2026).
CPU = 1  # gmPlayerInitData state
CHANGE = 0x80816AF0  # ftManager's "change this fighter's form" call, which ftEntry carries out a few frames later
# Every call to it in the fighter modules whose two forms are separate fighters here: Zelda and Sheik (ft_zelda) and Samus
# and Zero Suit Samus (ft_samus), from down-B and Final Smashes. Module IDs from RSBE01.lst; offsets in each .text, found
# live. Each call asks for the other form (cntlzw r0,r0 then rlwinm r5,r0,27,24,31 turn the current form 0 or 1 into the
# other); the lock makes it ask for the current one (nop, then mr r5,r0). The change still runs, so moves that wait for it finish, but the fighter
# comes back as itself. Bowser and Wario keep theirs: Giga Bowser and Wario-Man are part of their Final Smashes.
# Zero Suit Samus's Final Smash (ft_samus +0x179AC, in ftSZerosuit's code) is the change itself: the suit flying back on
# is the attack. With the lock it plays its animation and she comes back as herself, which Ryan chose (December 21,
# 2026). Skipping the call froze her, and changing her back from outside after a real change left her without animations.
LOCKED_FORMS = {94: (0x9200, 0x9EEC, 0x179AC), 104: (0x9AE8, 0x1AF44)}
COUNT_ZEROS, OTHER_FORM, SAME_FORM = 0x7C000034, 0x5405DE3E, 0x7C050378
NOP = 0x60000000
LOCKED_KINDS = {0x03, 0x0D, 0x0E, 0x18}  # ftKind: Samus, Zelda, Sheik, Zero Suit Samus
SOUND = 0x805A01D0  # g_sndSystem: a flag that music is on at +0x6EF and the song playing at +0x6E4 (getBGMId, 0x80073FE8)
FREQUENCIES = {'off': 0, 'low': 1, 'medium': 2, 'high': 3}  # gmMeleeInitData's item frequency


POKE_BALL, ASSIST_TROPHY = 61, 62
POKEMON_BITS, ASSIST_BITS = range(64 + 2, 96), range(96 + 5, 128)  # every Pokémon and every Assist Trophy character


def pick_song(settings, rand=random):
    """The song word a battle starts with: the stage's My Music group in the top byte, then the song. The voted song, or
    one drawn by the game's own odds. The game draws in the VS sequence, before the runner has set the stage, so left
    alone every match played one of Battlefield's songs."""
    group, songs = brawl_songs.SONGS[settings['stage']]
    if settings.get('song'):
        song = int(settings['song'])
        if song not in [row[0] for row in songs]:
            raise GameFailed(f"Stage {settings['stage']} has no song {song}")
    else:
        song = rand.choices([row[0] for row in songs], [row[2] for row in songs])[0]
    return group << 24 | song


def item_switch(items):
    """gmItSwitch (16 bytes) with only these items on. Bit n is the n-th field of BrawlHeaders' gmItSwitch, counted from
    the first byte's top bit (bit 63, the Smash Ball, was confirmed in a live match). Containers (bit 60) are never on.
    A Poké Ball or Assist Trophy brings out every Pokémon or Assist Trophy character, so it never opens empty."""
    bits = set(items)
    if POKE_BALL in bits:
        bits |= set(POKEMON_BITS)
    if ASSIST_TROPHY in bits:
        bits |= set(ASSIST_BITS)
    switch = bytearray(16)
    for bit in bits:
        switch[bit // 8] |= 0x80 >> bit % 8
    return bytes(switch)


def configure(ini, fast, watched, fullscreen):
    """Dolphin's own settings for one match: a hidden balance run must never leave the next watched match fast or blank."""
    config = configparser.ConfigParser()
    config.optionxform = str
    Path(ini).parent.mkdir(parents=True, exist_ok=True)  # a fresh install has no settings yet
    config.read(ini)
    width, height = WATCHED_SIZE
    for section, values in {'Analytics': {'PermissionAsked': 'True', 'Enabled': 'False'},
                            'Interface': {'ConfirmStop': 'False', 'UsePanicHandlers': 'False', 'PauseOnFocusLost': 'False'},
                            'AutoUpdate': {'UpdateTrack': ''},
                            'Core': {'EmulationSpeed': '0.0' if fast else '1.0', 'GFXBackend': 'D3D' if watched else 'Null'},
                            'DSP': {'Backend': 'Cubeb' if watched else 'No Audio Output'},
                            'Display': {'Fullscreen': str(bool(watched and fullscreen)), 'RenderToMain': 'False',
                                        'RenderWindowWidth': str(width), 'RenderWindowHeight': str(height)}}.items():
        if not config.has_section(section):
            config.add_section(section)
        config[section].update(values)
    if config.has_section('General'):
        config['General'].pop('GDBPort', None)  # a debugger left on by a development run would hold the boot
    with open(ini, 'w') as file:
        config.write(file)
    graphics = configparser.ConfigParser()
    graphics.optionxform = str
    gfx = Path(ini).with_name('GFX.ini')
    graphics.read(gfx)
    if not graphics.has_section('Settings'):
        graphics.add_section('Settings')
    graphics['Settings']['InternalResolution'] = '3' if watched else '1'  # 3x native is 1080p; hidden runs draw nothing anyway
    with open(gfx, 'w') as file:
        graphics.write(file)


def enlarge(pid):
    """Give Dolphin's game window a 1600x900 picture without taking focus. Dolphin opens it at 640x480 whatever its
    settings say; a league match's frame cues place it themselves."""
    import win32con
    import win32gui
    import win32process
    found = []

    def check(window, _):
        if win32gui.IsWindowVisible(window) and win32process.GetWindowThreadProcessId(window)[1] == pid and ' | ' in win32gui.GetWindowText(window):
            found.append(window)
    win32gui.EnumWindows(check, None)
    for window in found:
        outer, inner = win32gui.GetWindowRect(window), win32gui.GetClientRect(window)
        width, height = WATCHED_SIZE
        win32gui.SetWindowPos(window, 0, 0, 0, width + outer[2] - outer[0] - inner[2], height + outer[3] - outer[1] - inner[3],
                              win32con.SWP_NOACTIVATE | win32con.SWP_NOMOVE | win32con.SWP_NOZORDER)
    return bool(found)


class Game:
    """Brawl's memory, as the runner uses it."""

    def __init__(self, memory):
        self.m = memory
        self.scenes = self.sequences = None

    def ready(self):
        """True once the scene manager knows every scene and sequence the runner needs."""
        if not self.m.find():
            return False
        try:
            scenes, sequences = self._objects(0x18, 0x270), self._objects(0x1A8, 0x274)
        except (ValueError, OSError):
            return False
        if {'scSelctCharacter', 'scMelee', 'scVsResult'} <= set(scenes) and {'sqTitle', 'sqVsMelee'} <= set(sequences):
            self.scenes, self.sequences = scenes, sequences
            return True
        return False

    def _objects(self, table, count):
        found = {}
        for i in range(self.m.u32(SCENE_MANAGER + count)):
            obj = self.m.u32(SCENE_MANAGER + table + 4 * i)
            name = self.m.pointer(obj)
            if name:
                found[self.m.read(name, 24).split(b'\0')[0].decode('ascii', 'replace')] = obj
        return found

    def scene(self):
        return self.m.u32(SCENE_MANAGER + 0x04)

    def sequence(self):
        return self.m.u32(SCENE_MANAGER + 0x10)

    def swap_names(self, first, second):
        a, b = self.sequences[first], self.sequences[second]
        name_a, name_b = self.m.read(a, 4), self.m.read(b, 4)
        self.m.write(a, name_b)
        self.m.write(b, name_a)

    def frame(self):
        return self.m.u32(FRAME_COUNTER)

    def skip_safety_screen(self):
        """Move the Wii Remote safety screen on if it is waiting. True when it was moved on."""
        strap = self.scenes.get('scStrap')
        if strap and self.scene() == strap and self.m.u32(strap + STRAP_PHASE) == STRAP_WAITING:
            self.m.write(strap + STRAP_PHASE, struct.pack('>I', STRAP_DONE_WAITING))
            return True
        return False

    def press_a(self):
        """Press A on every pad Brawl reads. The game rewrites its pads each frame, so callers repeat this until the
        screen moves on. Used only for a fresh install's 'Create a new save file?' prompt, whose cursor starts on Yes."""
        pads = self.m.u32(PAD_SYSTEM)
        for offset in PAD_STATUSES:
            self.m.write(pads + offset, PRESS_A)

    def write_settings(self, settings):
        gg = self.m.u32(GAME_GLOBAL)
        mode, rules = self.m.u32(gg + 0x08), self.m.u32(gg + 0x1C)
        init = mode + 0x08  # gmMeleeInitData
        byte = self.m.u8(init + 0x01)
        self.m.write(init + 0x01, bytes([(byte & 0x03) | RULE_STOCK << 5 | PLAYERS << 2]))
        byte = self.m.u8(init + 0x02)
        self.m.write(init + 0x02, bytes([(byte & 0xFE) | int(settings.get('team_attack', True))]))
        self.m.write(init + 0x0B, b'\x01')  # teams
        items = settings.get('items') or []
        self.m.write(init + 0x0E, bytes([FREQUENCIES[settings.get('item_frequency', 'off')] if items else 0]))
        self.m.write(init + 0x12, struct.pack('>HB', settings['stage'], 0))
        self.m.write(init + 0x18, struct.pack('>i', 0))  # no time limit
        if 'song_word' in settings:
            self.m.write(init + 0x54, struct.pack('>I', settings['song_word']))
        self.m.write(init + 0x28, item_switch(items))  # everything off the list stays off, containers included
        byte = self.m.u8(rules + 0x02)
        self.m.write(rules + 0x02, bytes([(byte & 0xF8) | RULE_STOCK]))
        self.m.write(rules + 0x04, bytes([settings['stocks']]))
        self.m.write(rules + 0x08, bytes([0, int(settings.get('team_attack', True))]))  # stock time limit none, team attack
        for slot, fighter in enumerate(settings['fighters']):
            player = mode + 0x98 + slot * 0x5C  # gmPlayerInitData
            self.m.write(player, bytes([fighter['character'], CPU, slot, slot, settings['stocks']]))
            self.m.write(player + 0x0B, bytes([fighter['team']]))
            self.m.write(player + 0x1E, bytes([0, fighter['level']]))

    def write_selection(self, settings):
        """The character select's own player list (GameGlobal+0x10), which the VS sequence copies into the battle when the
        character select ends. Only players active there get the battle's per-player setup, such as their place on the
        damage display, so all four are made active CPUs."""
        selection = self.m.u32(self.m.u32(GAME_GLOBAL) + 0x10)
        for slot, fighter in enumerate(settings['fighters']):
            player = selection + 0xB8 + slot * 0x5C
            self.m.write(player, bytes([fighter['character'], CPU]))
            self.m.write(player + 0x0B, bytes([fighter['team']]))

    def song(self):
        """The song playing now, or None."""
        sound = self.m.u32(SOUND)
        return self.m.u32(sound + 0x6E4) if self.m.u8(sound + 0x6EF) else None

    def read_settings(self):
        gg = self.m.u32(GAME_GLOBAL)
        mode = self.m.u32(gg + 0x08)
        init = mode + 0x08
        fighters = []
        for slot in range(PLAYERS):
            player = mode + 0x98 + slot * 0x5C
            fighters.append({'character': self.m.u8(player), 'level': self.m.u8(player + 0x1F), 'team': self.m.u8(player + 0x0B)})
        return {'stage': self.m.u16(init + 0x12), 'stocks': self.m.u8(mode + 0x98 + 0x04), 'rule': self.m.u8(init + 0x01) >> 5,
                'team_attack': bool(self.m.u8(init + 0x02) & 1),
                'items': [bit for bit in range(64) if self.m.u8(init + 0x28 + bit // 8) & 0x80 >> bit % 8],
                'item_frequency': {v: k for k, v in FREQUENCIES.items()}.get(self.m.u8(init + 0x0E), 'off'),
                'item_switch': self.m.read(init + 0x28, 16).hex(), 'fighters': fighters}

    def arrived(self):
        """The ftOwnerData of each slot whose fighter is in the battle. The first one comes as the stage appears, about a second before the countdown's 3."""
        bss = self._module_section(MELEE_MODULE, 6)
        manager = self.m.pointer(bss + 0x2E68) if bss else None
        entries = manager and self.m.pointer(manager + 0x154)
        first = entries and self.m.pointer(entries)
        if not first:
            return {}
        found = {}
        for index in range(self.m.u32(entries + 4)):
            entry = first + index * 0x244
            owner = self.m.pointer(entry + 0x28)
            data = owner and self.m.pointer(owner)
            slot = self.m.s32(entry + 0x54)
            if data and 0 <= slot < PLAYERS:
                found[slot] = data
        return found

    def owners(self):
        """Each slot's ftOwnerData, or None while the battle's fighters are not all there."""
        found = self.arrived()
        return [found[slot] for slot in range(PLAYERS)] if len(found) == PLAYERS else None

    def lock_forms(self):
        """Stop Zelda, Sheik, Samus and Zero Suit Samus from changing form. Returns how many calls are locked.
        Each place is checked to hold the expected code first, so a different version of the game is left alone."""
        locked = 0
        for module, offsets in LOCKED_FORMS.items():
            text = self._module_section(module, 1)
            for offset in offsets if text else ():
                at = text + offset
                call, flip, choice = self.m.u32(at), self.m.u32(at - 0x10), self.m.u32(at - 0xC)
                if call == NOP:  # skipped by an older lock in this session: put the call back
                    call = 18 << 26 | ((CHANGE - at) & 0x3FFFFFC) | 1
                    self.m.write(at, struct.pack('>I', call))
                if not (call >> 26 == 18 and call & 3 == 1 and (at + ((call & 0x3FFFFFC) ^ 0x2000000) - 0x2000000) & 0xFFFFFFFF == CHANGE):
                    continue
                if flip == COUNT_ZEROS and choice in (OTHER_FORM, SAME_FORM):
                    self.m.write(at - 0x10, struct.pack('>II', NOP, SAME_FORM))
                    flip, choice = NOP, SAME_FORM
                locked += flip == NOP and choice == SAME_FORM
        return locked

    def forms(self, entries):
        """Each slot's current fighter kind (ftKind): the active one of its entry's forms."""
        found = []
        for entry in entries:
            active = self.m.u8(entry + 0x0A)
            found.append(self.m.u32(entry + 0x30 + 8 * active) if active < 4 else None)
        return found

    def entries(self):
        bss = self._module_section(MELEE_MODULE, 6)
        manager = bss and self.m.pointer(bss + 0x2E68)
        table = manager and self.m.pointer(manager + 0x154)
        first = table and self.m.pointer(table)
        return [first + slot * 0x244 for slot in range(PLAYERS)] if first else None

    def _module_section(self, module_id, section):
        """Where a loaded REL module's section is, from the OS module list (first module at 0x800030C8)."""
        module, seen = self.m.u32(0x800030C8), 0
        while module and seen < 64:
            if self.m.u32(module) == module_id:
                table = self.m.u32(module + 0x10)
                return self.m.u32(table + 8 * section) & ~1
            module, seen = self.m.u32(module + 4), seen + 1
        return None

    def counters(self, owners):
        """[stocks, percent, stocks taken from each slot (4), self-destructs, damage taken from each slot (4)] per slot."""
        rows = []
        for data in owners:
            raw = self.m.read(data + 0x24, 4) + self.m.read(data + 0x34, 0x26) + self.m.read(data + 0x850, 16)
            percent, = struct.unpack_from('>f', raw, 0)
            stocks, = struct.unpack_from('>i', raw, 4)
            taken = struct.unpack_from('>4i', raw, 8)
            sds, = struct.unpack_from('>H', raw, 4 + 0x24)
            damage = struct.unpack_from('>4f', raw, 4 + 0x26)
            rows.append([stocks, round(percent, 2), *taken, sds, *(round(x, 2) for x in damage)])
        return rows


def to_sample(rows, before):
    """One trace sample from the game's counters. before is the previous rows, or None."""
    fighters = []
    for victim, now in enumerate(rows):
        stocks, percent, sds = now[0], now[1], now[6]
        hit_by = ko_by = None
        if before:
            old = before[victim]
            gains = [now[7 + a] - old[7 + a] for a in range(PLAYERS)]
            if max(gains) > 0.001:
                hit_by = gains.index(max(gains))
            if sds > old[6]:
                ko_by = -1
            else:
                for attacker, other in enumerate(rows):
                    if other[2 + victim] > before[attacker][2 + victim]:
                        ko_by = attacker
        fighters.append({'stocks': max(stocks, 0), 'percent': max(0.0, percent), 'hitBy': hit_by, **({'koBy': ko_by} if ko_by is not None else {})})
    return fighters


class BrawlAdapter(GameAdapter):
    game_id = 'brawl'
    game = BRAWL

    def __init__(self, image, worker=0, speed=1, graphics=True, window=False, fullscreen=False, frame=None, **_):
        self.image, self.worker, self.fast, self.window, self.frame = Path(image), worker, speed == 0, window, frame
        self.fullscreen = fullscreen
        self.process = self.thread = self.trace = self.memory = None
        self.locked = 0
        self.states, self.changed, self.done, self.error = [], threading.Condition(), False, None

    def launch(self):
        exe = DOLPHIN / 'Dolphin.exe'
        for path in (exe, self.image):
            if not path.is_file():
                raise FileNotFoundError(path)
        if sha256(exe) != DOLPHIN_SHA256:
            raise GameFailed('Brawl needs the verified Dolphin 2609b build')
        return {'runtimeBuild': f'Dolphin 2609b {DOLPHIN_SHA256[:16]}', 'gameImageSha256': self.game.check_image(self.image)}

    def setup_match(self, settings, folder):
        self.close()
        folder = Path(folder)
        folder.mkdir(parents=True, exist_ok=True)
        if len(settings['fighters']) != PLAYERS:
            raise GameFailed('Brawl matches need four fighters')
        unknown = set(settings.get('items') or []) - set(self.game.items)
        if unknown:
            raise GameFailed(f'Not Brawl items: {sorted(unknown)}')
        configure(DOLPHIN / 'User' / 'Config' / 'Dolphin.ini', self.fast, self.window, self.fullscreen)
        self.process = BackgroundProcess([DOLPHIN / 'Dolphin.exe', '-b', '-e', self.image], window=self.window, folder=DOLPHIN)
        if self.frame:  # out of sight while it boots; placed when the battle starts
            self.frame.hold(self.process.pid)
        self.settings, self.folder = settings, folder
        self.states, self.done, self.error = [], False, None
        try:
            game, owners = self._start(dict(settings, song_word=pick_song(settings)))
        except Exception:
            self.close()
            raise
        if not self.frame and self.window and not self.fullscreen:
            enlarge(self.process.pid)
        self.live, self.owners, self.first_frame = game, owners, game.frame()
        self.trace = trace.TraceWriter(folder / 'Game.trace.jsonl', self.game_id, settings, dict(game.read_settings(), song=game.song()), FPS, measures=())
        self.thread = threading.Thread(target=self._follow, daemon=True)
        self.thread.start()

    def _wait(self, deadline, what, check):
        while time.monotonic() < deadline:
            if self.process.poll() is not None:
                raise GameFailed('Dolphin closed before the battle started')
            result = check()
            if result:
                return result
            time.sleep(0.01)
        raise GameFailed(f'Brawl did not reach {what}')

    def _start(self, settings):
        deadline = time.monotonic() + START_SECONDS
        self.memory = self._wait(deadline, 'its memory', self._open)
        game = Game(self.memory)
        self._wait(deadline, 'its scene list', game.ready)
        game.swap_names('sqTitle', 'sqVsMelee')  # boot asks for the title; it gets VS mode
        try:
            boot, since = game.scenes.get('scBoot'), [None]

            def vs_mode():
                game.skip_safety_screen()
                if boot and game.scene() == boot:  # a fresh install stops here to ask about creating a save
                    since[0] = since[0] or time.monotonic()
                    if time.monotonic() - since[0] > BOOT_PROMPT_SECONDS:
                        game.press_a()
                else:
                    since[0] = None
                return game.sequence() == game.sequences['sqVsMelee']
            self._wait(deadline, 'VS mode', vs_mode)
        finally:
            game.swap_names('sqTitle', 'sqVsMelee')
        css = game.scenes['scSelctCharacter']
        self._wait(deadline, 'character select', lambda: game.scene() == css and self.memory.u32(SCENE_MANAGER + 0x288) == 1)
        if self.frame:  # a stream needs a moment to get hold of the game, so before it leaves the menus
            self.frame.near()
        time.sleep(3 if self.frame else 1)  # let the character select finish loading before it is ended
        game.write_selection(settings)
        game.write_settings(settings)
        self.memory.write(game.sequences['sqVsMelee'] + 0x08, struct.pack('>I', STEP_STAGE_CHOSEN))
        self.memory.write(SCENE_MANAGER + 0x284, struct.pack('>I', RESULT_CHOSEN))
        self.memory.write(SCENE_MANAGER + 0x288, struct.pack('>I', EXIT))

        def battle():
            game.write_settings(settings)
            return game.scene() == game.scenes['scMelee']
        self._wait(deadline, 'the battle', battle)
        shown, arrived = False, None

        def show():  # once the stage is there, before the countdown: until then the screen still holds the menu
            nonlocal shown
            if self.frame and not shown:
                shown = True
                self.frame.show()

        def fighters():
            nonlocal arrived
            if arrived is None and game.arrived():
                arrived = game.frame()
            if arrived is not None and game.frame() - arrived >= STAGE_FRAMES:
                show()
            owners = game.owners()
            return owners if owners and all(row[0] == settings['stocks'] for row in game.counters(owners)) else None
        until = time.monotonic() + 3
        while time.monotonic() < until:  # the countdown: nobody can move yet
            game.write_settings(settings)
            self.locked = game.lock_forms()
            fighters()
            time.sleep(0.005)
        owners = self._wait(deadline, 'its fighters', fighters)
        show()
        return game, owners

    def _open(self):
        try:
            memory = DolphinMemory(self.process.pid, GAME_ID)
        except OSError:
            return None
        if memory.find():
            return memory
        memory.close()
        return None

    def _follow(self):
        before, last, quiet = None, 0, time.monotonic()
        melee = self.live.scenes['scMelee']
        entries = self.live.entries()
        forms = self.live.forms(entries)
        forms_at_start = list(forms)
        changes = []
        try:
            while True:
                if self.process.poll() is not None:
                    raise GameFailed('Brawl closed before the battle ended')
                if self.live.scene() != melee:
                    if self.frame:
                        self.frame.over()
                    self._tell(self.trace.end(last, 'stocks', formChanges=changes, formLocks=self.locked))
                    return
                frame = self.live.frame() - self.first_frame
                if frame != last or before is None:
                    quiet = time.monotonic()
                elif time.monotonic() - quiet > STALL_SECONDS:
                    raise GameFailed('Brawl stopped responding')
                now = self.live.forms(entries)
                for slot, (was, kind) in enumerate(zip(forms, now)):
                    if kind != was and {was, kind} & LOCKED_KINDS:
                        if kind == forms_at_start[slot]:
                            for change in changes:
                                if change['slot'] == slot and 'back' not in change:
                                    change['back'] = frame
                        else:
                            changes.append({'frame': frame, 'slot': slot, 'from': was, 'to': kind})
                forms = now
                rows = self.live.counters(self.owners)
                if rows != before:
                    last = frame
                    self._tell(self.trace.sample(frame, to_sample(rows, before)))
                    before = rows
                time.sleep(SAMPLE_SECONDS)
        except Exception as error:  # noqa: BLE001 - reported by wait_for_end
            self.error = error if isinstance(error, GameFailed) else GameFailed(f'{type(error).__name__}: {error}')
        finally:
            with self.changed:
                self.done = True
                self.changed.notify_all()

    def _tell(self, state):
        with self.changed:
            self.states.append(state)
            self.changed.notify_all()

    def follow(self, folder):
        sent = 0
        while True:
            with self.changed:
                self.changed.wait_for(lambda: self.done or len(self.states) > sent)
                fresh, finished = self.states[sent:], self.done
            sent += len(fresh)
            yield from fresh
            if finished and sent == len(self.states):
                return

    def wait_for_end(self):
        try:
            self.thread.join()
            if self.error:
                raise self.error
            return self.folder / 'Game.trace.jsonl'
        finally:
            self.close()

    def finished_recording(self, folder):
        return trace.finished(folder)

    def extract_stats(self, recording):
        return trace.read(recording)[1]

    def played_song(self, recording, settings):
        song = trace.read(recording)[0]['read'].get('song')
        return str(song) if song and settings.get('song') else None

    def verify(self, recording, settings):
        start, _ = trace.read(recording)
        read = start['read']
        wrong = trace.mismatches(start, dict(settings, team_attack=settings.get('team_attack', True)), ('stage', 'stocks', 'team_attack'))
        if read.get('rule') != RULE_STOCK:
            wrong.append(f"rule: asked stock, got {read.get('rule')}")
        for change in (trace.end_record(recording) or {}).get('formChanges', []):
            if 'back' not in change:  # a fighter who changed and changed back ended the match as herself
                wrong.append(f"fighter {change['slot'] + 1} changed form at frame {change['frame']}")
        wanted = item_switch(settings.get('items') or []).hex()
        if read.get('item_switch') != wanted:
            wrong.append(f"item switch: asked {wanted}, got {read.get('item_switch')}")
        return wrong

    def close(self):
        if self.memory is not None:
            self.memory.close()
            self.memory = None
        if self.process is not None:
            if self.frame:
                self.frame.release()
            process, self.process = self.process, None
            process.kill_all()
            process.wait()
