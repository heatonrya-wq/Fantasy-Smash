import { spawnSync } from 'node:child_process';
import { createPool, many, maybe, tx } from './db.js';
import { migrate } from './migrate.js';

const first = createPool();
await migrate(first); // new ones run at every start, before anything else

// New and renamed fighters, stages, items and songs come in once per update. A server that only slept runs the same commit, so it skips them.
const commit = process.env.RENDER_GIT_COMMIT;
if (!commit || (await maybe(first, `select value from site_settings where key = 'catalog_commit'`))?.value !== commit) {
  const { seedCatalog } = await import('./seed/catalog.js');
  await tx(first, async c => {
    await seedCatalog(c);
    if (commit) await c.query(`insert into site_settings values ('catalog_commit', $1) on conflict (key) do update set value = excluded.value`, [JSON.stringify(commit)]);
  });
}

// Each seed makes its season once. One that was made before, or that an admin deleted, is in seeded_seasons and needs no seed.
const made = new Set((await many(first, 'select game_id, number from seeded_seasons')).map(s => `${s.game_id} ${s.number}`));
await first.end(); // seeds can take minutes on a new database, too long to leave a connection unattended
// The demo seed prints local test credentials to stdout. Keep those out of host logs.
function seed(game: string, number: number, ...args: string[]) {
  if (made.has(`${game} ${number}`)) return;
  const r = spawnSync(process.execPath, ['--import', 'tsx', 'src/seed/index.ts', '--game', game, '--number', String(number), ...args], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (r.error) throw r.error;
  if (r.status !== 0) process.exit(r.status ?? 1);
}
seed('melee', 1, '--until', '2026-11-19T03:00:00Z');
// A season that hasn't started, so people can create leagues and draft.
seed('melee', 2, '--start', '2027-01-06');
// Smash Remix Season 1 runs at the same time, in trios, with its matches after Melee's each night.
seed('smash-remix', 1, '--start', '2027-01-06');
// Brawl Season 1 as well, in trios, after Remix's matches each night.
seed('brawl', 1, '--start', '2027-01-06');
// Smash 4 Season 1 as well, in trios, before Melee's matches each night (5:30, 6:00 and 6:30 pm ET).
seed('smash4', 1, '--start', '2027-01-06');
// Smash 4 for 3DS Season 1 too, in trios, before the Wii U matches (4:00, 4:30 and 5:00 pm ET).
seed('smash4-3ds', 1, '--start', '2027-01-06');
// Ultimate Season 1 too: 32 trio teams, its matches after Brawl's from 11:30 pm ET every night.
seed('ultimate', 1, '--start', '2027-01-06');

const pool = createPool();
// Season 1 is only a demo. Paused, its old matches never reach the PC that plays Melee. A season an admin made with its number isn't paused.
await pool.query(`update seasons set paused_at = now() where id = (select season_id from seeded_seasons where game_id = 'melee' and number = 1) and paused_at is null`);
// Seasons made before teams had themes get them once. A season with names of its own is left alone, and a failure never stops the site.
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
