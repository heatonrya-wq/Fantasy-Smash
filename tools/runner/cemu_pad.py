"""A virtual controller for Cemu that needs no window focus: a DSU (cemuhook protocol) server on localhost.

Cemu connects to it as a "DSUController" and polls it over UDP, so the runner can press buttons while Cemu sits in
the background, untouched by Ryan's keyboard and mouse. Up to four pads (slots 0 to 3). Each profile written by
profile() maps one slot to one emulated Wii U controller.

Protocol: https://v1993.github.io/cemuhook-protocol/ and Cemu's src/input/api/DSU/DSUMessages.h.
"""

import socket
import struct
import threading
import time
import zlib

PORT = 26760
MAGIC = b'DSUS'
VERSION = 1001

# DSU button bits as Cemu numbers them (DSUController::raw_state: state1 bits are buttons 0-7, state2 bits 8-15)
SHARE, L3, R3, OPTIONS, UP, RIGHT, DOWN, LEFT = range(8)
L2, R2, L1, R1, TRIANGLE, CIRCLE, CROSS, SQUARE = range(8, 16)
# Cemu's Buttons2 IDs for sticks (src/input/api/Controller.h)
AXIS_XP, AXIS_YP, ROT_XP, ROT_YP = 38, 39, 40, 41
AXIS_XN, AXIS_YN, ROT_XN, ROT_YN = 44, 45, 46, 47

# Wii U button names to DSU buttons: the Nintendo layout, A on the right
BUTTONS = {'A': CIRCLE, 'B': CROSS, 'X': TRIANGLE, 'Y': SQUARE, 'L': L1, 'R': R1, 'ZL': L2, 'ZR': R2,
           'PLUS': OPTIONS, 'MINUS': SHARE, 'UP': UP, 'DOWN': DOWN, 'LEFT': LEFT, 'RIGHT': RIGHT}

# Emulated mapping IDs (VPADController::ButtonId and ProController::ButtonId, counted from 0)
GAMEPAD = {'A': 1, 'B': 2, 'X': 3, 'Y': 4, 'L': 5, 'R': 6, 'ZL': 7, 'ZR': 8, 'PLUS': 9, 'MINUS': 10, 'UP': 11, 'DOWN': 12,
           'LEFT': 13, 'RIGHT': 14, 'STICKL': 15, 'STICKR': 16, 'LUP': 17, 'LDOWN': 18, 'LLEFT': 19, 'LRIGHT': 20,
           'RUP': 21, 'RDOWN': 22, 'RLEFT': 23, 'RRIGHT': 24}
PRO = {'A': 1, 'B': 2, 'X': 3, 'Y': 4, 'L': 5, 'R': 6, 'ZL': 7, 'ZR': 8, 'PLUS': 9, 'MINUS': 10, 'UP': 12, 'DOWN': 13,
       'LEFT': 14, 'RIGHT': 15, 'STICKL': 16, 'STICKR': 17, 'LUP': 18, 'LDOWN': 19, 'LLEFT': 20, 'LRIGHT': 21,
       'RUP': 22, 'RDOWN': 23, 'RLEFT': 24, 'RRIGHT': 25}
STICKS = {'LUP': AXIS_YP, 'LDOWN': AXIS_YN, 'LLEFT': AXIS_XN, 'LRIGHT': AXIS_XP,
          'RUP': ROT_YP, 'RDOWN': ROT_YN, 'RLEFT': ROT_XN, 'RRIGHT': ROT_XP}


def profile(slot, kind='Wii U Pro Controller', port=PORT):
    """The controllerProfiles/controller<N>.xml text that binds an emulated controller to DSU pad <slot>."""
    ids = GAMEPAD if kind == 'Wii U GamePad' else PRO
    entries = [(ids[name], BUTTONS[name]) for name in BUTTONS] + [(ids[name], STICKS[name]) for name in STICKS]
    mappings = ''.join(f'\n\t\t\t<entry>\n\t\t\t\t<mapping>{m}</mapping>\n\t\t\t\t<button>{b}</button>\n\t\t\t</entry>' for m, b in entries)
    return f'''<?xml version="1.0" encoding="UTF-8"?>
<emulated_controller>
\t<type>{kind}</type>
\t<controller>
\t\t<api>DSUController</api>
\t\t<uuid>{slot}</uuid>
\t\t<display_name>Runner pad {slot + 1}</display_name>
\t\t<motion>false</motion>
\t\t<axis>
\t\t\t<deadzone>0.15</deadzone>
\t\t\t<range>1</range>
\t\t</axis>
\t\t<rotation>
\t\t\t<deadzone>0.15</deadzone>
\t\t\t<range>1</range>
\t\t</rotation>
\t\t<trigger>
\t\t\t<deadzone>0.15</deadzone>
\t\t\t<range>1</range>
\t\t</trigger>
\t\t<ip>127.0.0.1</ip>
\t\t<port>{port}</port>
\t\t<mappings>{mappings}
\t\t</mappings>
\t</controller>
</emulated_controller>
'''


class Pad:
    def __init__(self):
        self.buttons = set()  # Wii U button names held
        self.stick = (0.0, 0.0)  # left stick, -1..1, y up
        self.cstick = (0.0, 0.0)


class PadServer:
    """Serves up to four pads to Cemu. press()/hold() change what each pad reports."""

    def __init__(self, port=PORT, slots=4):
        self.port = port
        self.pads = [Pad() for _ in range(slots)]
        self.uid = 0x46534D53  # 'FSMS'
        self.clients = {}  # address: time of its last request
        self.packet = 0
        self.lock = threading.Lock()
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.bind(('127.0.0.1', port))
        self.sock.settimeout(0.005)
        self.running = True
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()

    # what the runner calls

    def hold(self, slot, *buttons, stick=None, cstick=None):
        with self.lock:
            pad = self.pads[slot]
            pad.buttons = {b.upper() for b in buttons}
            if stick is not None:
                pad.stick = stick
            if cstick is not None:
                pad.cstick = cstick

    def release(self, slot=None):
        with self.lock:
            for k, pad in enumerate(self.pads):
                if slot is None or k == slot:
                    pad.buttons, pad.stick, pad.cstick = set(), (0.0, 0.0), (0.0, 0.0)

    def press(self, slot, *buttons, stick=None, seconds=0.1, gap=0.1):
        """Hold buttons (and the stick) for a moment, then let go and wait a moment."""
        self.hold(slot, *buttons, stick=stick)
        time.sleep(seconds)
        self.release(slot)
        time.sleep(gap)

    def connected(self):
        return any(time.time() - seen < 5 for seen in self.clients.values())

    def close(self):
        self.running = False
        self.thread.join(1)
        self.sock.close()

    # the protocol

    def _message(self, kind, payload):
        body = struct.pack('<I', kind) + payload
        header = MAGIC + struct.pack('<HHII', VERSION, len(body), 0, self.uid)
        crc = zlib.crc32(header + body) & 0xFFFFFFFF
        return MAGIC + struct.pack('<HHII', VERSION, len(body), crc, self.uid) + body

    @staticmethod
    def _shared(slot):
        # slot, state 2 = connected, model 2 = full gyro, connection 1 = USB, MAC, battery 5 = full
        return struct.pack('<BBBB6sB', slot, 2, 2, 1, bytes([0, 0, 0, 0, 0, slot + 1]), 5)

    def _data(self, slot):
        pad = self.pads[slot]
        bits = 0
        for name in pad.buttons:
            if name in BUTTONS:
                bits |= 1 << BUTTONS[name]
        state1, state2 = bits & 0xFF, (bits >> 8) & 0xFF

        def axis(v):
            return max(0, min(255, int(round((v + 1) * 127.5))))
        lx, ly = axis(pad.stick[0]), axis(pad.stick[1])
        rx, ry = axis(pad.cstick[0]), axis(pad.cstick[1])

        def on(bit):
            return 255 if bits & (1 << bit) else 0
        self.packet += 1
        payload = (self._shared(slot) + struct.pack('<B', 1) + struct.pack('<I', self.packet)
                   + struct.pack('<BBBB', state1, state2, 0, 0) + struct.pack('<BBBB', lx, ly, rx, ry)
                   + bytes([on(LEFT), on(DOWN), on(RIGHT), on(UP), on(SQUARE), on(CROSS), on(CIRCLE), on(TRIANGLE),
                            on(R1), on(L1), on(R2), on(L2)])
                   + bytes(12) + struct.pack('<Q', int(time.time() * 1e6)) + struct.pack('<6f', 0, 0, 1, 0, 0, 0))
        return self._message(0x100002, payload)

    def _reply(self, data, address):
        if len(data) < 20 or data[:4] != b'DSUC':
            return
        kind = struct.unpack_from('<I', data, 16)[0]
        if kind == 0x100000:
            self.sock.sendto(self._message(0x100000, struct.pack('<H2x', VERSION)), address)
        elif kind == 0x100001:
            count = struct.unpack_from('<i', data, 20)[0]
            for slot in data[24:24 + max(0, min(count, 4))]:
                if slot < len(self.pads):
                    self.sock.sendto(self._message(0x100001, self._shared(slot) + b'\0'), address)
        elif kind == 0x100002:
            self.clients[address] = time.time()

    def _run(self):
        last = 0
        while self.running:
            try:
                data, address = self.sock.recvfrom(1024)
                self._reply(data, address)
            except socket.timeout:
                pass
            except OSError:
                if not self.running:
                    return
            now = time.time()
            if now - last >= 1 / 250:  # faster than the game polls
                last = now
                with self.lock:
                    for address, seen in list(self.clients.items()):
                        if now - seen > 6:
                            del self.clients[address]
                            continue
                        for slot in range(len(self.pads)):
                            try:
                                self.sock.sendto(self._data(slot), address)
                            except OSError:
                                pass
