// Follow a recording while the game is being played. Prints one JSON line whenever something changed; the last one has "done": true.
// Usage: live-stats.ts <folder the recording will appear in>. It ends when its input closes, so it never outlives the runner.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { SlippiGame } from '@slippi/slippi-js/node';
import { trackGame } from '../../apps/api/src/parser/slp.js';

const CHECK_MS = 100, DAMAGE_MS = 500; // knockouts are sent at once, damage twice a second
const folder = process.argv[2]!;
process.stdin.on('end', () => process.exit()).on('error', () => process.exit()).resume();
process.stdout.on('error', () => process.exit());
const pause = (ms: number) => new Promise(done => setTimeout(done, ms));

async function follow() {
  let file: string | undefined;
  while (!(file = readdirSync(folder).find(name => name.endsWith('.slp')))) await pause(CHECK_MS);
  const game = new SlippiGame(join(folder, file), { processOnTheFly: true });
  let settings;
  while (!(settings = game.getSettings())) await pause(CHECK_MS);

  const tracked = trackGame(settings);
  let next = -123, sent = '', sentAt = 0, knockouts = 0; // a game's first frame is -123
  for (;;) {
    const end = game.getGameEnd(), frames = game.getFrames();
    // The newest frame may be half written, so it waits for the one after it.
    while (frames[next] && (end || frames[next + 1])) { tracked.add(next, frames[next]!); next++; }
    const state = end ? { done: true, ...tracked.finish(end.gameEndMethod) } : { done: false, lines: tracked.now(), events: tracked.events };
    const text = JSON.stringify(state);
    if (text !== sent && (end || tracked.events.length > knockouts || Date.now() - sentAt >= DAMAGE_MS)) {
      process.stdout.write(`${text}\n`);
      sent = text; sentAt = Date.now(); knockouts = tracked.events.length;
    }
    if (end) break;
    await pause(CHECK_MS);
  }
}

follow().then(() => process.exit(), error => { console.error(error); process.exit(1); });
