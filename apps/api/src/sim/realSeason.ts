// Play the opening weeks of a season with the real runner, using the real season rules.
// This runs the API on a controlled clock: it moves to each set's countdown, locks the set, waits for the runner to play it, then moves on.
// Weeks finalize as normal, so chemistry and standings build from the results. Run the same command again to resume.
//
// Usage: node --import tsx apps/api/src/sim/realSeason.ts --schedule <file> --weeks 6 --state <folder>
// Needs DATABASE_URL to name a database used only for this. Start tools/runner/service.py with the token saved in the state folder.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { buildApp } from '../app.js';
import { createPool, many, maybe, one, tx } from '../db.js';
import { migrate } from '../migrate.js';
import { seedCatalog } from '../seed/catalog.js';
import { TEAMS } from '../seed/teams.js';
import { registerRunner } from '../services/runner.js';
import { createSeason, setupSeason, type ScheduleFile } from '../services/season.js';
import { tick } from '../services/tick.js';

const { values } = parseArgs({ options: {
  schedule: { type: 'string' }, weeks: { type: 'string', default: '6' }, state: { type: 'string' },
  seed: { type: 'string', default: '2027' }, port: { type: 'string', default: '3199' },
} });
if (!values.schedule || !values.state || !process.env.DATABASE_URL) throw new Error('Set DATABASE_URL, --schedule and --state');
const weeks = Number(values.weeks);
const MINUTE = 60_000;
const log = (message: string) => console.log(`${new Date().toISOString()} ${message}`);

mkdirSync(values.state, { recursive: true });
const pool = createPool(process.env.DATABASE_URL);
await migrate(pool, () => {});
await seedCatalog(pool);
let season = await maybe(pool, `select * from seasons where game_id = 'melee' and number = 1`);
if (!season) {
  const schedule: ScheduleFile & { start: string } = JSON.parse(readFileSync(values.schedule, 'utf8'));
  await tx(pool, async c => {
    const created = await createSeason(c, { gameId: 'melee', number: 1, name: 'Runner season test', startsOn: schedule.start });
    await setupSeason(c, created.id, schedule, TEAMS, { seed: Number(values.seed) });
  });
  season = await one(pool, `select * from seasons where game_id = 'melee' and number = 1`);
  log(`season created from seed ${values.seed}`);
}
const tokenPath = join(values.state, 'runner-token');
if (!existsSync(tokenPath)) {
  const runner = await registerRunner(pool, { name: `season-test-${Date.now()}`, gameId: 'melee', host: 'local', runtimeBuild: 'local', gameImageSha256: 'local' });
  writeFileSync(tokenPath, runner.token);
}

let now = new Date();
const app = buildApp({ pool, now: () => now });
const advance = async (to: Date) => { now = to; await tick(pool, now, m => { if (/finalized|started/.test(m)) log(m); }); };
const pending = () => many(pool, `select s.id, s.scheduled_at, w.week_number, w.ends_at, h.short_name home, a.short_name away from sets s
  join season_weeks w on w.id = s.week_id join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id
  where s.season_id = $1 and w.week_number <= $2 and s.status not in ('complete','void') order by s.scheduled_at`, [season.id, weeks]);

const first = (await pending())[0];
if (first) now = new Date(first.scheduled_at.getTime() - 10 * MINUTE);
await app.listen({ port: Number(values.port), host: '127.0.0.1' });
log(`api ready on ${values.port}`);

for (;;) {
  const next = (await pending())[0];
  if (!next) break;
  // Finish earlier weeks, open the game-day votes (nobody votes, so defaults apply), then lock at the countdown.
  await advance(new Date(next.scheduled_at.getTime() - 10 * MINUTE));
  await advance(new Date(next.scheduled_at.getTime() - MINUTE));
  for (;;) {
    const set = await one(pool, 'select status, home_games_won, away_games_won from sets where id = $1', [next.id]);
    if (set.status === 'complete') {
      const { n } = await one(pool, `select count(*)::int n from sets where season_id = $1 and status = 'complete'`, [season.id]);
      log(`week ${next.week_number} ${next.away} at ${next.home}: ${set.away_games_won}-${set.home_games_won} (${n} sets done)`);
      break;
    }
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
}
const last = await one(pool, 'select ends_at from season_weeks where season_id = $1 and week_number = $2', [season.id, weeks]);
await advance(new Date(last.ends_at.getTime() + MINUTE));
log(`weeks 1-${weeks} complete`);
writeFileSync(join(values.state, 'done'), new Date().toISOString());
await app.close();
await pool.end();
