"""The runner's side of the Ultimate plugin's two files on Eden's emulated SD card (tools/runner/ultimate/plugin/src/lib.rs).

The plugin appends JSON lines to sdmc/fantasy/out.jsonl and runs the numbered commands it finds in sdmc/fantasy/cmd.txt.
"""

import json
import time
import uuid
import zlib
from pathlib import Path

# Controller button bits the menus read (the game's ButtonBitfield, as in the Training Modpack).
UP, RIGHT, DOWN, LEFT = 0x1, 0x2, 0x4, 0x8
X, A, B, Y = 0x10, 0x20, 0x40, 0x80
L, R, ZL, ZR = 0x100, 0x200, 0x400, 0x800
PLUS, MINUS = 0x40000, 0x80000


def hash40(text):
    """Ultimate's hash40: the CRC-32 of the text, with its length above it."""
    data = text.encode()
    return len(data) << 32 | zlib.crc32(data)


class Link:
    def __init__(self, sdmc):
        self.folder = Path(sdmc) / 'fantasy'
        self.folder.mkdir(parents=True, exist_ok=True)
        self.out, self.cmd = self.folder / 'out.jsonl', self.folder / 'cmd.txt'
        self.position, self.partial, self.events = 0, b'', []
        self.next_id = 1
        self.trips = None  # how often the last start went back to the stage select for its cards
        self.scene = None  # the screen the game opened last
        self.css = None  # the character select's address, while it is open
        self.song, self.streams = None, set()  # the song put in the battle's info, and the files the game has opened to stream since
        try:  # lines from an earlier session would read as this one's (the plugin only clears the file when the game boots)
            self.out.write_bytes(b'')
        except OSError:
            pass
        self._write(f'session {uuid.uuid4().hex[:12]}\n', 'w')

    def reset_output(self):
        """Forget the plugin's earlier lines; it truncates its file itself when the game boots."""
        self.position, self.partial, self.events = 0, b'', []

    def send(self, verb, *args):
        """Queue one command and return its id."""
        command_id = self.next_id
        self.next_id += 1
        self._write(' '.join([str(command_id), verb, *map(str, args)]) + '\n', 'a')
        return command_id

    def _write(self, text, mode):
        until = time.monotonic() + 15  # the game may be reading the file this moment, or the last game may still be closing (Windows sharing)
        while True:
            try:
                with self.cmd.open(mode, encoding='utf8') as file:
                    file.write(text)
                return
            except PermissionError:
                if time.monotonic() > until:
                    raise
                time.sleep(0.02)

    def poll(self):
        """New events since the last call."""
        try:
            size = self.out.stat().st_size
        except OSError:
            return []
        if size < self.position:  # the game booted again
            self.reset_output()
        if size == self.position:
            return []
        with self.out.open('rb') as file:
            file.seek(self.position)
            data = self.partial + file.read()
            self.position = file.tell()
        lines = data.split(b'\n')
        self.partial = lines.pop()
        fresh = []
        for line in lines:
            try:
                fresh.append(json.loads(line))
            except ValueError:
                continue
        self.events.extend(fresh)
        for event in fresh:
            if event.get('t') == 'scene':
                self.scene, self.css = event.get('to'), None  # each visit has an address of its own
            elif event.get('t') == 'css':
                self.css = int(event['addr'], 16)
            elif event.get('t') == 'song':
                self.song, self.streams = event['set'], set()
            elif event.get('t') == 'stream':
                self.streams.add(event['hash'])
        return fresh

    def wait(self, check, seconds, alive=None):
        """Poll until check(event) is true for a new event; returns it, or None when time runs out or alive() is false."""
        deadline = time.monotonic() + seconds
        while time.monotonic() < deadline:
            for event in self.poll():
                if check(event):
                    return event
            if alive and not alive():
                return None
            time.sleep(0.02)
        return None

    def acked(self, command_id, seconds=5):
        return self.wait(lambda e: e.get('t') == 'ack' and e.get('id') == command_id, seconds) is not None

    def press(self, mask, frames=3):
        return self.send('press', f'{mask:x}', frames)

    def stick(self, x, y, frames):
        return self.send('stick', f'{x:.3f}', f'{y:.3f}', frames)

    def frames(self, count):
        """Waits until the presses sent so far are done and this many more frames were drawn. The menus run on frames, and an
        emulator without a speed limit draws several times 60 a second."""
        command_id = self.send('wait', count)
        self.wait(lambda e: e.get('t') == 'waited' and e.get('id') == command_id, 5 + count / 30)

    def peek(self, address, length=0x40, seconds=20):
        """Bytes at address ("t+hex" for the game's code, or a number). None if it wasn't readable. The game can stand still for 7 seconds as
        a screen opens (December 24, 2026), and starting it again takes minutes."""
        where = address if isinstance(address, str) else f'{address:x}'
        command_id = self.send('peek', where, f'{length:x}')
        event = self.wait(lambda e: e.get('t') == 'peek' and e.get('id') == command_id, seconds)
        return bytes.fromhex(event['hex']) if event and event['hex'] else None

    def poke(self, address, data):
        where = address if isinstance(address, str) else f'{address:x}'
        return self.send('poke', where, data.hex())
