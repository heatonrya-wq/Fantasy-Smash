"""Compose placeholder music for the match-night show and put it in the music folder: three slow, quiet tracks of keys, bass and soft drums.

Everything is made here from sine waves and noise, so there is nothing to download and nobody else owns it. Any other music in the folder is left alone.

    .runner-venv/Scripts/python.exe tools/control/make_music.py [folder]
"""

import sys
import wave
from functools import lru_cache
from pathlib import Path

import numpy as np

RATE = 48_000
LOUDNESS = 0.11  # average level, about -19 dB. The loudest moment stays under PEAK
PEAK = 0.8

# Chords as MIDI notes, one a bar: a bass note, then the keys. The last two bars lead back to the first.
TRACKS = {
    'fs-lobby.wav': (80, 0.60, [(41, 56, 60, 63, 67), (46, 56, 60, 62, 65), (39, 55, 58, 62, 65), (36, 55, 58, 60, 64), (41, 56, 60, 63, 67), (46, 56, 61, 62, 65), (39, 55, 58, 62, 67), (36, 52, 58, 61, 64)]),
    'fs-locker-room.wav': (72, 0.64, [(45, 55, 60, 64, 71), (38, 54, 60, 64, 69), (43, 54, 59, 62, 69), (48, 55, 59, 64, 67), (42, 52, 57, 60, 64), (47, 51, 57, 60, 66), (40, 55, 59, 62, 66), (40, 56, 59, 62, 65)]),
    'fs-late-slot.wav': (88, 0.56, [(38, 53, 57, 60, 64), (43, 53, 57, 59, 64), (36, 52, 55, 59, 62), (45, 52, 55, 60, 64), (38, 53, 57, 60, 65), (43, 53, 56, 59, 64), (36, 52, 55, 59, 67), (45, 55, 58, 61, 64)]),
}
REPEATS = 8  # of the eight bars, with a part added or dropped each time


def hertz(note):
    return 440 * 2 ** ((note - 69) / 12)


def smooth(sound, cutoff):
    """A gentle low-pass filter, by way of the spectrum."""
    size = 2 ** int(np.ceil(np.log2(len(sound))))  # other lengths can take minutes
    spectrum = np.fft.rfft(sound, size, axis=0)
    f = np.fft.rfftfreq(size, 1 / RATE)
    curve = 1 / np.sqrt(1 + (f / cutoff) ** 4)
    return np.fft.irfft(spectrum * (curve[:, None] if sound.ndim == 2 else curve), size, axis=0)[:len(sound)]


def key(note, seconds, touch):
    """An electric piano: a sine bent by another that dies away, so it starts bright and turns mellow."""
    t = np.arange(int(seconds * RATE)) / RATE
    f = hertz(note)
    bell = np.sin(2 * np.pi * f * 14 * t) * np.exp(-t * 22) * 0.10
    tone = np.sin(2 * np.pi * f * t + 1.3 * touch * np.exp(-t * 3.2) * np.sin(2 * np.pi * f * t)) + bell
    return tone * np.minimum(1, t / 0.006) * np.exp(-t * 1.1) * np.minimum(1, (seconds - t) / 0.08) * touch


@lru_cache
def pad(notes, seconds):
    t = np.arange(int(seconds * RATE)) / RATE
    out = np.zeros((len(t), 2))
    for n in notes:
        for side, bend in enumerate((-0.0016, 0.0016)):
            f = hertz(n) * (1 + bend)
            out[:, side] += sum(np.sin(2 * np.pi * f * k * t + k + n) / k ** 2 for k in (1, 2, 3))
    edge = min(0.9, seconds / 3)
    return out * np.minimum(1, np.minimum(t / edge, (seconds - t) / edge))[:, None]


@lru_cache
def bass(note, seconds):
    t = np.arange(int(seconds * RATE)) / RATE
    f = hertz(note)
    return (np.sin(2 * np.pi * f * t) + 0.28 * np.sin(4 * np.pi * f * t)) * np.minimum(1, t / 0.012) * np.exp(-t * 0.9) * np.minimum(1, (seconds - t) / 0.06)


def drums(rng):
    t = np.arange(int(0.35 * RATE)) / RATE
    kick = np.sin(2 * np.pi * (46 * t + 5.5 * (1 - np.exp(-t * 26)))) * np.exp(-t * 11)
    noise = rng.standard_normal(len(t))
    snare = smooth(noise, 3800) * np.exp(-t * 19) * 0.55 + np.sin(2 * np.pi * 186 * t) * np.exp(-t * 27) * 0.4
    hat = (noise - smooth(noise, 7000)) * np.exp(-t * 62) * 0.5
    return kick, snare, hat


def compose(beats_a_minute, swing, chords, seed):
    rng = np.random.default_rng(seed)
    beat = 60 / beats_a_minute
    bar = 4 * beat
    total = int((REPEATS * len(chords) * bar + 4) * RATE)
    keys, pads, low, kit = np.zeros((total, 2)), np.zeros((total, 2)), np.zeros(total), np.zeros((total, 2))
    kick, snare, hat = drums(rng)

    def put(track, sound, at, left=1.0, right=1.0):
        start = int(max(0, at) * RATE)
        sound = sound[:total - start]
        if track.ndim == 2 and sound.ndim == 1:
            sound = np.stack([sound * left, sound * right], axis=1)
        track[start:start + len(sound)] += sound

    for repeat in range(REPEATS):
        full, melody = repeat not in (0, 4, REPEATS - 1), repeat in (2, 3, 5, 6)
        for i, (root, *notes) in enumerate(chords):
            at = (repeat * len(chords) + i) * bar
            put(pads, pad(tuple(notes), bar + 0.6), at - 0.1)
            for when, touch in ((0, 0.9), (1.5 + (swing - 0.5), 0.5), (2.5 + (swing - 0.5), 0.65)):
                for j, n in enumerate(notes):
                    place = 0.35 + 0.3 * j / len(notes)
                    put(keys, key(n, 2.2 * beat, touch * rng.uniform(0.85, 1)), at + when * beat + j * 0.012 + rng.uniform(0, 0.008), 1 - place, place)
            if melody:
                for _ in range(rng.integers(2, 4)):
                    half = rng.integers(1, 8)
                    put(keys, key(int(rng.choice(notes[1:])) + 12, 1.6 * beat, rng.uniform(0.35, 0.6)), at + (half // 2 + (swing if half % 2 else 0)) * beat, 0.6, 0.4)
            if repeat:
                put(low, bass(root, 1.7 * beat), at)
                put(low, bass(root + (7 if i % 2 else 12), 0.8 * beat) * 0.7, at + (2 + swing) * beat)
            if full:
                for b in (0, 2.5 + (swing - 0.5)):
                    put(kit, kick, at + b * beat, 0.9, 0.9)
                for b in (1, 3):
                    put(kit, snare, at + b * beat + 0.012, 0.5, 0.45)
                for eighth in range(8):
                    put(kit, hat, at + (eighth // 2 + (swing if eighth % 2 else 0)) * beat, *(np.array([0.3, 0.42]) * rng.uniform(0.5, 1)))
    mix = smooth(keys, 3200) * 0.30 + smooth(pads, 1100) * 0.085 + smooth(kit, 9000) * 0.42 + (low * 0.42)[:, None]
    # A little room: a few quiet, darker echoes, a different one on each side.
    room = smooth(mix, 2400)
    for delay, level in ((0.083, 0.14), (0.131, 0.11), (0.211, 0.08), (0.337, 0.05)):
        n = int(delay * RATE)
        mix[n:, 0] += room[:-n, 1] * level
        mix[n:, 1] += room[:-n, 0] * level
    t = np.arange(total) / RATE
    mix *= np.minimum(1, np.minimum(t / 2, (total / RATE - t) / 5))[:, None]
    mix *= LOUDNESS / np.sqrt(np.mean(mix ** 2))
    return np.tanh(mix / PEAK) * PEAK  # rounds off the few peaks that would go over


def main():
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[2] / '.runner-local' / 'control' / 'music'
    folder.mkdir(parents=True, exist_ok=True)
    for seed, (name, track) in enumerate(TRACKS.items()):
        sound = compose(*track, seed)
        with wave.open(str(folder / name), 'wb') as out:
            out.setnchannels(2)
            out.setsampwidth(2)
            out.setframerate(RATE)
            out.writeframes((sound * 32767).astype('<i2').tobytes())
        print(f'{name}: {len(sound) / RATE / 60:.1f} minutes, peak {20 * np.log10(np.abs(sound).max()):.1f} dB, average {20 * np.log10(np.sqrt(np.mean(sound ** 2))):.1f} dB')


if __name__ == '__main__':
    main()
