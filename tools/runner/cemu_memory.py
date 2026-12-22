"""Reads and writes a running Cemu's emulated Wii U memory from outside.

Cemu reserves the whole 32-bit guest address space as one 4 GB block (memory_base) and commits the parts the
console uses: code at 0x02000000, MEM2 (the game's heap) from 0x10000000, and so on. A guest address is simply
memory_base + address. The block is found as the one allocation at least 4 GB long. The Wii U is big-endian.
"""

import ctypes
import struct

from dolphin_memory import MEM_COMMIT, PROCESS_ACCESS, MemoryInfo, kernel32

GUEST_SPACE = 1 << 32


class CemuMemory:
    def __init__(self, pid):
        self.handle = kernel32.OpenProcess(PROCESS_ACCESS, False, pid)
        if not self.handle:
            raise OSError(ctypes.get_last_error(), 'Could not open Cemu')
        self.base = None

    def regions(self):
        """(address, size) of every committed host region, in order."""
        info, address, found = MemoryInfo(), 0, []
        while kernel32.VirtualQueryEx(self.handle, address, ctypes.byref(info), ctypes.sizeof(info)):
            found.append((info.BaseAddress or 0, info.RegionSize, info.AllocationBase or 0, info.State))
            address = (info.BaseAddress or 0) + info.RegionSize
            if address >= 1 << 47:
                break
        return found

    def find(self):
        """Looks for the guest memory block. True once found."""
        if self.base is not None:
            return True
        spans = {}
        for address, size, allocation, _ in self.regions():
            if allocation:
                low, high = spans.get(allocation, (address, address + size))
                spans[allocation] = (min(low, address), max(high, address + size))
        for allocation, (low, high) in spans.items():
            if high - allocation >= GUEST_SPACE and self._raw(allocation + 0x02000000, 4) is not None:
                self.base = allocation
                return True
        return False

    def committed(self, low=0x10000000, high=0x50000000):
        """Guest ranges (start, end) that are committed between low and high, for scans."""
        found = []
        for address, size, allocation, state in self.regions():
            if allocation == self.base and state == MEM_COMMIT:
                start, end = max(address - self.base, low), min(address + size - self.base, high)
                if start < end:
                    found.append((start, end))
        return found

    def _raw(self, address, size):
        buffer, done = ctypes.create_string_buffer(size), ctypes.c_size_t()
        if not kernel32.ReadProcessMemory(self.handle, address, buffer, size, ctypes.byref(done)) or done.value != size:
            return None
        return buffer.raw

    def read(self, address, size):
        if not 0 <= address < GUEST_SPACE:
            raise ValueError(f'Address {address:#x} is outside the console memory')
        data = self._raw(self.base + address, size)
        if data is None:
            raise OSError(f'Cemu memory at {address:#x} could not be read')
        return data

    def write(self, address, data):
        done = ctypes.c_size_t()
        if not kernel32.WriteProcessMemory(self.handle, self.base + address, data, len(data), ctypes.byref(done)):
            raise OSError(f'Cemu memory at {address:#x} could not be written')

    def write_program(self, offset, data):
        """Writes into Cemu itself: offset is from where Cemu.exe is loaded, its first module."""
        first, needed = ctypes.c_void_p(), ctypes.c_ulong()
        done = ctypes.c_size_t()
        if not (kernel32.K32EnumProcessModules(ctypes.c_void_p(self.handle), ctypes.byref(first), ctypes.sizeof(first), ctypes.byref(needed))
                and kernel32.WriteProcessMemory(self.handle, first.value + offset, data, len(data), ctypes.byref(done))):
            raise OSError('Could not change Cemu itself')

    def u8(self, address):
        return self.read(address, 1)[0]

    def u16(self, address):
        return struct.unpack('>H', self.read(address, 2))[0]

    def u32(self, address):
        return struct.unpack('>I', self.read(address, 4))[0]

    def s32(self, address):
        return struct.unpack('>i', self.read(address, 4))[0]

    def f32(self, address):
        return struct.unpack('>f', self.read(address, 4))[0]

    def close(self):
        if self.handle:
            kernel32.CloseHandle(self.handle)
            self.handle = None
