// Evidence for "Done when" in docs/implementation-plan.md: B.2 settings lock, B.11 head-to-head, B.12 waivers,
// B.14 fantasy playoffs and 2.3 game-day votes. Plays one full mock season with leagues of 3, 6, 8 and 12 teams,
// and checks results with its own calculations instead of the services' helpers.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, maybe, one } from '../src/db.js';
import { rng } from '../src/domain/odds.js';
import { teamsOut } from '../src/services/fantasy.js';
import { mockGame } from '../src/sim/mockGame.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

const MINUTE = 60_000;

test('plan evidence: locks, votes, head-to-head, waivers and fantasy playoffs over a season', { timeout: 600_000 }, async () => {
  const db = await freshDb();
  let now = new Date('2026-11-10T12:00:00Z');
  const app = buildApp({ pool: db.pool, now: () => now, devAuth: true, adminToken: 'adm' });
  const ok = async (method: string, url: string, as: string | null, payload?: any, auth: Record<string, string> = {}) => {
    const r = await app.inject({ method: method as any, url, headers: { ...(as ? { 'x-user-handle': as } : {}), ...auth }, payload });
    assert.ok(r.statusCode < 300, `${method} ${url} -> ${r.statusCode} ${r.body}`);
    return JSON.parse(r.body);
  };
  const admin = { 'x-admin-token': 'adm' };
  const tickAt = async (t: Date) => { now = t; await ok('POST', '/admin/tick', null, {}, admin); };
  const rand = rng(5);
  const pick = <T>(a: T[]) => a[Math.floor(rand() * a.length)]!;

  try {
    const season = await ok('POST', '/admin/seasons', null, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' }, admin);
    await ok('POST', `/admin/seasons/${season.id}/setup`, null, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } }, admin);
    const leagues = new Map<number, any>();
    for (const size of [3, 6, 8, 12]) {
      const l = await ok('POST', '/v1/leagues', 'u1', { seasonId: season.id, name: `L${size}`, visibility: 'public', maxTeams: size, teamName: 'T1' });
      for (let i = 2; i <= size; i++) await ok('POST', `/v1/leagues/${l.id}/join`, `u${i}`, { teamName: `T${i}` });
      let d = await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'u1');
      const handle = new Map((await many(db.pool, 'select t.id, u.handle from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1', [l.id])).map(t => [t.id, t.handle]));
      while (d.status === 'live') d = await ok('POST', `/v1/leagues/${l.id}/draft/picks`, handle.get(d.onTheClock.fantasy_team_id)!, {});
      leagues.set(size, { ...l, handle });
    }
    const runner = { authorization: `Bearer ${(await ok('POST', '/admin/runners', null, { name: 'r', gameId: 'melee', host: 't', runtimeBuild: 'm', gameImageSha256: 'x' }, admin)).token}` };

    // Waivers: every team in the 6-team league claims the same free agent each week. The first in line must win and go last.
    const six = leagues.get(6);
    const priority = async () => (await many(db.pool, 'select id from fantasy_teams where league_id = $1 order by waiver_priority', [six.id])).map(t => t.id);
    let expectedPriority = await priority();
    let claimed: { week: number; add: string } | null = null;
    let waiverWeeks = 0, votedSets = 0, protectedFromBan = 0, removedByBan = 0;

    for (;;) {
      const set = await maybe(db.pool, `select s.*, w.week_number from sets s join season_weeks w on w.id = s.week_id
        where s.season_id = $1 and s.status = 'scheduled' order by s.scheduled_at limit 1`, [season.id]);
      if (!set) {
        const open = await maybe(db.pool, 'select ends_at from season_weeks where season_id = $1 and finalized_at is null order by week_number limit 1', [season.id]);
        if (!open) break;
        await tickAt(new Date(open.ends_at.getTime() + MINUTE));
        continue;
      }
      const at = set.scheduled_at.getTime();
      await tickAt(new Date(at - 10 * MINUTE));

      if (claimed && set.week_number > claimed.week) {
        const won: any[] = await many(db.pool, `select fantasy_team_id from waiver_claims where league_id = $1 and week_number = $2 and status = 'won'`, [six.id, claimed.week]);
        // Teams that went out of the playoffs by the end of that week are passed over.
        const gone = await teamsOut(db.pool, await one(db.pool, 'select * from leagues where id = $1', [six.id]) as any), first = expectedPriority.find(t => !gone.has(t))!;
        assert.deepEqual(won.map(w => w.fantasy_team_id), [first], `week ${claimed.week}: the first team in line wins`);
        const owner: any = await one(db.pool, 'select fantasy_team_id from roster_entries where league_id = $1 and fighter_id = $2 and released_at is null', [six.id, claimed.add]);
        assert.equal(owner.fantasy_team_id, first);
        expectedPriority = [...expectedPriority.filter(t => t !== first), first];
        assert.deepEqual(await priority(), expectedPriority, `week ${claimed.week}: the winner moves to the back`);
        claimed = null;
        waiverWeeks++;
      }
      // Skip week 4, when priority must not change.
      if (!claimed && set.week_number <= 8 && set.week_number !== 4) {
        const add = (await ok('GET', `/v1/leagues/${six.id}/free-agents`, null))[0].id;
        const gone = await teamsOut(db.pool, await one(db.pool, 'select * from leagues where id = $1', [six.id]) as any);
        for (const [team, handle] of six.handle) {
          const roster = (await ok('GET', `/v1/fantasy-teams/${team}`, null)).roster;
          const sent = ok('POST', `/v1/leagues/${six.id}/waiver-claims`, handle, { add, drop: roster.at(-1).fighter_id });
          if (gone.has(team)) await assert.rejects(sent, /out_of_playoffs/); else await sent;
        }
        claimed = { week: set.week_number, add };
      }

      // Votes: every shareholder of a team backs the same random option. Some sets get no votes.
      const pool = (await many(db.pool, `select stage_id from home_stage_pool_entries where cpu_team_id = $1 and to_week is null`, [set.home_team_id])).map(r => r.stage_id);
      const choice: Record<string, any> = {};
      if (rand() < 0.85) {
        for (const q of await many(db.pool, 'select q.id, q.type, w.id window_id from vote_questions q join vote_windows w on w.id = q.window_id where w.set_id = $1', [set.id])) {
          const voters = await many(db.pool, 'select u.handle from vote_eligibility e join users u on u.id = e.user_id where e.window_id = $1', [q.window_id]);
          const option = pick(await many(db.pool, 'select id, value from vote_options where question_id = $1', [q.id]));
          for (const v of voters) await ok('PUT', `/v1/vote-questions/${q.id}/ballot`, v.handle, { optionId: option.id });
          if (voters.length) choice[q.type] = option.value;
        }
      }
      await tickAt(new Date(at - MINUTE));
      const locked = await one(db.pool, 'select * from set_locked_settings where set_id = $1', [set.id]);
      assert.ok(locked.locked_at < set.scheduled_at, 'settings are stored before the set');
      const ban = choice.stage_ban?.stageId, protect = choice.stage_protect?.stageId;
      const expected = pool.filter(s => s !== ban || s === protect);
      for (const g of Object.keys(locked.stage_pool.games).filter(g => set.kind === 'regular' || +g % 2 === 1)) {
        assert.deepEqual([...locked.stage_pool.games[g]].sort(), [...expected].sort(), 'bans and protects reach the locked pool');
      }
      assert.equal(locked.item_frequency, choice.item_frequency?.frequency ?? 'medium');
      if (ban) { votedSets++; if (ban === protect) protectedFromBan++; else removedByBan++; }

      const job = await ok('POST', '/runner/jobs/claim', null, {}, runner);
      assert.equal(job.set.id, set.id);
      const side = (s: string) => (Object.values(job.ports) as any[]).filter(p => p.team === s).map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
      const publicView = async () => {
        for (const url of [`/v1/sets/${set.id}`, `/v1/seasons/${season.id}`, `/v1/seasons/${season.id}/schedule?week=${set.week_number}`, `/v1/cpu-teams/${set.home_team_id}`]) {
          assert.doesNotMatch(JSON.stringify(await ok('GET', url, null)), /rng|delay|random/i, `${url} leaks nothing about the random delay or seed`);
        }
      };
      await publicView();
      for (let score = job.set.score, n = 1; Math.max(...score) < Math.ceil(job.set.bestOf / 2); n++) {
        const g = mockGame(side('home'), side('away'), rand);
        score = (await ok('POST', `/runner/jobs/${job.job.id}/games/${n}`, null, { stageId: pick(job.stagePoolByGame[n]), durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events }, runner)).score;
      }
      await publicView();
    }

    assert.equal((await one(db.pool, 'select phase from seasons')).phase, 'complete');
    assert.equal(waiverWeeks, 7);
    assert.ok(votedSets > 50 && protectedFromBan > 0 && removedByBan > 0, `${votedSets} voted sets, ${protectedFromBan} protected, ${removedByBan} banned`);

    // Head-to-head: each result equals the summed set totals of the lineup frozen for that week.
    for (const [size, l] of leagues) {
      const ms = await many(db.pool, 'select * from fantasy_matchups where league_id = $1 order by week_number', [l.id]);
      const points = async (team: string, week: number) => (await one(db.pool, `select coalesce(sum(p.total), 0)::float n from lineup_slots ls
        join fighter_set_points p on p.fighter_id = ls.fighter_id join sets s on s.id = p.set_id join season_weeks w on w.id = s.week_id
        where ls.fantasy_team_id = $1 and ls.week_number = $2 and ls.slot = 'starter' and w.week_number = $2`, [team, week])).n;
      const rec = new Map([...l.handle.keys()].map(t => [t as string, { id: t as string, w: 0, pf: 0 }]));
      for (const m of ms) {
        assert.ok(Math.abs(m.home_points - await points(m.home_team_id, m.week_number)) < 0.02 && Math.abs(m.away_points - await points(m.away_team_id, m.week_number)) < 0.02, `${size}-team week ${m.week_number}`);
        assert.equal(m.winner_id, m.home_points === m.away_points ? null : m.home_points > m.away_points ? m.home_team_id : m.away_team_id);
        if (m.kind !== 'regular') continue;
        for (const [t, p] of [[m.home_team_id, m.home_points], [m.away_team_id, m.away_points]]) { const r = rec.get(t)!; r.pf += p; r.w += m.winner_id === t ? 1 : m.winner_id ? 0 : 0.5; }
      }

      // Playoffs: the right teams meet in the right weeks, all inside the 12-week regular season.
      const seeds = [...rec.values()].sort((a, b) => b.w - a.w || b.pf - a.pf).map(r => r.id);
      const playoffs = ms.filter(m => m.kind === 'playoff').map(m => ({ week: m.week_number, teams: [m.home_team_id, m.away_team_id].map(t => seeds.indexOf(t) + 1).sort(), winner: seeds.indexOf(m.winner_id) + 1 }));
      const shape = playoffs.map(({ week, teams }) => [week, ...teams]).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!);
      const won = (w: number) => playoffs.filter(x => x.week === w).map(x => x.winner).sort();
      if (size === 3) assert.deepEqual(shape, []);
      if (size === 6) assert.deepEqual(shape, [[12, 1, 2]]);
      if (size === 8) assert.deepEqual(shape, [[11, 2, 3], [12, 1, won(11)[0]]]);
      if (size === 12) assert.deepEqual(shape, [[11, 1, 4], [11, 2, 3], [12, ...won(11)]]);
      assert.equal((await one(db.pool, 'select status from leagues where id = $1', [l.id])).status, 'complete');
    }
  } finally {
    await app.close();
    await db.drop();
  }
});
