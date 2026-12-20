import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { waiting } from '../components/live-feed';

test('news waits as long as the video is behind, in order, and is forgotten when the page closes', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const seen: string[] = [], later = waiting();
  later.run(0, () => seen.push('at once'));
  later.run(15, () => seen.push('first'));
  mock.timers.tick(5000);
  later.run(15, () => seen.push('second'));
  mock.timers.tick(9999);
  assert.deepEqual(seen, ['at once']);
  mock.timers.tick(1);
  assert.deepEqual(seen, ['at once', 'first']);
  mock.timers.tick(5000);
  assert.deepEqual(seen, ['at once', 'first', 'second']);
  later.run(15, () => seen.push('closed'));
  later.stop();
  mock.timers.tick(60_000);
  assert.equal(seen.length, 3);
  mock.timers.reset();
});
