// Dev seed: catalog, a demo season from the solver schedule, a 6-team league, and (optionally) simulated play up to a date.
// Usage: npm run seed -- [--schedule path] [--start 2026-11-18] [--until 2026-12-18T23:30:00Z] [--reset]
// With --number 2 --start <Wednesday> it adds only an empty season, open for new leagues.
// --game smash-remix builds the Smash Remix season instead: 13 trio clubs from the 39-fighter pool, on the same schedule.
// --game brawl does the same for Brawl (39 fighters, all 41 stages, the Smash Ball in every match).
// --game project-m does the same for Project M (39 of its 41 fighters, its 41 arenas, the Smash Ball in every match), before
// the 3DS matches each night (provisional, December 22, 2026).
// --game smash4 builds a temporary Smash 4 for Wii U season (39 fighters in trios, all 40 stages, the Smash Ball in every match).
// It stands in until the approved format, 29 pairs across Wii U and 3DS (docs/season-options.md), can run (Ryan, December 21, 2026).
// --game smash4-3ds builds the same for Smash 4 for 3DS (the Wii U league's 39 fighters in trios, all 28 stages, the Smash
// Ball in every match), before the Wii U matches each night (provisional, December 21, 2026).
// --game ultimate builds Ultimate: 96 fighters in 32 trio teams, 384 matches on its own late-night slots (seed/teams.ts).

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createPool, many, one, tx } from '../db.js';
import { migrate } from '../migrate.js';
import { seedCatalog } from './catalog.js';
import { TEAMS, ULTIMATE_CONFERENCES, ULTIMATE_DIVISION_TEAMS, ULTIMATE_DIVISIONS, ULTIMATE_MATCH_DAYS, ULTIMATE_SLOT_TIMES, ULTIMATE_TEAMS, ultimateConfig } from './teams.js';
import { datedGame, makeSchedule } from '../domain/schedule.js';
import { createSeason, setupSeason, type ScheduleFile } from '../services/season.js';
import { createLeague, joinLeague, makePick, startDraft } from '../services/fantasy.js';
import { claim, completeGameFromLines, logEvent, registerRunner } from '../services/runner.js';
import { tick } from '../services/tick.js';
import { mockGame } from '../sim/mockGame.js';
import { rng } from '../domain/odds.js';
import { themeTeams } from '../services/teamThemes.js';

const { values } = parseArgs({ options: { start: { type: 'string' }, schedule: { type: 'string' }, until: { type: 'string' }, number: { type: 'string', default: '1' }, game: { type: 'string', default: 'melee' }, reset: { type: 'boolean', default: false } } });
const number = Number(values.number), gameId = values.game!;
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
// Melee, Smash Remix and Brawl run at the same time on one match PC, so each plays after the one before on the same nights:
// Melee at 7:00, 7:30 and 8:00 pm ET, Remix at 8:30, 9:00 and 9:30 pm ET, Brawl at 10:00, 10:30 and 11:00 pm ET.
// Ultimate has 11:30 pm on, so Smash 4 plays before Melee, at 5:30, 6:00 and 6:30 pm ET, and Smash 4 for 3DS before that, at 4:00, 4:30
// and 5:00 pm ET (both provisional, December 21, 2026). Project M comes first, at 2:30, 3:00 and 3:30 pm ET (provisional, December 22, 2026).
const LATER_MINUTES: Record<string, number> = { 'smash-remix': 90, ssb64: 90, brawl: 180, smash4: -90, 'smash4-3ds': -180, 'project-m': -270 };
const NAMES: Record<string, string> = { melee: 'Season', 'smash-remix': 'Smash Remix Season', ssb64: 'Smash Remix Season', brawl: 'Brawl Season', 'project-m': 'Project M Season', smash4: 'Smash 4 Season', 'smash4-3ds': 'Smash 4 for 3DS Season', ultimate: 'Ultimate Season' };
const CONFIG: Record<string, object> = { brawl: { alwaysItems: ['smash-ball'] }, 'project-m': { alwaysItems: ['smash-ball'] }, smash4: { alwaysItems: ['smash-ball'] }, 'smash4-3ds': { alwaysItems: ['smash-ball'] }, ultimate: ultimateConfig() };
// Ultimate has 32 teams, so it gets its own schedule: ring offsets 1 to 12, once at home and once away each week, after Brawl each night.
if (gameId === 'ultimate') {
  const games = makeSchedule(32, 12, 2, ULTIMATE_MATCH_DAYS, ULTIMATE_SLOT_TIMES, rng(7), Array.from({ length: 12 }, (_, i) => i + 1))!;
  schedule.divisions = ULTIMATE_DIVISION_TEAMS;
  schedule.sets = games.map(g => datedGame(startsOn, g, ULTIMATE_SLOT_TIMES));
}
if (LATER_MINUTES[gameId]) {
  schedule.sets = schedule.sets.map(set => {
    const [h, m] = set.time_et.split(':').map(Number), at = h! * 60 + m! + LATER_MINUTES[gameId]!;
    return { ...set, time_et: `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}` };
  });
}
const pool = createPool();

if (values.reset) {
  await pool.query('drop schema public cascade; create schema public;');
  console.log('database reset');
}
await migrate(pool);
await seedCatalog(pool);

const existing = await many(pool, `select id from seasons where game_id = $2 and number = $1`, [number, gameId]);
if (existing.length) {
  console.log(`season ${number} already exists; use --reset to rebuild`);
  await pool.end();
  process.exit(0);
}

const season = await tx(pool, c => createSeason(c, { gameId, number, name: `${NAMES[gameId] ?? 'Season'} ${number}`, startsOn, config: CONFIG[gameId] }));
await tx(pool, c => setupSeason(c, season.id, schedule, gameId === 'ultimate' ? ULTIMATE_TEAMS : TEAMS, gameId === 'ultimate'
  ? { seed: 7, conferenceNames: ULTIMATE_CONFERENCES, divisionNames: ULTIMATE_DIVISIONS }
  : { seed: 7, conferenceNames: { A: 'Sky Conference', B: 'Ground Conference' }, divisionNames: { A1: 'Gale Division', A2: 'Ember Division', B1: 'Tide Division', B2: 'Stone Division' } }));
await tx(pool, c => themeTeams(c, { id: null, now: new Date() }, season.id));
await pool.query('delete from audit_log where season_id = $1', [season.id]); // setting it up isn't a change anyone made
console.log(`season ${season.id} created`);
if (number !== 1 || gameId !== 'melee') { // the demo league and mock runner belong to Melee's demo season only
  await pool.end();
  process.exit(0);
}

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

const runner = await registerRunner(pool, { name: 'mock-runner', gameId, host: 'local', runtimeBuild: 'mock', gameImageSha256: 'mock' });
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
      // One game per claim: a trio club's pair changes from game to game, and the next claim gives the next game's ports.
      const n = job.set.gamesPlayed.length + 1;
      await tx(pool, c => logEvent(c, r, job.job.id, 'game_started', { game: n }, now));
      const pool_ = job.stagePoolByGame[n];
      const stageId = pool_[Math.floor(rand() * pool_.length)];
      const g = mockGame(home, away, rand, { hazards: hazards.get(stageId) });
      await tx(pool, c => completeGameFromLines(c, r, job.job.id, { gameNumber: n, stageId, durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events }, now));
    }
  }
  const done = await one(pool, `select count(*)::int n from sets where season_id = $1 and status = 'complete'`, [season.id]);
  console.log(`simulated to ${until.toISOString()}: ${done.n} sets played`);
}
await pool.end();
