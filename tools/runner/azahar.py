"""Azahar 2127.1.1, the 3DS emulator, and its scripting port: Python reads and writes the running game's memory and
presses its buttons, Circle Pad and touch screen through it, with no window focus and nothing patched into the game.

The port is Azahar's own RPC server (Settings > Debugging > Enable RPC server; src/core/rpc in Azahar's source, client in
its scripting/AzaharRPC.py): UDP on localhost:45987, a 16-byte header (version 2, request ID, type, size) and at most
32 KiB of data a request. Addresses are the game process's own virtual addresses. The 3DS is little-endian.
"""

import random
import socket
import struct
import time

from games import ROOT

APP = ROOT / '.runner-local' / 'azahar-2127.1.1' / 'app'
DATA = (ROOT / '.runner-local').resolve() / '3ds'  # through the worktree's link, to the real folder
AZAHAR_SHA256 ='909c77444f3d76fa47d507fe79d68d08e81b922521231512b2429928d3098255'
PORT = 45987
VERSION, HEADER, MAX_DATA = 2, 0x10, 32 * 1024
READ, WRITE, PROCESSES, PROCESS, SCREENSHOT, READ_SCREENSHOT, PERF, _, SAVE_STATE, LOAD_STATE, INPUT = range(1, 12)
BUTTONS = {'A': 1 << 0, 'B': 1 << 1, 'SELECT': 1 << 2, 'START': 1 << 3, 'RIGHT': 1 << 4, 'LEFT': 1 << 5, 'UP': 1 << 6,
           'DOWN': 1 << 7, 'R': 1 << 8, 'L': 1 << 9, 'X': 1 << 10, 'Y': 1 << 11, 'ZL': 1 << 14, 'ZR': 1 << 15}
TOUCH, CIRCLE = 1 << 2, 1 << 3
CIRCLE_MAX = 0x9A
SCREENSHOT_RAW = 1 << 1

# Azahar's own settings for a runner copy (user/config/qt-config.ini, Qt's ini format: key and key\default)
SETTINGS = {
    'Debugging': {'enable_rpc_server': 'true'},
    'Miscellaneous': {'check_for_update_on_start': 'false'},
    # The game draws in a window of its own ("... | Primary Window"), without Azahar's menu bar, which is a Qt widget the
    # TV frame can't take away; the main window with the game list is hidden once the game's is there (only_game_window).
    'UI': {'confirmClose': 'false', 'firstStart': 'false', 'calloutFlags': '4294967295', 'showConsole': 'false',
           'pauseWhenInBackground': 'false', 'muteWhenInBackground': 'false', 'hideInactiveMouse': 'true',
           'singleWindowMode': 'false', 'showStatusBar': 'false'},
    'WebService': {'enable_telemetry': 'false'},
}


def configure(watched, fullscreen, layout=1, scale=3, fast=False):
    """Writes the settings the runner needs into the copy's portable config. layout 1 shows the top screen alone; scale is
    the internal resolution (3 draws the top screen at 1200x720). fast runs the game as fast as the PC can."""
    path = APP / 'user' / 'config' / 'qt-config.ini'
    path.parent.mkdir(parents=True, exist_ok=True)
    wanted = {section: dict(keys) for section, keys in SETTINGS.items()}
    wanted.setdefault('UI', {})['fullscreen'] = 'true' if watched and fullscreen else 'false'
    wanted['Layout'] = {'layout_option': str(layout), 'swap_screen': 'false'}
    wanted['Renderer'] = {'resolution_factor': str(scale), 'frame_limit': '0' if fast else '100',
                          'use_vsync': 'false' if fast else 'true'}
    wanted['Audio'] = {'volume': '1' if watched else '0'}
    # The console's NAND and SD card, with the game's save and extra data, live in a short folder of their own: the extra
    # data's paths are long enough to pass Windows' 260-character limit inside the app folder, and the game then refuses
    # to start ("the SD card and/or extra data is unavailable").
    wanted['Data%20Storage'] = {'use_virtual_sd': 'true', 'use_custom_storage': 'true',
                                'nand_directory': str(DATA / 'nand').replace('\\', '/') + '/',
                                'sdmc_directory': str(DATA / 'sdmc').replace('\\', '/') + '/'}
    lines = path.read_text(encoding='utf8').splitlines() if path.is_file() else []
    out, section, seen = [], None, set()

    def missing(name):
        return [f'{key}={value}' for key, value in wanted.get(name, {}).items() if (name, key) not in seen] \
            + [f'{key}\\default=false' for key in wanted.get(name, {}) if (name, key + '\\default') not in seen]
    for line in lines:
        if line.startswith('[') and line.endswith(']'):
            if section is not None:
                out += missing(section)
            section = line[1:-1]
            out.append(line)
            continue
        key = line.split('=', 1)[0]
        base = key[:-len('\\default')] if key.endswith('\\default') else key
        if section in wanted and base in wanted[section]:
            seen.add((section, key))
            out.append(f'{key}=false' if key.endswith('\\default') else f'{key}={wanted[section][base]}')
            continue
        out.append(line)
    if section is not None:
        out += missing(section)
    for name in wanted:
        if not any(line == f'[{name}]' for line in out):
            out += [f'[{name}]'] + missing(name)
    path.write_text('\n'.join(out) + '\n', encoding='utf8')


GAME_WINDOW = ' | Primary Window'  # the end of the game window's title


def only_game_window(pid):
    """Hides Azahar's main window once the game's own window is open. True when done."""
    import win32con
    import win32gui
    import win32process
    found = []
    win32gui.EnumWindows(lambda w, _: found.append(w) if win32process.GetWindowThreadProcessId(w)[1] == pid
                         and win32gui.IsWindowVisible(w) else None, None)
    if not any(win32gui.GetWindowText(w).endswith(GAME_WINDOW) for w in found):
        return False
    for window in found:
        if not win32gui.GetWindowText(window).endswith(GAME_WINDOW):
            win32gui.ShowWindow(window, win32con.SW_HIDE)
    return True


class Rpc:
    """A client of Azahar's scripting port. Every call but a screenshot is safe to send again, so lost packets are."""

    def __init__(self, port=PORT, timeout=0.5, retries=6):
        self.address, self.timeout, self.retries = ('127.0.0.1', port), timeout, retries
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 1 << 20)
        self.held = (0, None, None)

    def request(self, kind, data, timeout=None, resend=True):
        ident = random.getrandbits(32)
        packet = struct.pack('<4I', VERSION, ident, kind, len(data)) + data
        self.sock.settimeout(timeout or self.timeout)
        for _ in range(self.retries + 1 if resend else 1):
            self.sock.sendto(packet, self.address)
            try:
                while True:
                    reply = self.sock.recv(MAX_DATA + HEADER)
                    version, got, got_kind, size = struct.unpack_from('<4I', reply)
                    if (version, got, got_kind) == (VERSION, ident, kind) and size == len(reply) - HEADER:
                        return reply[HEADER:]
            except socket.timeout:
                continue
            except ConnectionResetError:  # nothing listening yet: Windows reports the ICMP reply this way
                time.sleep(timeout or self.timeout)
        raise TimeoutError('Azahar did not answer')

    def ready(self):
        try:
            self.request(PROCESS, struct.pack('<II', 0, 0), timeout=0.3, resend=False)
            return True
        except (TimeoutError, OSError):
            return False

    def read(self, address, size):
        out = bytearray()
        while size > 0:
            part = self.request(READ, struct.pack('<II', address, min(size, MAX_DATA)))
            if not part:
                raise OSError(f'3DS memory at {address:#x} could not be read')
            out += part
            address += len(part)
            size -= len(part)
        return bytes(out)

    def write(self, address, data):
        for at in range(0, len(data), MAX_DATA - 8):
            part = data[at:at + MAX_DATA - 8]
            self.request(WRITE, struct.pack('<II', address + at, len(part)) + part)

    def u8(self, address):
        return self.read(address, 1)[0]

    def u16(self, address):
        return struct.unpack('<H', self.read(address, 2))[0]

    def u32(self, address):
        return struct.unpack('<I', self.read(address, 4))[0]

    def s32(self, address):
        return struct.unpack('<i', self.read(address, 4))[0]

    def f32(self, address):
        return struct.unpack('<f', self.read(address, 4))[0]

    def processes(self):
        found, start = {}, 0
        while True:
            reply = self.request(PROCESSES, struct.pack('<II', start, 0x7FFFFFFF))
            count = struct.unpack_from('<I', reply)[0] if reply else 0
            if not count:
                return found
            for k in range(count):
                pid, title, name = struct.unpack_from('<IQ8s', reply, 4 + 0x14 * k)
                found[pid] = (title, name.rstrip(b'\0').decode('ascii', 'replace'))
            start += count

    def use_process(self, pid):
        self.request(PROCESS, struct.pack('<II', 1, pid))

    def screenshot(self, scale=1, bottom=False):
        """(width, height, RGB888 bytes) of the next frame: the main window, or the bottom screen's window."""
        reply = self.request(SCREENSHOT, struct.pack('<II', scale, SCREENSHOT_RAW | (1 if bottom else 0)), timeout=30, resend=False)
        result, width, height, size = struct.unpack_from('<4I', reply)
        if result:
            raise RuntimeError(f'Azahar screenshot failed ({result})')
        parts, got = [], 0
        while got < size:
            part = self.request(READ_SCREENSHOT, struct.pack('<II', got, min(size - got, MAX_DATA)))
            parts.append(part)
            got += len(part)
        return width, height, b''.join(parts)

    def perf(self):
        reply = self.request(PERF, struct.pack('<II', 0, 0))
        names = ('system_fps', 'game_fps', 'vblank', 'hle_svc', 'hle_ipc', 'gpu', 'swap', 'remaining', 'speed')
        return dict(zip(names, struct.unpack_from('<9d', reply))) if len(reply) >= 72 else None

    def hold(self, *buttons, touch=None, stick=None):
        """Holds buttons, a touch on the bottom screen ((x, y) of its 320x240) and the Circle Pad ((x, y), -1 to 1, y up)
        until the next call. Nothing held when called with nothing."""
        mask = 0
        for name in buttons:
            mask |= BUTTONS[name.upper()]
        flags, tx, ty, cx, cy = 0, 0, 0, 0, 0
        if touch is not None:
            flags |= TOUCH
            tx, ty = (max(0, min(319, int(touch[0]))), max(0, min(239, int(touch[1]))))
        if stick is not None:
            flags |= CIRCLE
            cx, cy = (int(round(max(-1, min(1, v)) * CIRCLE_MAX)) for v in stick)
        self.request(INPUT, struct.pack('<IIHHhh', mask, flags, tx, ty, cx, cy))

    def release(self):
        self.hold()

    def press(self, *buttons, touch=None, stick=None, seconds=0.1, gap=0.3):
        self.hold(*buttons, touch=touch, stick=stick)
        time.sleep(seconds)
        self.release()
        time.sleep(gap)

    def tap(self, x, y, seconds=0.12, gap=0.5):
        self.press(touch=(x, y), seconds=seconds, gap=gap)

    def close(self):
        try:
            self.release()
        except (TimeoutError, OSError):
            pass
        self.sock.close()
