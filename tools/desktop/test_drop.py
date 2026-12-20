"""Exercise Tk's Windows file-drop bindings in a hidden installed window."""
import sys
import tempfile
import time
from pathlib import Path

root, image = map(Path, sys.argv[1:])
sys.path.insert(0, str(root / 'tools/desktop'))
import desktop
from tkinterdnd2 import Tk

app = Tk()
app.withdraw()
with tempfile.TemporaryDirectory() as folder:
    desktop.DISC = Path(folder) / 'disc.json'
    ui = desktop.Center(app, check=True)
    app.update()
    for path, expected in [(Path(folder) / 'no such file.iso', False), (image, True)]:
        call = app.tk.call
        data = (str(path),)
        call('::tkdnd::olednd::HandleDragEnter', '.', 'CF_HDROP', 'copy', '', 0, 0, '15', data)
        result = call('::tkdnd::olednd::HandleDrop', '.', '', 0, 0, 'CF_HDROP', data)
        assert result == 'copy', result
        app.update()
        deadline = time.monotonic() + 90
        while ui.result is None and time.monotonic() < deadline:
            app.update()
            time.sleep(.05)
        assert ui.result is not None
        ui.refresh()
        assert ui.ready == expected, ui.disc['text']
    assert Path(desktop.jobs.read_json(desktop.DISC)['path']) == image
    print('Invalid and valid Windows file drops handled')
app.destroy()
