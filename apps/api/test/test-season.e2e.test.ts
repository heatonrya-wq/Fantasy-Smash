// Test seasons: jumping from event to event plays a whole season without touching a real one. The finished season is then used
// to check corrections to results (B.18) and fantasy leagues (B.19) against separate counts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { V1_WEIGHTS } from '../src/domain/scoring.js';
import { league } from './league.js';

const near = (a: number, b: number, what: string) => assert.ok(Math.abs(a - b) < 0.02, `${what}: ${a} and ${b}`);

test('a test season runs from draft to champion, and corrections reach everything after them', { timeout: 400_000 }, async () => {
  const L = await league(), { db, edit, refuse, ok, call } = L, pool = db.pool;
  try {
    const real = async () => JSON.stringify([await many(pool, `select *, config - 'scoringRulesetId' config from seasons where id = $1`, [L.season.id]), await many(pool, 'select * from sets where season_id = $1 order by id', [L.season.id])]), untouched = await real();
    await refuse('POST', `/seasons/${L.season.id}/test/jump`, { to: 'next' }, 'not_a_test_season');
    const { id } = await edit('POST', '/seasons/new', { name: 'Test run', fromSeason: L.season.id, test: true, regularWeeks: 4 }), T = `/seasons/${id}`;
    for (const who of [null, 'someone']) {
      assert.equal((await call('POST', `/admin${T}/test/jump`, who, { to: 'next' })).b.error, 'admin_only');
      assert.ok(!(await ok('GET', '/v1/seasons', who)).some((s: any) => s.id === id), 'hidden from everyone else');
    }
    assert.ok((await ok('GET', '/v1/seasons', 'boss')).some((s: any) => s.id === id && s.test));

    // A draft against test owners. They pick at once, and the season waits for the real person.
    const l = await ok('POST', '/v1/leagues', 'boss', { seasonId: id, name: 'Solo', visibility: 'private', maxTeams: 6, teamName: 'Mine' });
    await refuse('POST', `/seasons/${L.season.id}/test/owners`, {}, 'not_a_test_season');
    assert.equal((await edit('POST', `${T}/test/owners`)).added, 5);
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const mine = (await ok('GET', '/v1/me', 'boss')).teams[0].id, draft = () => ok('GET', `/v1/leagues/${l.id}/draft`, 'boss');
    const free = (await ok('GET', `/v1/leagues/${l.id}/free-agents`, 'boss'))[0].id;
    assert.equal((await draft()).onTheClock.fantasy_team_id, mine);
    await ok('POST', `/v1/leagues/${l.id}/draft/picks`, 'boss', { fighterId: free });
    assert.equal((await draft()).onTheClock.fantasy_team_id, mine, 'back to the real person');
    await edit('POST', `/leagues/${l.id}/draft/pause`, { paused: true });
    assert.equal((await call('POST', `/v1/leagues/${l.id}/draft/picks`, 'boss', {})).b.error, 'draft_not_live');
    await edit('POST', `/leagues/${l.id}/draft/pause`, { paused: false });
    const pick = await edit('POST', `${T}/test/jump`, { to: 'next' });
    assert.match(pick.happened[0].text, /Time runs out for Mine/);
    while ((await draft()).status === 'live') await edit('POST', `${T}/test/jump`, { to: 'next' });

    // A pick can go to another fighter, even one someone else picked.
    const picks = (await draft()).picks, [p1, p2] = [picks.find((p: any) => p.fantasy_team_id === mine), picks.find((p: any) => p.fantasy_team_id !== mine)];
    await edit('PATCH', `/draft-picks/${p1.id}`, { fighterId: p2.fighter_id });
    const held = async () => many(pool, 'select fighter_id from roster_entries where league_id = $1 and released_at is null', [l.id]);
    assert.equal(new Set((await held()).map(r => r.fighter_id)).size, 24);
    assert.ok((await ok('GET', `/v1/fantasy-teams/${mine}`, 'boss')).roster.some((r: any) => r.fighter_id === p2.fighter_id));
    await edit('POST', `/changes/${(await edit('GET', `${T}/changes`))[0].id}/undo`);
    assert.ok((await ok('GET', `/v1/fantasy-teams/${mine}`, 'boss')).roster.some((r: any) => r.fighter_id === p1.fighter_id));

    // One event at a time: the season starts, votes open, the match is played.
    const kinds: string[] = [];
    let clock = +new Date((await edit('GET', `${T}/test`)).now);
    for (let i = 0; i < 4; i++) {
      const [next] = (await edit('GET', `${T}/test`)).upcoming, r = await edit('POST', `${T}/test/jump`, { to: 'next' }), now = +new Date((await edit('GET', `${T}/test`)).now);
      assert.equal(r.happened[0].text, next.text);
      assert.ok(now >= clock && r.done);
      clock = now;
      kinds.push(next.kind);
    }
    assert.deepEqual(kinds, ['season_start', 'votes_open', 'match', 'votes_open']);
    assert.equal((await one(pool, `select count(*)::int n from sets where season_id = $1 and status = 'complete'`, [id])).n, 1);
    assert.equal((await one(pool, 'select count(*)::int n from runner_jobs')).n, 0, 'the Melee runner never sees a test match');
    // Item votes follow the test season's own clock.
    const mineToo = await one(pool, `select w.id, w.cpu_team_id from vote_windows w join vote_eligibility e on e.window_id = w.id join users u on u.id = e.user_id
      where w.season_id = $1 and w.cadence = 'weekly' and w.status = 'open' and u.handle = 'boss' limit 1`, [id]);
    const board = await ok('GET', `/v1/cpu-teams/${mineToo.cpu_team_id}/item-votes`, 'boss');
    assert.ok(board.closes && board.shares > 0);
    const gives = board.items.find((i: any) => i.owner === mineToo.cpu_team_id); // could be a Pokémon, which only swaps for another
    const swap = { give: gives.id, get: board.items.find((i: any) => !i.owner && i.kind === gives.kind).id };
    const { questionId } = await ok('POST', `/v1/cpu-teams/${mineToo.cpu_team_id}/item-votes`, 'boss', swap);
    const yes = (await ok('GET', `/v1/cpu-teams/${mineToo.cpu_team_id}/item-votes`, 'boss')).questions.find((q: any) => q.id === questionId).options[1];
    await ok('PUT', `/v1/vote-questions/${questionId}/ballot`, 'boss', { optionId: yes.id });
    const inbox = await ok('GET', '/v1/vote-windows', 'boss');
    assert.equal(inbox.flatMap((w: any) => w.questions).find((q: any) => q.id === questionId).myOptionId, yes.id);
    // The real clock running on doesn't move a test season.
    await L.tickAt(L.at());
    assert.equal(+new Date((await edit('GET', `${T}/test`)).now), clock);

    const jump = async (to: string) => { for (let i = 0; i < 200; i++) if ((await edit('POST', `${T}/test/jump`, { to })).done) return; throw new Error('never finished'); };
    await edit('POST', `${T}/pause`, { paused: true });
    await refuse('POST', `${T}/test/jump`, { to: 'next' }, 'season_paused');
    await edit('POST', `${T}/pause`, { paused: false });
    await jump('week');
    assert.equal((await one(pool, 'select count(*)::int n from season_weeks where season_id = $1 and finalized_at is not null', [id])).n, 1);

    // A forfeit: a score for a match nobody played, and back.
    const waiting = await one(pool, `select * from sets where season_id = $1 and status = 'scheduled' order by scheduled_at limit 1`, [id]);
    await refuse('PATCH', `/sets/${waiting.id}/result`, { score: [1, 1] }, 'match_needs_winner');
    await refuse('PATCH', `/sets/${waiting.id}/result`, { score: [3, 0] }, 'bad_score');
    await edit('PATCH', `/sets/${waiting.id}/result`, { score: [2, 0] });
    assert.equal((await L.set(waiting.id)).winner_team_id, waiting.home_team_id);
    await edit('POST', `/changes/${(await edit('GET', `${T}/changes`))[0].id}/undo`);
    assert.deepEqual([(await L.set(waiting.id)).status, (await L.set(waiting.id)).winner_team_id], ['scheduled', null]);

    // Rosters. Nobody can be on two, and fighters who have played stay until the week ends.
    const E = () => edit('GET', `/leagues/${l.id}`), e = await E(), [x, y] = e.teams;
    await refuse('PUT', `/leagues/${l.id}/rosters`, { rosters: { [x.id]: [...x.roster.slice(1), y.roster[0]] } }, 'fighter_on_two_rosters');
    await edit('PUT', `/leagues/${l.id}/rosters`, { rosters: { [x.id]: [...x.roster.slice(1), y.roster[0]], [y.id]: [...y.roster.slice(1), x.roster[0]] } });
    assert.ok((await E()).teams[0].roster.includes(y.roster[0]));
    await edit('POST', `/changes/${(await edit('GET', `${T}/changes`))[0].id}/undo`);
    assert.deepEqual((await E()).teams.map((t: any) => t.roster), e.teams.map((t: any) => t.roster));
    // After the draft a roster can get bigger, or smaller only while everyone still fits.
    await refuse('PATCH', `/leagues/${l.id}`, { rosterSize: 3 }, 'roster_too_big');
    await refuse('PATCH', `/leagues/${l.id}`, { maxTeams: 4 }, 'draft_started');
    await refuse('PATCH', `/fantasy-teams/${x.id}`, { owner: 'nobody_here' }, 'unknown_user');
    await ok('GET', '/v1/me', 'newowner');
    await edit('PATCH', `/fantasy-teams/${mine}`, { owner: '@newowner', name: 'Taken over', waiverPriority: 1 });
    assert.deepEqual([(await E()).settings.commissioner, (await E()).teams.map((t: any) => t.waiverPriority).sort()], ['newowner', [1, 2, 3, 4, 5, 6]]);

    await jump('playoffs');
    assert.equal((await one(pool, 'select count(*)::int n from sets where season_id = $1 and playoff_round = 1', [id])).n, 2);

    // Separate counts, straight from the games.
    const check = async (weights: Record<string, number> = V1_WEIGHTS as any, bonus = 5) => {
      const sets = await many(pool, `select s.*, w.week_number week from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and s.status = 'complete'`, [id]);
      const wins = new Map<string, number>();
      for (const s of sets.filter(s => s.kind === 'regular')) wins.set(s.winner_team_id, (wins.get(s.winner_team_id) ?? 0) + 1);
      for (const r of await ok('GET', `/v1${T}/standings`, null)) assert.equal(r.wins, wins.get(r.id) ?? 0, r.name);
      for (const r of await many(pool, 'select * from cpu_standings where season_id = $1 and week_number = 4', [id])) assert.equal(r.set_wins, wins.get(r.cpu_team_id) ?? 0, 'the saved final week too');
      const lines = await many(pool, 'select l.*, g.set_id, g.winner_team_id from game_stat_lines l join match_games g on g.id = l.game_id where g.set_id = any($1)', [sets.map(s => s.id)]);
      const week = new Map<string, number>();
      for (const s of sets) {
        const home: string[] = (await one(pool, 'select home_fighters from set_locked_settings where set_id = $1', [s.id])).home_fighters, mineLines = lines.filter(l => l.set_id === s.id);
        for (const f of new Set(mineLines.map(l => l.fighter_id))) {
          const games = mineLines.filter(l => l.fighter_id === f), w = weights as any;
          const pts = games.map(g => +g.game_win * w.game_win + g.kos * w.ko + g.ko_assists * w.ko_assist + g.stocks_lost * w.stock_lost + g.sds * w.sd + g.team_kills * w.team_kill + g.stocks_remaining * w.stock_remaining
            + g.damage_dealt / 100 * w.damage_per_100 + g.damage_to_partner / 100 * w.partner_damage_per_100 + g.spike_kos * w.spike_ko + g.item_kos * w.item_ko + +(g.game_win && g.extras.shutout) * w.shutout + +(g.game_win && g.extras.comeback) * w.comeback + +g.last_standing * w.last_standing);
          const total = pts.reduce((p, q) => p + q, 0) / pts.length + ((s.winner_team_id === s.home_team_id) === home.includes(f) ? bonus : 0);
          near((await one(pool, 'select sum(total) t from fighter_set_points where set_id = $1 and fighter_id = $2', [s.id, f])).t, total, 'fighter points');
          week.set(`${s.week}:${f}`, (week.get(`${s.week}:${f}`) ?? 0) + total);
        }
      }
      for (const m of await many(pool, 'select * from fantasy_matchups where league_id = $1 and home_points is not null', [l.id])) {
        const sum = async (team: string) => (await many(pool, `select fighter_id from lineup_slots where fantasy_team_id = $1 and week_number = $2 and slot = 'starter'`, [team, m.week_number])).reduce((p, r) => p + (week.get(`${m.week_number}:${r.fighter_id}`) ?? 0), 0);
        const [h, a] = [await sum(m.home_team_id), await sum(m.away_team_id)];
        assert.ok(Math.abs(m.home_points - h) < 0.06 && Math.abs(m.away_points - a) < 0.06, 'matchup points');
        if (Math.abs(h - a) > 0.1) assert.equal(m.winner_id, h > a ? m.home_team_id : m.away_team_id);
      }
    };
    await check();

    // Two week 1 starters have changed owners since. Corrections below must still score week 1 for whoever started them then.
    const traded = await many(pool, `select distinct on (t.id) r.id, r.fantasy_team_id from fantasy_teams t join lineup_slots s on s.fantasy_team_id = t.id and s.week_number = 1 and s.slot = 'starter'
      join roster_entries r on r.fantasy_team_id = t.id and r.fighter_id = s.fighter_id and r.released_at is null where t.league_id = $1 order by t.id, r.id limit 2`, [l.id]);
    assert.equal(traded.length, 2);
    const owners = async (back: boolean) => { for (const [i, r] of traded.entries()) await pool.query('update roster_entries set fantasy_team_id = $2 where id = $1', [r.id, traded[back ? i : 1 - i].fantasy_team_id]); };
    await owners(false);

    // Turn round week 1 results until the seeds change, with the playoffs already drawn.
    const bracket = async () => (await many(pool, 'select cpu_team_id from playoff_bracket_slots where season_id = $1 and round = 0 order by seed', [id])).map(r => r.cpu_team_id);
    const drawn = await bracket(), flips: number[] = [];
    for (const s of await many(pool, `select s.* from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and w.week_number = 1 order by s.id`, [id])) {
      const games = await many(pool, 'select id, winner_team_id from match_games where set_id = $1', [s.id]), other = (t: string) => (t === s.home_team_id ? s.away_team_id : s.home_team_id);
      await edit('PATCH', `/sets/${s.id}/result`, { games: Object.fromEntries(games.map(g => [g.id, { winnerTeamId: other(g.winner_team_id) }])) });
      assert.equal((await L.set(s.id)).winner_team_id, other(s.winner_team_id));
      flips.push((await edit('GET', `${T}/changes`))[0].id);
    }
    await check();
    assert.notDeepEqual(await bracket(), drawn);
    const seeds = await bracket(), firstRound = await many(pool, 'select s.home_team_id, s.away_team_id from playoff_bracket_slots b join sets s on s.id = b.set_id where b.season_id = $1 and b.round = 1 order by b.slot', [id]);
    assert.deepEqual(firstRound.map(s => [s.home_team_id, s.away_team_id]), [[seeds[2], seeds[5]], [seeds[3], seeds[4]]]);
    for (const c of flips.reverse()) await edit('POST', `/changes/${c}/undo`);
    assert.deepEqual(await bracket(), drawn, 'undone');
    await check();
    await owners(true);

    // One fighter's stats, and points for the whole season.
    const g = await one(pool, 'select g.id, g.set_id, l.fighter_id from match_games g join game_stat_lines l on l.game_id = g.id join sets s on s.id = g.set_id where s.season_id = $1 order by g.id, l.fighter_id limit 1', [id]);
    await refuse('PATCH', `/sets/${g.set_id}/result`, { games: { [g.id]: { lines: { [g.fighter_id]: { kos: -1 } } } } }, 'bad_stat');
    await refuse('PATCH', `/sets/${g.set_id}/result`, { games: { [g.id]: { lines: { [g.fighter_id]: { game_win: true } } } } }, 'bad_stat');
    const order = async () => (await call('GET', `/v1/sets/${g.set_id}`, 'boss')).b.games.find((x: any) => x.id === g.id).lines.map((l: any) => l.fighter_id), listed = await order();
    await edit('PATCH', `/sets/${g.set_id}/result`, { games: { [g.id]: { lines: { [g.fighter_id]: { kos: 40, damage_dealt: 1234.5, shutout: true } } } } });
    assert.equal(listed.length, 4);
    assert.deepEqual(await order(), listed, 'an edited fighter keeps its place in the list');
    await check();
    await refuse('PATCH', `${T}/scoring`, { weights: { ko: 1000 } }, 'bad_points');
    await refuse('PATCH', `${T}/scoring`, { weights: { nope: 1 } }, 'bad_points');
    await edit('PATCH', `${T}/scoring`, { weights: { ko: 10 }, setWinBonus: 1 });
    await check(); // from the next match on, so nothing has moved yet
    await edit('PATCH', `${T}/scoring`, { weights: { ko: 11 }, wholeSeason: true });
    await check({ ...V1_WEIGHTS, ko: 11 } as any, 1);
    await edit('PATCH', `${T}/scoring`, { weights: { ko: 2 }, setWinBonus: 5, wholeSeason: true });
    await check();

    // A final week's lineup and matchup.
    const w1 = await edit('GET', `/leagues/${l.id}?week=1`), t = w1.teams.find((z: any) => z.lineup.bench.length);
    await refuse('PUT', `/fantasy-teams/${t.id}/lineups/1`, { starters: w1.teams.find((z: any) => z.id !== t.id).lineup.starters }, 'bad_lineup');
    await edit('PUT', `/fantasy-teams/${t.id}/lineups/1`, { starters: [...t.lineup.starters.slice(1), t.lineup.bench[0]] });
    await check();
    const [m1, m2] = w1.matchups;
    await edit('PATCH', `/matchups/${m1.id}`, { awayTeamId: m2.awayTeamId });
    assert.equal((await edit('GET', `/leagues/${l.id}?week=1`)).matchups.find((m: any) => m.id === m2.id).awayTeamId, m1.awayTeamId);
    await check();

    await jump('end');
    assert.equal((await one(pool, 'select phase from seasons where id = $1', [id])).phase, 'complete');
    assert.equal((await one(pool, 'select status from leagues where id = $1', [l.id])).status, 'complete');
    await check();
    // A played round can't have had other teams in it, but the final can have another winner.
    const [semi] = await many(pool, 'select s.* from playoff_bracket_slots b join sets s on s.id = b.set_id where b.season_id = $1 and b.round = 2', [id]), [final] = await many(pool, 'select s.* from playoff_bracket_slots b join sets s on s.id = b.set_id where b.season_id = $1 and b.round = 3', [id]);
    await refuse('PATCH', `/sets/${semi.id}/result`, { score: [semi.away_games_won, semi.home_games_won] }, 'next_round_played');
    await edit('PATCH', `/sets/${final.id}/result`, { score: [final.away_games_won, final.home_games_won] });
    assert.notEqual((await L.set(final.id)).winner_team_id, final.winner_team_id);
    assert.deepEqual((await edit('GET', `${T}/test`)).upcoming, []);
    assert.equal(await real(), untouched, 'the real season is exactly as it was');
    // New points make a new version. The real season is tied to the one it had, so it doesn't follow.
    assert.equal((await edit('GET', `/seasons/${L.season.id}/tools`)).scoring.weights.ko, V1_WEIGHTS.ko);
  } finally { await L.close(); }
});
