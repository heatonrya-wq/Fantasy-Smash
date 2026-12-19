// Dev seed: catalog, a demo season from the solver schedule, a 6-team league, and (optionally) simulated play up to a date.
// Usage: npm run seed -- [--schedule path] [--start 2026-11-18] [--until 2026-12-18T23:30:00Z] [--reset]

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createPool, many, one, tx } from '../db.js';
import { migrate } from '../migrate.js';
import { seedCatalog } from './catalog.js';
import { createSeason, setupSeason, type ScheduleFile } from '../services/season.js';
import { createLeague, joinLeague, makePick, startDraft } from '../services/fantasy.js';
import { claim, completeGameFromLines, logEvent, registerRunner } from '../services/runner.js';
import { tick } from '../services/tick.js';
import { mockGame } from '../sim/mockGame.js';
import { rng } from '../domain/odds.js';

const TEAMS = [
  ['Sky Comets', 'SKY', '#e8202a'], ['Thunder Gulls', 'THG', '#f5a300'], ['Riptide', 'RIP', '#0091d5'], ['Lava Lords', 'LAV', '#d4451c'],
  ['Ghost Lights', 'GST', '#7b5cd6'], ['Rocket Boys', 'RKT', '#1f6bff'], ['Glacier Kings', 'GLK', '#26a6b8'], ['Hornet Swarm', 'HRN', '#c99a00'],
  ['Storm Front', 'STF', '#4b6584'], ['Iron Knights', 'IRN', '#6d6d78'], ['Cyclone Club', 'CYC', '#12a36b'], ['Meteor Mob', 'MTR', '#b03a8c'],
  ['Phantom Five', 'PHN', '#2b2b38'],
].map(([name, shortName, color]) => ({ name, shortName, color }));

const { values } = parseArgs({ options: { start: { type: 'string' }, schedule: { type: 'string' }, until: { type: 'string' }, reset: { type: 'boolean', default: false } } });
const schedule: ScheduleFile & { start: string } = JSON.parse(readFileSync(
  values.schedule ?? new URL('../../../../db/seed/demo-season.json', import.meta.url), 'utf8',
));
const startsOn = values.start ?? schedule.start;
const start = new Date(`${startsOn}T00:00:00Z`);
if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== startsOn || start.getUTCDay() !== 3) {
  throw new Error('The season start must be a Wednesday in YYYY-MM-DD format');
}
if (startsOn !== schedule.start) {
  schedule.sets = schedule.sets.map(set => {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + (set.week - 1) * 7 + set.day);
    return { ...set, date: date.toISOString().slice(0, 10) };
  });
}
const pool = createPool();

if (values.reset) {
  await pool.query('drop schema public cascade; create schema public;');
  console.log('database reset');
}
await migrate(pool);
await seedCatalog(pool);

const existing = await many(pool, `select id from seasons where game_id = 'melee' and number = 1`);
if (existing.length) {
  console.log('season 1 already exists; use --reset to rebuild');
  await pool.end();
  process.exit(0);
}

const season = await tx(pool, c => createSeason(c, { gameId: 'melee', number: 1, name: 'Season 1', startsOn }));
await tx(pool, c => setupSeason(c, season.id, schedule, TEAMS, {
  seed: 7, conferenceNames: { A: 'Sky Conference', B: 'Ground Conference' },
  divisionNames: { A1: 'Gale Division', A2: 'Ember Division', B1: 'Tide Division', B2: 'Stone Division' },
}));
console.log(`season ${season.id} created`);

const handles = ['ryan', 'kenji', 'maya_m', 'dre', 't_lee', 'og_sam'];
const users: any[] = [];
for (const h of handles) users.push(await one(pool, `insert into users (auth_subject, handle, display_name, email_verified, phone_verified) values ($1,$1,$1,true,true) returning *`, [h]));
const before = new Date(start.getTime() - 7 * 86400_000);
const league = await tx(pool, c => createLeague(c, users[0].id, { seasonId: season.id, name: 'Smash Bros Since 2003', visibility: 'private', maxTeams: 6, teamName: 'Fox Only FD' }));
for (const [i, u] of users.slice(1).entries()) await tx(pool, c => joinLeague(c, u.id, league.id, ['Wavedash Inc.', 'Pound Town', 'No Items Fox Only', 'Final Destination Bros', 'Peach Cobbler'][i], league.invite_code));
await tx(pool, c => startDraft(c, users[0].id, league.id, before, rng(11)));
for (;;) {
  const d = await one(pool, 'select status from drafts where league_id = $1', [league.id]);
  if (d.status !== 'live') break;
  await tx(pool, c => makePick(c, null, league.id, null, before));
}
console.log(`league ${league.id} drafted (invite code ${league.invite_code})`);

const runner = await registerRunner(pool, { name: 'mock-runner', gameId: 'melee', host: 'local', runtimeBuild: 'mock', gameImageSha256: 'mock' });
console.log(`mock runner token: ${runner.token}`);

if (values.until) {
  const until = new Date(values.until);
  const r = await one(pool, 'select * from runners where id = $1', [runner.id]);
  const rand = rng(99);
  const hazards = new Map((await many(pool, `select id, has_hazards from stages`)).map(s => [s.id, s.has_hazards]));
  const firstDay = await one(pool, `select ($1::date::timestamp at time zone 'America/New_York') as starts_at`, [startsOn]);
  let now = new Date(firstDay.starts_at);
  now = new Date(now.getTime() - 3 * 86400_000);
  while (now < until) {
    now = new Date(now.getTime() + 15 * 60_000);
    await tick(pool, now);
    for (;;) {
      const job: any = await tx(pool, c => claim(c, r, now));
      if (job.kind === 'idle') break;
      const ports = Object.values(job.ports) as any[];
      const home = ports.filter(p => p.team === 'home').map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
      const away = ports.filter(p => p.team === 'away').map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
      const need = Math.ceil(job.set.bestOf / 2);
      let score = [...job.set.score], n = job.set.gamesPlayed.length + 1;
      while (score[0] < need && score[1] < need) {
        await tx(pool, c => logEvent(c, r, job.job.id, 'game_started', { game: n }, now));
        const pool_ = job.stagePoolByGame[n];
        const stageId = pool_[Math.floor(rand() * pool_.length)];
        const g = mockGame(home, away, rand, { hazards: hazards.get(stageId) });
        const res: any = await tx(pool, c => completeGameFromLines(c, r, job.job.id, { gameNumber: n, stageId, durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events }, now));
        score = res.score;
        n++;
      }
    }
  }
  const done = await one(pool, `select count(*)::int n from sets where season_id = $1 and status = 'complete'`, [season.id]);
  console.log(`simulated to ${until.toISOString()}: ${done.n} sets played`);
}
await pool.end();
