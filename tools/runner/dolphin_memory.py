"""Reads and writes a running Dolphin's emulated memory from outside, for Wii and GameCube games without a scripting API.

Dolphin keeps the console's RAM in shared memory: MEM1 (24 MB on GameCube, 24 MB plus padding on Wii) at 0x80000000
and, on Wii, MEM2 (64 MB) at 0x90000000. Both appear in Dolphin's process as mapped regions. MEM1 starts with the
game ID (for example RSBE01), which is how it is found. The console is big-endian; every read here converts.
"""

import ctypes
import struct
from ctypes import wintypes

PROCESS_ACCESS = 0x0010 | 0x0020 | 0x0008 | 0x0400  # read, write, operation, query
MEM_COMMIT, MEM_MAPPED = 0x1000, 0x40000
MEM1_SIZE, MEM2_SIZE = 0x1800000, 0x4000000
kernel32 = ctypes.WinDLL('kernel32', use_last_error=True)


class MemoryInfo(ctypes.Structure):
    _fields_ = [('BaseAddress', ctypes.c_void_p), ('AllocationBase', ctypes.c_void_p), ('AllocationProtect', wintypes.DWORD),
                ('PartitionId', wintypes.WORD), ('RegionSize', ctypes.c_size_t), ('State', wintypes.DWORD),
                ('Protect', wintypes.DWORD), ('Type', wintypes.DWORD)]


kernel32.OpenProcess.restype = wintypes.HANDLE
kernel32.VirtualQueryEx.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.POINTER(MemoryInfo), ctypes.c_size_t]
kernel32.ReadProcessMemory.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)]
kernel32.WriteProcessMemory.argtypes = [wintypes.HANDLE, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_size_t, ctypes.POINTER(ctypes.c_size_t)]


class NotFound(RuntimeError):
    pass


class DolphinMemory:
    def __init__(self, pid, game_id):
        self.handle = kernel32.OpenProcess(PROCESS_ACCESS, False, pid)
        if not self.handle:
            raise OSError(ctypes.get_last_error(), 'Could not open Dolphin')
        self.game_id, self.mem1 = game_id.encode(), None
        self.mem2 = None

    def find(self):
        """Looks for the game's RAM. Returns True once found; Dolphin maps it only after the game boots."""
        if self.mem1 is not None:
            return True
        info, address, mapped = MemoryInfo(), 0, []
        while kernel32.VirtualQueryEx(self.handle, address, ctypes.byref(info), ctypes.sizeof(info)):
            if info.State == MEM_COMMIT and info.Type == MEM_MAPPED:
                mapped.append((info.BaseAddress, info.RegionSize))
            address = (info.BaseAddress or 0) + info.RegionSize
        for base, size in mapped:
            if size >= MEM1_SIZE and self._raw(base, len(self.game_id)) == self.game_id:
                self.mem1 = base
                # MEM2 is the next large mapping after MEM1's in Dolphin's fastmem layout; check it is plausible
                for other, other_size in mapped:
                    if other_size == MEM2_SIZE and other != base:
                        self.mem2 = other
                        break
                return True
        return False

    def _raw(self, address, size):
        buffer, done = ctypes.create_string_buffer(size), ctypes.c_size_t()
        if not kernel32.ReadProcessMemory(self.handle, address, buffer, size, ctypes.byref(done)) or done.value != size:
            return None
        return buffer.raw

    def _host(self, address, size):
        if 0x80000000 <= address and address + size <= 0x80000000 + MEM1_SIZE:
            return self.mem1 + address - 0x80000000
        if self.mem2 is not None and 0x90000000 <= address and address + size <= 0x90000000 + MEM2_SIZE:
            return self.mem2 + address - 0x90000000
        raise ValueError(f'Address {address:#x} is outside the console RAM')

    def read(self, address, size):
        data = self._raw(self._host(address, size), size)
        if data is None:
            raise OSError('Dolphin memory could not be read')
        return data

    def write(self, address, data):
        done = ctypes.c_size_t()
        if not kernel32.WriteProcessMemory(self.handle, self._host(address, len(data)), data, len(data), ctypes.byref(done)):
            raise OSError('Dolphin memory could not be written')

    def u8(self, address):
        return self.read(address, 1)[0]

    def s8(self, address):
        return struct.unpack('>b', self.read(address, 1))[0]

    def u16(self, address):
        return struct.unpack('>H', self.read(address, 2))[0]

    def u32(self, address):
        return struct.unpack('>I', self.read(address, 4))[0]

    def s32(self, address):
        return struct.unpack('>i', self.read(address, 4))[0]

    def f32(self, address):
        return struct.unpack('>f', self.read(address, 4))[0]

    def pointer(self, address):
        """A pointer stored at address, or None if it doesn't point into the console's RAM."""
        value = self.u32(address)
        return value if 0x80000000 <= value < 0x81800000 or 0x90000000 <= value < 0x94000000 else None

    def close(self):
        if self.handle:
            kernel32.CloseHandle(self.handle)
            self.handle = None
