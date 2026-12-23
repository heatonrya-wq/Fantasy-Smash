import { test } from 'node:test';
import assert from 'node:assert/strict';
import { youtubeTrouble } from '../lib/youtube';

const pc = { name: 'Main PC', connected: true, channel: 'Ryan', problem: null, open: true };

test('admins are told why no live can be made', () => {
  assert.equal(youtubeTrouble({ pcs: [pc] }), null);
  assert.equal(youtubeTrouble({ pcs: [{ ...pc, name: 'B', problem: 'x' }, pc] }), null, 'one working PC is enough');
  assert.match(youtubeTrouble({ pcs: [] })!, /isn’t connected/);
  assert.match(youtubeTrouble({ pcs: [{ ...pc, connected: false }] })!, /isn’t connected/);
  assert.match(youtubeTrouble({ pcs: [{ ...pc, open: false }] })!, /isn’t open on Main PC/);
  assert.equal(youtubeTrouble({ pcs: [{ ...pc, problem: 'YouTube signed this PC out' }] }), 'Main PC: YouTube signed this PC out');
});
