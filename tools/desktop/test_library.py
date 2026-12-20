"""Read-only checks against an installed local library, with windows hidden."""
import sys
from pathlib import Path

root = Path(sys.argv[1])
sys.path.insert(0, str(root / 'tools/desktop'))
import desktop
from tkinterdnd2 import Tk

app = Tk()
app.withdraw()
ui = desktop.Center(app, check=True)
app.update()
assert desktop.ROOT == root.resolve()
print('Schedule enabled:', desktop.overnight.schedule(), flush=True)
recent = list(desktop.library.history())
print('Match history:', len(recent), flush=True)
if desktop.nightly.report_folders():
    data = desktop.library.reports.stats()
    for name, key in desktop.library.VIEWS.items():
        if key != 'history':
            print(name, len(data[key]), flush=True)
    assert data['games'] > 0
for initial in ['Recent matches','Fighters']:
    child = desktop.library.show(app,initial)
    child.withdraw()
    def loaded():
        if str(child.winfo_children()[0].winfo_children()[0].cget('state')) == 'readonly':
            child.destroy()
        else:
            app.after(50,loaded)
    app.after(50,loaded)
    app.after(30000,lambda w=child: w.destroy() if w.winfo_exists() else None)
    app.wait_window(child)
app.destroy()
print('Library checks complete')
