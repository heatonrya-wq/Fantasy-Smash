import test from 'node:test';
import assert from 'node:assert/strict';
import { steadyClock, untilNextSecond } from '../lib/show-clock';

/** What a countdown shows, and for how long each number stays, when the time is heard late and unevenly. */
function countdown(late: () => number, seconds = 300) {
  const from = Date.parse('2026-12-30T23:50:00.400Z'), until = from + 600_000, clock = steadyClock();
  const heard: Array<[number, number]> = [];
  for (let t = 0; t < seconds * 1000; t += 900 + late()) heard.push([t + late(), from + t]);
  heard.sort((a, b) => a[0] - b[0]);
  const shown: Array<[number, number]> = [];
  let at = heard[0]![0], next = 0;
  while (at < seconds * 1000) {
    while (next < heard.length && heard[next]![0] <= at) clock.hear(heard[next]![1], heard[next++]![0]);
    const now = clock.now(at), left = Math.ceil((until - now) / 1000);
    if (shown.at(-1)?.[1] !== left) shown.push([at, left]);
    at += untilNextSecond(now);
  }
  return shown;
}

test('a countdown changes once a second, however unevenly the time arrives', () => {
  let n = 0;
  const shown = countdown(() => [80, 1400, 350, 1900, 20, 700][n++ % 6]!);
  assert.ok(shown.length > 290);
  shown.slice(2).forEach(([at, left], i) => {
    const [before, was] = shown[i + 1]!;
    assert.equal(left, was - 1);
    assert.ok(Math.abs(at - before - 1000) < 20, `${was} stayed ${at - before} ms`);
  });
});

test('the clock follows a real jump, and stops when nobody confirms it', () => {
  const clock = steadyClock();
  clock.hear(100_000, 0);
  clock.hear(400_000, 1000);
  assert.equal(clock.now(2000), 401_000);
  assert.equal(clock.now(60_000), 408_000);
  clock.hear(403_000, 61_000);
  assert.equal(clock.now(61_000), 403_000);
});
