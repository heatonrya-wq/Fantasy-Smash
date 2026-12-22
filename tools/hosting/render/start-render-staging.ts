import { spawnSync } from 'node:child_process';

// The demo seed prints local test credentials to stdout. Keep those out of host logs.
// Each seed does nothing when its season is already there.
function seed(...args: string[]) {
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'src/seed/index.ts', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}
seed('--until', '2026-11-19T03:00:00Z');
// A season that hasn't started, so people can create leagues and draft.
seed('--number', '2', '--start', '2027-01-06');
// Smash Remix Season 1 runs at the same time, in trios, with its matches after Melee's each night.
seed('--game', 'smash-remix', '--number', '1', '--start', '2027-01-06');
// Brawl Season 1 as well, in trios, after Remix's matches each night.
seed('--game', 'brawl', '--number', '1', '--start', '2027-01-06');
// Smash 4 Season 1 as well, in trios, before Melee's matches each night (5:30, 6:00 and 6:30 pm ET).
seed('--game', 'smash4', '--number', '1', '--start', '2027-01-06');
// Smash 4 for 3DS Season 1 too, in trios, before the Wii U matches (4:00, 4:30 and 5:00 pm ET).
seed('--game', 'smash4-3ds', '--number', '1', '--start', '2027-01-06');
// Project M Season 1 too, in trios, before the 3DS matches (2:30, 3:00 and 3:30 pm ET).
seed('--game', 'project-m', '--number', '1', '--start', '2027-01-06');
// Ultimate Season 1 too: 32 trio teams, its matches after Brawl's from 11:30 pm ET every night.
seed('--game', 'ultimate', '--number', '1', '--start', '2027-01-06');

// Season 1 is only a demo. Paused, its old matches never reach the PC that plays Melee.
const { createPool } = await import('./db.js');
const pool = createPool();
await pool.query(`update seasons set paused_at = now() where game_id = 'melee' and number = 1 and paused_at is null`);
// Seasons made before teams had themes get them once. A season with names of its own is left alone, and a failure never stops the site.
const { many, tx } = await import('./db.js');
const { giveHomeStages, themeTeams } = await import('./services/teamThemes.js');
for (const s of await many(pool, 'select id, name from seasons order by starts_on, id')) {
  // The version being replaced still runs its clock, so an update can clash with it. Try a few times.
  for (let attempt = 1; attempt <= 4; attempt++) try {
    const done = await tx(pool, c => themeTeams(c, { id: null, now: new Date() }, s.id));
    if (done) console.log(`${s.name}: teams ${done}`);
    if (await tx(pool, c => giveHomeStages(c, { id: null, now: new Date() }, s.id))) console.log(`${s.name}: home stages picked`);
    break;
  } catch (e) {
    console.error(`${s.name}: teams not changed (try ${attempt})`, e);
    await new Promise(r => setTimeout(r, 2000 * attempt));
  }
}
// Losing a stock no longer costs a point, in any season. Each season moves once, with its past matches.
const { freeStockLoss, freeStockLossForNewSeasons } = await import('./services/stockLoss.js');
let moved = true;
for (const s of await many(pool, 'select id, name from seasons order by starts_on, id')) {
  for (let attempt = 1; attempt <= 4; attempt++) try {
    if (await tx(pool, c => freeStockLoss(c, { id: null, now: new Date() }, s.id))) console.log(`${s.name}: losing a stock is free`);
    break;
  } catch (e) {
    console.error(`${s.name}: points not changed (try ${attempt})`, e);
    if (attempt === 4) moved = false;
    await new Promise(r => setTimeout(r, 2000 * attempt));
  }
}
if (moved) await tx(pool, c => freeStockLossForNewSeasons(c)).catch(e => console.error('New seasons still use the old points', e));
await pool.end();

await import('./server.js');
