"""Use only on a disposable unpacked copy. Runs one hidden local match."""
import sys
from pathlib import Path
import tempfile


def main():
    root, disc = map(Path, sys.argv[1:])
    sys.path.insert(0, str(root / 'tools/desktop'))
    import desktop
    from background import take_turn
    from melee_adapter import MeleeAdapter

    assert root.resolve() == desktop.ROOT
    desktop.verify(disc)
    turn = take_turn(0)
    if turn is None:
        sys.exit('Emulator is already in use')
    adapter = MeleeAdapter(root / '.runner-local/mainline-beta21/app/Slippi_Dolphin.exe',
                           disc, worker=2, graphics=False, speed=0)
    settings = desktop.settings([(2,9),(19,9),(18,9),(14,9)], 8, 1, 2, [4,5,6,7], 'medium')
    try:
        print(adapter.launch()['runtimeBuild'], flush=True)
        with tempfile.TemporaryDirectory() as folder:
            adapter.setup_match(settings, Path(folder))
            recording = adapter.wait_for_end()
            assert len(adapter.extract_stats(recording)['lines']) == 4
            errors = adapter.verify(recording, settings)
            assert not errors, errors
            print('Local replay verified')
    finally:
        adapter.close()
        turn.Close()


if __name__ == '__main__':
    main()
