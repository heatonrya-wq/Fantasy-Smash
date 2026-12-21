"""The TV layout: the scoreboard page fills a screen, and the game window sits in the space the page leaves for it."""

import ctypes
import threading
import time
from pathlib import Path

import pywintypes
import win32api
import win32con
import win32gui
import win32process

from background import BackgroundProcess

EDGE = Path(r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe')
AWAY = -20000  # far off every screen
OFF_SCREEN = {'id': 'offscreen', 'primary': False, 'left': AWAY, 'top': 0, 'width': 1920, 'height': 1080}  # drawn and heard, but on no screen: only the stream shows it
CLEAR = 0x030201  # the colour of the empty part of the pop-up page, as blue, green, red. Matches .pops.keyed in apps/web/components/scoreboard.css.
FLAGS = win32con.SWP_NOACTIVATE | win32con.SWP_NOOWNERZORDER

# Without this, Windows scales the sizes it reports on some screens. It fails harmlessly if it was already set.
ctypes.windll.shcore.SetProcessDpiAwareness(2)


def screens():
    found = []
    for handle, _, (left, top, right, bottom) in win32api.EnumDisplayMonitors():
        info = win32api.GetMonitorInfo(handle)
        found.append({'id': info['Device'], 'primary': bool(info['Flags'] & win32con.MONITORINFOF_PRIMARY), 'left': left, 'top': top, 'width': right - left, 'height': bottom - top})
    return sorted(found, key=lambda screen: not screen['primary'])


def game_area(screen, wide=False):
    """The left 4:3 part of the screen, or its top 16:9 part for a wide game. Matches .live in apps/web/components/scoreboard.css."""
    if wide:
        width = min(screen['width'], round(screen['height'] * 4 / 3))
        return screen['left'], screen['top'], width, round(width * 9 / 16)
    return screen['left'], screen['top'], min(screen['width'], round(screen['height'] * 4 / 3)), screen['height']


def windows_of(pids):
    found = []

    def check(window, _):
        if win32process.GetWindowThreadProcessId(window)[1] in pids and win32gui.IsWindowVisible(window) and not win32gui.GetWindow(window, win32con.GW_OWNER):
            found.append(window)
    win32gui.EnumWindows(check, None)
    return found


class Scoreboard:
    """The scoreboard page, full screen in its own browser window. It closes with this program."""

    def __init__(self, url, screen, folder):
        self.process = BackgroundProcess([
            EDGE, f'--app={url}', f'--user-data-dir={folder}', f'--window-position={screen["left"]},{screen["top"]}', '--start-fullscreen',
            '--no-first-run', '--no-default-browser-check', '--hide-crash-restore-bubble', '--disable-background-mode', '--disable-sync'], window=True)
        threading.Thread(target=self._first_front, daemon=True).start()

    def _first_front(self):
        """Windows opens it behind whatever is already there, which on a single screen hides it completely. Bring it up once it has a window."""
        for _ in range(150):
            time.sleep(0.2)
            if self.front():
                return

    def front(self):
        """Put the scoreboard over other windows, without taking the keyboard. Returns whether it had a window."""
        try:
            windows = windows_of(self.process.pids())
            for window in windows:
                raise_window(window)
            return bool(windows)
        except (win32gui.error, pywintypes.error):
            return False

    def in_front(self):
        return win32process.GetWindowThreadProcessId(win32gui.GetForegroundWindow())[1] in self.process.pids()

    def close(self):
        self.process.kill()


class PopUps:
    """The knockout pop-ups: the site's pop-up page over the whole screen, with its empty part see-through and clicks going straight through.

    It only shows while the page really is see-through. An error page, or a browser that draws another way, stays hidden, because it would cover the game.
    """

    def __init__(self, url, screen, folder):
        self.screen, self.stopped = screen, threading.Event()
        # Without graphics acceleration Edge draws in a way that Windows can make one colour see-through.
        self.process = BackgroundProcess([
            EDGE, f'--app={url}', f'--user-data-dir={folder}', f'--window-position={screen["left"]},{screen["top"]}', '--start-fullscreen', '--disable-gpu',
            '--no-first-run', '--no-default-browser-check', '--hide-crash-restore-bubble', '--disable-background-mode', '--disable-sync',
            '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion'], window=True)
        self.thread = threading.Thread(target=self._watch, daemon=True)
        self.thread.start()

    def _watch(self):
        known = set()
        while not self.stopped.wait(0.02 if not known else 0.5):
            try:
                for window in windows_of(self.process.pids()):
                    if window not in known:
                        self.clear(window)
                        known.add(window)
                    self.show(window, is_clear(window))
            except (win32gui.error, pywintypes.error):
                known = {window for window in known if win32gui.IsWindow(window)}

    def clear(self, window):
        style = win32gui.GetWindowLong(window, win32con.GWL_EXSTYLE)
        win32gui.SetWindowLong(window, win32con.GWL_EXSTYLE, style | win32con.WS_EX_LAYERED | win32con.WS_EX_TRANSPARENT | win32con.WS_EX_NOACTIVATE | win32con.WS_EX_TOOLWINDOW)
        win32gui.SetLayeredWindowAttributes(window, CLEAR, 0, win32con.LWA_ALPHA)  # nothing at all until it is known to be clear

    @staticmethod
    def show(window, clear):
        win32gui.SetLayeredWindowAttributes(window, CLEAR, 255 if clear else 0, win32con.LWA_COLORKEY | win32con.LWA_ALPHA)
        win32gui.SetWindowPos(window, win32con.HWND_TOPMOST, 0, 0, 0, 0, FLAGS | win32con.SWP_NOMOVE | win32con.SWP_NOSIZE)

    def close(self):
        self.stopped.set()
        self.process.kill()


def is_clear(window):
    """Whether most of what a window has drawn is the see-through colour."""
    left, top, right, bottom = win32gui.GetClientRect(window)
    if right < 400 or bottom < 300:
        return False
    device = win32gui.GetDC(window)
    try:
        spots = [(x, y) for x in range(5, right, right // 8) for y in range(5, bottom, bottom // 6)]
        return sum(win32gui.GetPixel(device, *spot) == CLEAR for spot in spots) > len(spots) / 2
    finally:
        win32gui.ReleaseDC(window, device)


def enlarge(window, wide=False):
    """Make a game window nearly as tall as its screen. A video of it is only as sharp as the window is big."""
    left, top, right, bottom = win32api.GetMonitorInfo(win32api.MonitorFromWindow(window, win32con.MONITOR_DEFAULTTONEAREST))['Work']
    outer, inner = win32gui.GetWindowRect(window), win32gui.GetClientRect(window)
    edge_x, edge_y = outer[2] - outer[0] - inner[2], outer[3] - outer[1] - inner[3]
    across, down = (16, 9) if wide else (4, 3)
    height = min(1080, bottom - top - edge_y, (right - left - edge_x) * down // across)
    width = height * across // down + edge_x
    win32gui.SetWindowPos(window, 0, (left + right - width) // 2, top, width, height + edge_y, FLAGS | win32con.SWP_NOZORDER)


class Cues:
    """Tells OBS about a game in an ordinary window."""

    def __init__(self, on_show, on_near, fullscreen=False, wide=False):
        self.on_show, self.on_near, self.fullscreen, self.wide, self.pid = on_show, on_near, fullscreen, wide, None

    def hold(self, pid):
        self.pid = pid
        self.on_show(False)

    def near(self):
        if not self.fullscreen:
            try:
                enlarge(max(windows_of([self.pid]), key=lambda window: win32gui.GetClientRect(window)[3]), self.wide)
            except (ValueError, win32gui.error, pywintypes.error):
                pass  # no window: the match fails by itself
        self.on_near()

    def show(self):
        self.on_show(True)

    def over(self):
        self.on_show(False)

    release = over


class Frame:
    """Keeps the game window out of sight while it goes through the menus, then puts it in its place on the screen."""

    def __init__(self, screen, scoreboard=None, on_show=lambda shown: None, near=lambda: None, wide=False):
        self.area, self.scoreboard, self.on_show, self.near = game_area(screen, wide), scoreboard, on_show, near
        self.stopped, self.shown, self.thread = threading.Event(), False, None

    def hold(self, pid):
        self.release()
        self.on_show(False)
        self.stopped, self.shown = threading.Event(), False
        self.thread = threading.Thread(target=self._watch, args=(pid, self.stopped), daemon=True)
        self.thread.start()

    def show(self):
        self.shown = True
        self.on_show(True)

    def over(self):
        self.on_show(False)

    def release(self):
        self.stopped.set()
        if self.thread:
            self.thread.join()
            self.on_show(False)

    def _watch(self, pid, stopped):
        placed = None
        while not stopped.wait(0.3 if placed else 0.03):
            try:
                windows = windows_of([pid])
                if not self.shown:
                    for window in windows:
                        if win32gui.GetWindowRect(window)[0] > AWAY / 2:
                            win32gui.SetWindowPos(window, 0, AWAY, 0, 0, 0, FLAGS | win32con.SWP_NOSIZE | win32con.SWP_NOZORDER)
                elif windows and placed not in windows:
                    placed = max(windows, key=lambda window: (lambda r: (r[2] - r[0]) * (r[3] - r[1]))(win32gui.GetWindowRect(window)))
                    self.place(placed)
                elif placed and self.scoreboard and self.scoreboard.in_front():
                    self.raise_(placed)  # someone clicked the scoreboard, which would cover the game
            except win32gui.error:
                pass  # a window closed while we were looking at it

    def place(self, window):
        style = win32gui.GetWindowLong(window, win32con.GWL_STYLE)
        win32gui.SetWindowLong(window, win32con.GWL_STYLE, style & ~(win32con.WS_CAPTION | win32con.WS_THICKFRAME | win32con.WS_SYSMENU | win32con.WS_MAXIMIZEBOX | win32con.WS_MINIMIZEBOX))
        if win32gui.GetMenu(window):  # Cemu's menu bar
            win32gui.SetMenu(window, None)
        win32gui.SetWindowPos(window, 0, *self.area, FLAGS | win32con.SWP_FRAMECHANGED | win32con.SWP_NOZORDER)
        if self.scoreboard:
            self.scoreboard.front()  # it may have been covered since it opened
        self.raise_(window)

    @staticmethod
    def raise_(window):
        raise_window(window)


def raise_window(window):
    """Windows only lets a background program raise a window by making it always-on-top for a moment."""
    for layer in (win32con.HWND_TOPMOST, win32con.HWND_NOTOPMOST):
        win32gui.SetWindowPos(window, layer, 0, 0, 0, 0, FLAGS | win32con.SWP_NOMOVE | win32con.SWP_NOSIZE)
