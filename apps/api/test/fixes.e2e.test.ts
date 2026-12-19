// Regression tests for the bugs found in the December 18 audit (docs/project-status.md): trades of fighters who already
// played, the trade deadline, competing CPU trades, leagues that draft before they fill up, and private league privacy.
// Also covers league defaults (B.8), lineup locks (B.10) and vetoes (B.13). Plays only week 1.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, maybe, one } from '../src/db.js';
import { leagueDefaults } from '../src/domain/leagueRules.js';
import { rng } from '../src/domain/odds.js';
import { teamChemistry } from '../src/services/matches.js';
import { mockGame } from '../src/sim/mockGame.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

const MINUTE = 60_000;

test('trades, locks, league size and privacy', { timeout: 300_000 }, async () => {
  const db = await freshDb();
  let now = new Date('2026-11-10T12:00:00Z');
  const app = buildApp({ pool: db.pool, now: () => now, devAuth: true, adminToken: 'adm' });
  const call = async (method: string, url: string, as: string | null, payload?: any, auth: Record<string, string> = {}): Promise<{ s: number; b: any }> => {
    const r = await app.inject({ method: method as any, url, headers: { ...(as ? { 'x-user-handle': as } : {}), ...auth }, payload });
    return { s: r.statusCode, b: JSON.parse(r.body) };
  };
  const ok = async (...a: Parameters<typeof call>) => { const r = await call(...a); assert.ok(r.s < 300, `${a[0]} ${a[1]} -> ${r.s} ${JSON.stringify(r.b)}`); return r.b; };
  const admin = { 'x-admin-token': 'adm' };
  const tickAt = async (t: number) => { now = new Date(t); await ok('POST', '/admin/tick', null, {}, admin); };
  const rand = rng(5);

  try {
    const season = await ok('POST', '/admin/seasons', null, { gameId: 'melee', number: 1, name: 'S1', startsOn: '2026-11-18' }, admin);
    await ok('POST', `/admin/seasons/${season.id}/setup`, null, { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 3 } }, admin);
    const makeLeague = async (max: number, size: number, visibility = 'public') => {
      const l = await ok('POST', '/v1/leagues', 'u1', { seasonId: season.id, name: `L${max}`, visibility, maxTeams: max, teamName: 'T1' });
      const code = (await one(db.pool, 'select invite_code from leagues where id = $1', [l.id])).invite_code;
      for (let i = 2; i <= size; i++) await ok('POST', `/v1/leagues/${l.id}/join`, `u${i}`, { teamName: `T${i}`, inviteCode: code });
      let d = await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'u1');
      const teams = await many(db.pool, 'select t.id, u.handle from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1 order by length(u.handle), u.handle', [l.id]);
      while (d.status === 'live') d = await ok('POST', `/v1/leagues/${l.id}/draft/picks`, teams.find(t => t.id === d.onTheClock.fantasy_team_id)!.handle, {});
      return { id: l.id as string, teams };
    };

    // League rules follow the number of teams that draft, full or not.
    const duo = await makeLeague(2, 2), full = await makeLeague(12, 12), partial = await makeLeague(12, 3), six = await makeLeague(6, 6);
    for (const [l, n] of [[duo, 2], [full, 12], [partial, 3], [six, 6]] as const) {
      const r = await one(db.pool, 'select * from leagues where id = $1', [l.id]);
      assert.deepEqual({ rosterSize: r.roster_size, starters: r.starters, playoffTeams: r.playoff_teams, tradeVeto: r.trade_veto, regularWeeks: r.regular_weeks }, leagueDefaults(n), `${n} teams`);
      const sizes = await many(db.pool, 'select count(*)::int n from roster_entries where league_id = $1 and released_at is null group by fantasy_team_id', [l.id]);
      assert.deepEqual(sizes.map(s => s.n), Array(n).fill(leagueDefaults(n).rosterSize));
    }

    // Private leagues: members only, on every read route.
    const secret = await makeLeague(4, 4, 'private');
    await ok('POST', `/v1/leagues/${secret.id}/messages`, 'u1', { body: 'private words' });
    for (const url of ['', '/draft', '/matchups?week=1', '/standings', '/free-agents', '/messages'].map(p => `/v1/leagues/${secret.id}${p}`).concat(`/v1/fantasy-teams/${secret.teams[0]!.id}`)) {
      assert.equal((await call('GET', url, null)).s, 403, `signed out: ${url}`);
      assert.equal((await call('GET', url, 'u9')).s, 403, `stranger: ${url}`);
      await ok('GET', url, 'u2');
    }
    for (const url of ['', '/draft', '/messages']) await ok('GET', `/v1/leagues/${duo.id}${url}`, null);

    const team = (id: string) => ok('GET', `/v1/fantasy-teams/${id}`, null);
    const ids = async (id: string) => (await team(id)).roster.map((r: any) => r.fighter_id);
    const [a, b] = duo.teams as [any, any];
    const trade = async (league: string, from: any, to: any, give: string, get: string) => ok('POST', `/v1/leagues/${league}/trades`, from.handle, { toTeamId: to.id, give: [give], get: [get] });
    const nextSet = () => maybe(db.pool, `select s.*, w.week_number from sets s join season_weeks w on w.id = s.week_id where s.status in ('scheduled', 'voting') order by s.scheduled_at limit 1`);
    const runner = { authorization: `Bearer ${(await ok('POST', '/admin/runners', null, { name: 'r', gameId: 'melee', host: 't', runtimeBuild: 'm', gameImageSha256: 'x' }, admin)).token}` };
    const play = async (s: any) => {
      const at = s.scheduled_at.getTime();
      await tickAt(at - 10 * MINUTE);
      await tickAt(at - MINUTE);
      const job = await ok('POST', '/runner/jobs/claim', null, {}, runner);
      const side = (x: string) => (Object.values(job.ports) as any[]).filter(p => p.team === x).map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
      for (let score = [0, 0], n = 1; Math.max(...score) < 2; n++) {
        const g = mockGame(side('home'), side('away'), rand);
        score = (await ok('POST', `/runner/jobs/${job.job.id}/games/${n}`, null, { stageId: job.stagePoolByGame[n][0], durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events }, runner)).score;
      }
      now = new Date(at + 30 * MINUTE);
    };

    // Before anyone plays, a trade is immediate and each arriving fighter takes the departing fighter's slot.
    const first = await nextSet();
    await tickAt(first.scheduled_at.getTime() - 60 * MINUTE);
    const starter = (await team(a.id)).roster.find((r: any) => r.starter).fighter_id, benched = (await team(b.id)).roster.find((r: any) => !r.starter).fighter_id;
    const early = await trade(duo.id, a, b, starter, benched);
    assert.equal((await ok('POST', `/v1/trades/${early.id}/accept`, b.handle)).status, 'completed');
    assert.equal((await team(a.id)).roster.find((r: any) => r.fighter_id === benched).starter, true);
    assert.equal((await team(b.id)).roster.find((r: any) => r.fighter_id === starter).starter, false);

    // In the 6-team league, one trade is vetoed by a majority of the other four owners and one by a minority.
    const [s1, s2, s3, s4, s5, s6] = six.teams as any[];
    const r1 = await ids(s1.id), r2 = await ids(s2.id);
    const vetoed = await trade(six.id, s1, s2, r1[0], r2[0]), allowed = await trade(six.id, s1, s2, r1[1], r2[1]);
    for (const t of [vetoed, allowed]) assert.equal((await ok('POST', `/v1/trades/${t.id}/accept`, s2.handle)).status, 'accepted');
    for (const o of [s3, s4, s5]) await ok('POST', `/v1/trades/${vetoed.id}/veto`, o.handle);
    await ok('POST', `/v1/trades/${allowed.id}/veto`, s6.handle);

    await play(first);

    // After the first set: locked fighters can't move, unlocked ones can.
    const lineupSwap = async (owner: any, locked: boolean) => {
      const t = await team(owner.id);
      const out = t.roster.find((r: any) => r.starter && r.locked === locked), inn = t.roster.find((r: any) => !r.starter && !r.locked);
      if (!out || !inn) return null;
      const starters = t.roster.filter((r: any) => r.starter && r !== out).map((r: any) => r.fighter_id).concat(inn.fighter_id);
      return (await call('PUT', `/v1/fantasy-teams/${owner.id}/lineups/1`, owner.handle, { starters })).s;
    };
    const everyone = [...duo.teams, ...partial.teams];
    const lockedMoves = [], openMoves = [];
    for (const o of everyone) lockedMoves.push(await lineupSwap(o, true));
    for (const o of everyone) openMoves.push(await lineupSwap(o, false));
    assert.ok(lockedMoves.some(s => s !== null) && lockedMoves.every(s => s === null || s === 409), `locked moves: ${lockedMoves}`);
    assert.ok(openMoves.some(s => s !== null) && openMoves.every(s => s === null || s === 200), `open moves: ${openMoves}`);

    // Trading a starter who has played waits for the week to end and leaves this week's scores alone.
    const owner = (await team(a.id)).roster.some((r: any) => r.starter && r.locked) ? a : b, other = owner === a ? b : a;
    const played = (await team(owner.id)).roster.find((r: any) => r.starter && r.locked), wanted = (await team(other.id)).roster.find((r: any) => !r.locked);
    const scores = async () => [(await team(a.id)).weekPoints, (await team(b.id)).weekPoints];
    const before = await scores();
    assert.ok(played.weekPoints !== 0 && before.some(p => p !== 0));
    const late = await trade(duo.id, owner, other, played.fighter_id, wanted.fighter_id);
    const accepted = await ok('POST', `/v1/trades/${late.id}/accept`, other.handle);
    assert.equal(accepted.status, 'accepted');
    assert.equal(accepted.waitingForWeekEnd, true);
    assert.deepEqual(await scores(), before);
    const status = async (id: string) => (await one(db.pool, 'select status from owner_trades where id = $1', [id])).status;

    // Two approved CPU trades want the same fighter, and a third is turned down.
    const cpu = await many(db.pool, `select t.id, array_agg(m.fighter_id order by m.fighter_id) f from cpu_teams t join cpu_team_memberships m on m.cpu_team_id = t.id and m.to_week is null group by t.id order by t.id`);
    const propose = async (x: any, y: any, give: string, get: string, approve: boolean) => {
      // Trades can change current ownership after the weekly electorate has been fixed.
      const w = await one(db.pool, `select u.handle from vote_windows w join vote_eligibility e on e.window_id=w.id
        join users u on u.id=e.user_id where w.cpu_team_id=$1 and w.cadence='weekly' and w.status='open'
        and e.shares>0 order by u.handle limit 1`, [x.id]);
      const t = await ok('POST', `/v1/cpu-teams/${x.id}/trade-proposals`, w.handle, { toTeamId: y.id, give, get });
      for (const q of [t.approval_a_question_id, t.approval_b_question_id]) {
        const option = await one(db.pool, `select id from vote_options where question_id = $1 and label = $2`, [q, approve ? 'Approve' : 'Reject']);
        for (const v of await many(db.pool, 'select u.handle from vote_eligibility e join users u on u.id = e.user_id join vote_questions q on q.window_id = e.window_id where q.id = $1', [q])) {
          await ok('PUT', `/v1/vote-questions/${q}/ballot`, v.handle, { optionId: option.id });
        }
      }
      return t.id;
    };
    const [x, y, z, p, r] = cpu as any[];
    const rivals = [await propose(x, y, x.f[0], y.f[0], true), await propose(x, z, x.f[0], z.f[0], true)];
    const refused = await propose(p, r, p.f[0], r.f[0], false);

    for (let s = await nextSet(); s.week_number === 1; s = await nextSet()) {
      assert.equal(await status(late.id), 'accepted', 'the trade waits all week');
      await play(s);
    }
    const frozen = await scores();
    const week1 = await one(db.pool, 'select ends_at from season_weeks where week_number = 1');
    await tickAt(week1.ends_at.getTime() + MINUTE);
    await tickAt(week1.ends_at.getTime() + 2 * MINUTE);
    assert.equal(await status(late.id), 'completed');
    assert.ok((await ids(other.id)).includes(played.fighter_id) && (await ids(owner.id)).includes(wanted.fighter_id));
    const m = await one(db.pool, 'select * from fantasy_matchups where league_id = $1 and week_number = 1', [duo.id]);
    assert.deepEqual(m.home_team_id === a.id ? [m.home_points, m.away_points] : [m.away_points, m.home_points], frozen, 'the final score keeps the points where they were earned');

    assert.equal(await status(vetoed.id), 'vetoed');
    assert.equal(await status(allowed.id), 'completed');
    assert.ok((await ids(s1.id)).includes(r1[0]) && (await ids(s2.id)).includes(r2[0]), 'the vetoed trade moved nobody');
    assert.ok((await ids(s1.id)).includes(r2[1]) && (await ids(s2.id)).includes(r1[1]));

    const cpuStatus = async (id: string) => (await one(db.pool, 'select status from cpu_trades where id = $1', [id])).status;
    assert.deepEqual([await cpuStatus(rivals[0]!), await cpuStatus(rivals[1]!)].sort(), ['completed', 'rejected']);
    assert.equal(await cpuStatus(refused), 'rejected');
    const after = new Map((await many(db.pool, 'select cpu_team_id, array_agg(fighter_id order by fighter_id) f from cpu_team_memberships where to_week is null group by 1')).map(t => [t.cpu_team_id, t.f]));
    assert.deepEqual([...after.values()].map(f => f.length), Array(13).fill(2), 'every CPU team still has two fighters');
    assert.deepEqual([after.get(p.id), after.get(r.id)], [p.f, r.f], 'a refused trade changes nothing');

    // The trade that went through keeps its history and starts the new-pair penalty; the refused one keeps its pairs.
    const state = async (id: string) => (await teamChemistry(db.pool, id, 2, season.config))[0]!.state;
    const partner = after.get(y.id).includes(x.f[0]) ? y : z, spared = partner === y ? z : y;
    for (const t of [x, partner]) assert.equal(await state(t.id), 'penalty');
    for (const t of [spared, p, r]) assert.notEqual(await state(t.id), 'penalty');
    const history = await many(db.pool, 'select cpu_team_id, from_week, to_week, joined_via from cpu_team_memberships where fighter_id = $1 order by from_week', [x.f[0]]);
    assert.deepEqual(history, [{ cpu_team_id: x.id, from_week: 1, to_week: 1, joined_via: 'initial' }, { cpu_team_id: partner.id, from_week: 2, to_week: null, joined_via: 'trade' }]);

    // The deadline covers accepting as well as proposing.
    const start = async (w: number) => (await one(db.pool, 'select starts_at from season_weeks where week_number = $1', [w])).starts_at.getTime() + MINUTE;
    now = new Date(await start(8));
    const [ra, rb] = [await ids(a.id), await ids(b.id)];
    const inTime = await trade(duo.id, a, b, ra[0], rb[0]), tooLate = await trade(duo.id, a, b, ra[1], rb[1]);
    assert.ok(['accepted', 'completed'].includes((await ok('POST', `/v1/trades/${inTime.id}/accept`, b.handle)).status));
    now = new Date(await start(9));
    const refusal = await call('POST', `/v1/trades/${tooLate.id}/accept`, b.handle);
    assert.deepEqual([refusal.s, refusal.b.error], [409, 'trade_deadline_passed']);
    assert.equal(await status(tooLate.id), 'proposed');
    assert.equal((await call('POST', `/v1/leagues/${duo.id}/trades`, a.handle, { toTeamId: b.id, give: [ra[2]], get: [rb[2]] })).b.error, 'trade_deadline_passed');
  } finally {
    await app.close();
    await db.drop();
  }
});
