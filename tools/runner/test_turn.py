"""Heavy work takes turns: one command at a time with room for a light one beside it, short ones first, and the turn comes back however the command ends. No emulator."""
import subprocess
import sys
import tempfile
import time
import unittest
import uuid
from pathlib import Path

TURN = Path(__file__).with_name('turn.py')


class Turns(unittest.TestCase):
    def setUp(self):
        self.lock = f'FantasySmashTest{uuid.uuid4().hex}'
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.log = Path(temp.name) / 'log.txt'

    def start(self, code, *options):
        return subprocess.Popen([sys.executable, TURN, '--lock', self.lock, *options, '--', sys.executable, '-c', code],
                                stdout=subprocess.PIPE, text=True)

    def test_two_commands_never_overlap(self):
        code = (f'import time\nlog = lambda s: open({str(self.log)!r}, "a").write(s)\n'
                'log("("); time.sleep(0.7); log(")")')
        runs = [self.start(code) for _ in range(3)]
        for process in runs:
            process.communicate(timeout=60)
        self.assertEqual(self.log.read_text(), '()()()')

    def wait_for(self, text):
        until = time.monotonic() + 30
        while text not in (out := subprocess.run([sys.executable, TURN, '--lock', self.lock, '--status'], capture_output=True, text=True).stdout):
            self.assertLess(time.monotonic(), until, out)
        return out

    def test_short_jobs_go_first(self):
        log = f'open({str(self.log)!r}, "a").write'
        runs = [self.start('import time; time.sleep(8)', '--who', 'holder')]
        self.wait_for('taken by holder since')
        for who, minutes in (('long', '25'), ('short', '3')):
            runs.append(self.start(f'{log}("{who} ")', '--who', who, '--minutes', minutes))
            self.wait_for(f'waiting: {who}')
        for process in runs:
            process.communicate(timeout=60)
        self.assertEqual(self.log.read_text(), 'short long ')

    def test_a_light_job_runs_beside_a_heavy_one_when_there_is_room(self):
        heavy = self.start('import time; time.sleep(60)', '--who', 'heavy')
        self.addCleanup(heavy.communicate)
        self.addCleanup(heavy.kill)
        self.wait_for('taken by heavy since')
        self.assertIn('light lane', self.start('print(1)', '--light', '--room', '101', '0', '1').communicate(timeout=30)[0])
        crowded = self.start('print(1)', '--who', 'crowded', '--light', '--room', '-1', '0', '1')
        self.wait_for('waiting: crowded 20 min, light')
        time.sleep(3)
        self.assertIsNone(crowded.poll())
        heavy.kill()  # then it gets the heavy turn instead
        out = crowded.communicate(timeout=30)[0]
        self.assertIn('crowded starts after', out)

    def test_exit_code_and_output_come_through(self):
        process = self.start('print("hello"); raise SystemExit(3)')
        out, _ = process.communicate(timeout=60)
        self.assertIn('hello', out)
        self.assertEqual(process.returncode, 3)

    def test_a_command_that_cannot_start_is_a_failure(self):
        process = subprocess.run([sys.executable, TURN, '--lock', self.lock, '--', 'no-such-program'], capture_output=True, timeout=60)
        self.assertEqual(process.returncode, 1)

    def test_too_long_is_stopped_with_what_it_started(self):
        child = f'import time; time.sleep(6); open({str(self.log)!r}, "w").write("alive")'
        process = self.start(f'import subprocess, sys, time\nsubprocess.Popen([sys.executable, "-c", {child!r}])\ntime.sleep(60)', '--minutes', '0.04')
        process.communicate(timeout=60)
        self.assertEqual(process.returncode, 124)
        time.sleep(6)
        self.assertFalse(self.log.exists())

    def test_a_killed_holder_gives_the_turn_back(self):
        first = self.start('import time; print("on", flush=True); time.sleep(60)')
        self.assertIn('on\n', iter(first.stdout.readline, ''))  # reads until it says so, or ends
        first.kill()
        first.communicate(timeout=20)
        second = self.start('print("next")')
        self.assertIn('next', second.communicate(timeout=30)[0])


if __name__ == '__main__':
    unittest.main()
