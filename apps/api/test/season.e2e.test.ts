// End-to-end: a full season through the HTTP API with a fake clock and a mock runner.
// Covers setup, league creation, draft, lineups, votes (including a forced blind swap), predictions,
// waivers, trades, every regular week, fighter playoffs and fantasy playoffs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApp } from '../src/app.js';
import { many, one } from '../src/db.js';
import { rng } from '../src/domain/odds.js';
import { mockGame } from '../src/sim/mockGame.js';
import { freshDb, scheduleFile, TEAM_SPECS } from './helpers.js';

test('a full season runs end to end through the API', { timeout: 600_000 }, async () => {
  const db = await freshDb();
  let now = new Date('2026-11-10T12:00:00Z');
  const app = buildApp({ pool: db.pool, now: () => now, devAuth: true, adminToken: 'adm' });
  const call = async (method: string, url: string, opts: { as?: string; body?: unknown; admin?: boolean; runner?: string; raw?: Buffer; headers?: Record<string, string> } = {}) => {
    const headers: Record<string, string> = { ...opts.headers };
    if (opts.as) headers['x-user-handle'] = opts.as;
    if (opts.admin) headers['x-admin-token'] = 'adm';
    if (opts.runner) headers.authorization = `Bearer ${opts.runner}`;
    const r = await app.inject({ method: method as any, url, headers, payload: opts.raw ?? (opts.body as any) });
    const body = r.body ? JSON.parse(r.body) : null;
    return { status: r.statusCode, body };
  };
  const ok = async (method: string, url: string, opts: Parameters<typeof call>[2] = {}) => {
    const r = await call(method, url, opts);
    assert.ok(r.status < 300, `${method} ${url} -> ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  };
  const rand = rng(42);

  try {
    // Season setup ----------------------------------------------------------------
    const season = await ok('POST', '/admin/seasons', { admin: true, body: { gameId: 'melee', number: 1, name: 'Season 1', startsOn: '2026-11-18' } });
    const setup = await ok('POST', `/admin/seasons/${season.id}/setup`, { admin: true, body: { schedule: scheduleFile(), teams: TEAM_SPECS, options: { seed: 7 } } });
    assert.deepEqual(setup, { fighters: 26, teams: 13, sets: 156 });
    const fighters = await ok('GET', `/v1/seasons/${season.id}/fighters`);
    assert.equal(fighters.length, 26);
    assert.ok(fighters.every((f: any) => f.level >= 5 && f.level <= 9));
    const pools = await many(db.pool, `select stage_id from home_stage_pool_entries p join cpu_teams t on t.id = p.cpu_team_id where t.season_id = $1`, [season.id]);
    assert.equal(pools.length, 52);
    assert.equal(new Set(pools.map(p => p.stage_id)).size, 29, 'every stage is in some pool');

    const itemCounts = await many(db.pool, `select cpu_team_id, count(*)::int as count
      from item_ownerships where season_id = $1 and to_week is null group by cpu_team_id`, [season.id]);
    assert.equal(itemCounts.length, 13);
    assert.ok(itemCounts.every(row => row.count === 2));
    const waiverPool = await one(db.pool, `select count(*)::int as count from items i where i.game_id = 'melee'
      and not exists (select 1 from item_ownerships o where o.item_id = i.id and o.season_id = $1 and o.to_week is null)`, [season.id]);
    assert.equal(waiverPool.count, 4);

    // League + draft --------------------------------------------------------------
    const owners = ['ryan', 'kenji', 'maya', 'dre', 'tlee', 'sam'];
    const league = await ok('POST', '/v1/leagues', { as: 'ryan', body: { seasonId: season.id, name: 'Since 2003', visibility: 'private', maxTeams: 6, teamName: 'Fox Only FD' } });
    assert.equal(league.roster_size, 4);
    assert.equal(league.starters, 3);
    const detail = await ok('GET', `/v1/leagues/${league.id}`, { as: 'ryan' });
    const denied = await call('POST', `/v1/leagues/${league.id}/join`, { as: 'kenji', body: { teamName: 'nope' } });
    assert.equal(denied.status, 403);
    for (const o of owners.slice(1)) await ok('POST', `/v1/leagues/${league.id}/join`, { as: o, body: { teamName: `${o} squad`, inviteCode: detail.invite_code } });
    const full = await call('POST', `/v1/leagues/${league.id}/join`, { as: 'extra', body: { teamName: 'x', inviteCode: detail.invite_code } });
    assert.equal(full.status, 409);
    let draft = await ok('POST', `/v1/leagues/${league.id}/draft/start`, { as: 'ryan' });
    const handleOf = async (teamId: string) => (await one(db.pool, 'select u.handle from fantasy_teams t join users u on u.id = t.user_id where t.id = $1', [teamId])).handle;
    while (draft.status === 'live') {
      const who = await handleOf(draft.onTheClock.fantasy_team_id);
      const wrong = owners.find(o => o !== who)!;
      if (draft.current_pick === 1) assert.equal((await call('POST', `/v1/leagues/${league.id}/draft/picks`, { as: wrong, body: {} })).status, 403);
      draft = await ok('POST', `/v1/leagues/${league.id}/draft/picks`, { as: who, body: {} }); // autopick best available
    }
    const rostered = await one(db.pool, 'select count(*)::int n from roster_entries where league_id = $1 and released_at is null', [league.id]);
    assert.equal(rostered.n, 24);
    const ms = await many(db.pool, 'select * from fantasy_matchups where league_id = $1', [league.id]);
    assert.equal(ms.length, 11 * 3, '11 regular weeks of 3 matchups');

    // Runner ----------------------------------------------------------------------
    const reg = await ok('POST', '/admin/runners', { admin: true, body: { name: 'r1', gameId: 'melee', host: 'test', runtimeBuild: 'slippi-test', gameImageSha256: 'x' } });
    const stageHazard = new Map((await many(db.pool, `select id, has_hazards from stages where game_id = 'melee'`)).map(s => [s.id, s.has_hazards]));
    let crashed = false;
    const runSets = async () => {
      for (;;) {
        const job = await ok('POST', '/runner/jobs/claim', { runner: reg.token });
        if (job.kind === 'idle') return;
        const ports = Object.values(job.ports) as any[];
        const home = ports.filter(p => p.team === 'home').map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
        const away = ports.filter(p => p.team === 'away').map(p => ({ id: p.fighterId, level: p.effectiveLevel }));
        let score = [...job.set.score];
        let n = job.set.gamesPlayed.length + 1;
        const need = Math.ceil(job.set.bestOf / 2);
        while (score[0] < need && score[1] < need) {
          await ok('POST', `/runner/jobs/${job.job.id}/events`, { runner: reg.token, body: { type: 'game_started', data: { game: n } } });
          if (!crashed && n === 2) { // crash once mid-set; the next claim must resume at game 2
            crashed = true;
            await ok('POST', `/runner/jobs/${job.job.id}/fail`, { runner: reg.token, body: { error: 'dolphin crashed' } });
            break;
          }
          const pool = job.stagePoolByGame[n];
          const stageId = pool[Math.floor(rand() * pool.length)];
          const g = mockGame(home, away, rand, { hazards: stageHazard.get(stageId) });
          const r = await ok('POST', `/runner/jobs/${job.job.id}/games/${n}`, { runner: reg.token, body: { stageId, durationFrames: g.durationFrames, endReason: 'stocks', lines: g.lines, events: g.events } });
          score = r.score;
          n++;
        }
      }
    };

    // Week 1 lineup: ryan benches his best-level fighter (allowed before any set).
    const ryanTeam = (await ok('GET', '/v1/me', { as: 'ryan' })).teams[0];
    const ryanRoster = (await ok('GET', `/v1/fantasy-teams/${ryanTeam.id}`, { as: 'ryan' })).roster;
    const starters = ryanRoster.slice(1).map((r: any) => r.fighter_id);
    await ok('PUT', `/v1/fantasy-teams/${ryanTeam.id}/lineups/1`, { as: 'ryan', body: { starters } });
    assert.equal((await call('PUT', `/v1/fantasy-teams/${ryanTeam.id}/lineups/1`, { as: 'kenji', body: { starters } })).status, 403);

    // Clock loop ------------------------------------------------------------------
    const end = new Date('2027-03-01T12:00:00Z');
    const step = 15 * 60 * 1000;
    let voted = false, predicted = 0, traded = false, swapForced = false, claimed = false;
    while (now < end) {
      now = new Date(now.getTime() + step);
      await ok('POST', '/admin/tick', { admin: true });
      await runSets();
      // Week 2: two shareholders force a blind swap on two different teams.
      if (!swapForced) {
        const wins = await ok('GET', '/v1/vote-windows', { as: 'ryan' });
        const weekly = wins.filter((w: any) => w.cadence === 'weekly');
        if (weekly.length && now > new Date('2026-11-24T00:00:00Z')) {
          const q = weekly[0].questions.find((x: any) => x.type === 'blind_swap_entry');
          await ok('PUT', `/v1/vote-questions/${q.id}/ballot`, { as: 'ryan', body: { optionId: q.options[1].id } });
          const otherTeam = (await many(db.pool, `select w.id, w.cpu_team_id from vote_windows w where w.cadence = 'weekly' and w.status = 'open' and w.cpu_team_id <> $1`, [weekly[0].cpu_team_id]))
            .find(() => true)!;
          const holder = await one(db.pool, `select u.handle from vote_eligibility e join users u on u.id = e.user_id where e.window_id = $1 limit 1`, [otherTeam.id]).catch(() => null);
          if (holder) {
            const q2 = await one(db.pool, `select id from vote_questions where window_id = $1 and type = 'blind_swap_entry'`, [otherTeam.id]);
            const opt = await one(db.pool, `select id from vote_options where question_id = $1 and position = 1`, [q2.id]);
            await ok('PUT', `/v1/vote-questions/${q2.id}/ballot`, { as: holder.handle, body: { optionId: opt.id } });
            swapForced = true;
          }
        }
      }
      // Game-day votes and predictions whenever windows are open.
      const gameDayOpen = (await one(db.pool, `select count(*)::int n from vote_windows where status = 'open' and cadence = 'game_day'`)).n;
      for (const o of gameDayOpen ? owners : []) {
        const wins = await ok('GET', '/v1/vote-windows', { as: o });
        for (const w of wins.filter((x: any) => x.cadence === 'game_day')) {
          for (const qn of w.questions) if (!qn.myOptionId) {
            await ok('PUT', `/v1/vote-questions/${qn.id}/ballot`, { as: o, body: { optionId: qn.options[Math.floor(rand() * qn.options.length)].id } });
            voted = true;
          }
          if (predicted < 20) {
            const set = await one(db.pool, 'select * from sets where id = $1', [w.set_id]);
            const r = await call('POST', `/v1/sets/${w.set_id}/predictions`, { as: o, body: { teamId: set.home_team_id, stake: 50 } });
            if (r.status === 200) predicted++;
          }
        }
      }
      // Week 3: a waiver claim and an owner trade.
      if (!claimed && now > new Date('2026-12-01T12:00:00Z')) {
        const fa = await ok('GET', `/v1/leagues/${league.id}/free-agents`, { as: 'ryan' });
        const mine = (await ok('GET', `/v1/fantasy-teams/${ryanTeam.id}`, { as: 'ryan' })).roster;
        await ok('POST', `/v1/leagues/${league.id}/waiver-claims`, { as: 'ryan', body: { add: fa[0].id, drop: mine[mine.length - 1].fighter_id } });
        claimed = true;
      }
      if (!traded && now > new Date('2026-12-02T12:00:00Z')) {
        const teams = (await ok('GET', `/v1/leagues/${league.id}`, { as: 'ryan' })).teams;
        const kenji = teams.find((t: any) => t.handle === 'kenji');
        const mine = (await ok('GET', `/v1/fantasy-teams/${ryanTeam.id}`, { as: 'ryan' })).roster;
        const theirs = (await ok('GET', `/v1/fantasy-teams/${kenji.id}`, { as: 'ryan' })).roster;
        assert.equal((await call('POST', `/v1/leagues/${league.id}/trades`, { as: 'ryan', body: { toTeamId: kenji.id, give: [mine[0].fighter_id], get: [] } })).status, 400);
        const t = await ok('POST', `/v1/leagues/${league.id}/trades`, { as: 'ryan', body: { toTeamId: kenji.id, give: [mine[0].fighter_id], get: [theirs[0].fighter_id] } });
        await ok('POST', `/v1/trades/${t.id}/accept`, { as: 'kenji' });
        await ok('POST', `/v1/trades/${t.id}/veto`, { as: 'maya' });
        traded = true;
      }
    }

    // Assertions ------------------------------------------------------------------------------
    const s = await one(db.pool, 'select * from seasons where id = $1', [season.id]);
    assert.equal(s.phase, 'complete', 'season reached the end');
    const sets = await many(db.pool, `select kind, status, count(*)::int n from sets where season_id = $1 group by 1, 2`, [season.id]);
    assert.deepEqual(sets.filter(x => x.status !== 'complete'), [], 'every set was played');
    assert.equal(sets.find(x => x.kind === 'regular')!.n, 156);
    assert.equal(sets.find(x => x.kind === 'playoff')!.n, 5, '2 + 2 + 1 playoff sets');
    const final = await one(db.pool, `select * from sets where season_id = $1 and kind = 'playoff' and playoff_round = 3`, [season.id]);
    assert.ok(final.winner_team_id);
    assert.equal(Math.max(final.home_games_won, final.away_games_won), 3, 'playoffs are best of five');

    const pts = await one(db.pool, `select count(*)::int n from fighter_set_points p join sets s on s.id = p.set_id where s.season_id = $1`, [season.id]);
    assert.equal(pts.n, 161 * 4, 'four fighters scored in every set');
    const resumed = await many(db.pool, `select type from runner_events where type in ('crashed')`);
    assert.equal(resumed.length, 1);

    const swaps = await many(db.pool, `select * from blind_swap_rounds where season_id = $1 and status = 'executed'`, [season.id]);
    assert.ok(swaps.length >= 1, 'the forced blind swap executed');
    const moved = await many(db.pool, `select * from cpu_team_memberships where joined_via = 'blind_swap'`);
    assert.ok(moved.length >= 2);
    for (const m of moved) {
      const prior = await one(db.pool, 'select cpu_team_id from cpu_team_memberships where fighter_id = $1 and to_week = $2', [m.fighter_id, m.from_week - 1]);
      assert.notEqual(prior.cpu_team_id, m.cpu_team_id, 'no fighter returns to its own team');
    }
    const penalty = await many(db.pool, `select * from chemistry_snapshots where state = 'penalty'`);
    assert.ok(penalty.length >= 2, 'swapped pairs played with the chemistry penalty');

    assert.ok(voted);
    const settled = await many(db.pool, `select status from predictions`);
    assert.ok(settled.length > 0 && settled.every(p => p.status === 'won' || p.status === 'lost'));
    const claim = await one(db.pool, 'select status from waiver_claims');
    assert.equal(claim.status, 'won');
    const trade = await one(db.pool, 'select status from owner_trades');
    assert.equal(trade.status, 'completed', 'one veto of four others is not a majority');

    const l = await one(db.pool, 'select * from leagues where id = $1', [league.id]);
    assert.equal(l.status, 'complete');
    const fp = await many(db.pool, `select * from fantasy_matchups where league_id = $1 and kind = 'playoff'`, [league.id]);
    assert.equal(fp.length, 1, '6-team league: top 2 play one final');
    assert.ok(fp[0].home_points !== null);
    const st = await ok('GET', `/v1/leagues/${league.id}/standings`, { as: 'ryan' });
    assert.equal(st.reduce((a: number, r: any) => a + r.wins + r.losses + r.ties, 0), 11 * 6);
    const standings = await ok('GET', `/v1/seasons/${season.id}/standings`);
    assert.equal(standings.reduce((a: number, r: any) => a + r.wins, 0), 156);
    const bracket = await ok('GET', `/v1/seasons/${season.id}/bracket`);
    assert.equal(bracket.filter((b: any) => b.round === 0).length, 6);
    const setView = await ok('GET', `/v1/sets/${final.id}`);
    assert.equal(setView.settings.rng_delay_frames, undefined, 'the RNG delay is never public');
    const fighterView = await ok('GET', `/v1/fighters/${fighters[0].id}`);
    assert.ok(fighterView.log.length >= 24);
  } finally {
    await app.close();
    await db.drop();
  }
});
