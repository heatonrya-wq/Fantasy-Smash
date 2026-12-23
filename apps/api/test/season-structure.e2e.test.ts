// Seasons of any shape: number of teams, fighters a team, who is in, who plays each game, the playoffs, and a calendar that changes midway.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { layoutFor } from '../src/services/tools.js';
import { league, MINUTE } from './league.js';

test('teams spread evenly over divisions, whatever their number', () => {
  for (let n = 4; n <= 48; n++) {
    const teams = layoutFor(n), sizes = [...new Set(teams.map(t => t.division))].map(d => teams.filter(t => t.division === d).length);
    assert.equal(teams.length, n);
    for (const k of ['name', 'shortName'] as const) assert.equal(new Set(teams.map(t => t[k].toLowerCase())).size, n, `${k}s of ${n} teams`);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1 && Math.min(...sizes) >= 3, `${n} teams: ${sizes}`);
  }
});

test('an admin shapes a new season', { timeout: 180_000 }, async () => {
  const L = await league(), { db, edit, refuse } = L, base = { name: 'Shaped', startsOn: '2027-09-01' };
  try {
    assert.equal((await L.call('GET', '/admin/seasons/shapes', 'someone')).b.error, 'admin_only');
    const shapes = await edit('GET', '/seasons/shapes'), melee = shapes.games.melee.characters.map((c: any) => c.id);
    assert.deepEqual([melee.length, shapes.sources['none:melee'].teams, shapes.sources['none:ultimate'].teams, shapes.sources[`season:${L.season.id}`].size], [26, 13, 32, 2]);
    for (const [shape, code] of [[{ teams: 3 }, 'bad_team_count'], [{ teams: 49 }, 'bad_team_count'], [{ teamSize: 0 }, 'bad_team_size'], [{ teamSize: 7 }, 'bad_team_size'], [{ teams: 14 }, 'too_few_characters'],
      [{ teams: 5, characterIds: melee.slice(0, 9) }, 'season_too_small'], [{ teams: 4 }, 'season_too_small'], [{ characterIds: ['x'] }, 'bad_character']] as const) await refuse('POST', '/seasons/new', { ...base, gameId: 'melee', ...shape }, code);

    const rosters = async (id: string) => (await many(db.pool, 'select count(*)::int n from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id where t.season_id = $1 and m.to_week is null group by t.id', [id])).map(r => r.n);
    for (const [gameId, teams, size] of [['melee', 6, 4], ['melee', 5, 5], ['melee', 4, 6], ['melee', 8, 3], ['melee', 7, 2], ['ultimate', 48, 2], ['ultimate', 16, 6]] as const) {
      const { id } = await edit('POST', '/seasons/new', { ...base, name: `${teams} of ${size}`, gameId, teams, teamSize: size, regularWeeks: 3 }), s = await one(db.pool, 'select * from seasons where id = $1', [id]);
      assert.deepEqual(await rosters(id), Array(teams).fill(size));
      const sets = await many(db.pool, 'select scheduled_at from sets where season_id = $1', [id]);
      assert.equal(sets.length, 3 * teams, 'two matches a week each');
      assert.equal(new Set(sets.map(x => +x.scheduled_at)).size, sets.length, 'one at a time');
      // Every setting still saves, so nothing in the new season is out of range.
      const tools = await edit('GET', `/seasons/${id}/tools`);
      await edit('PATCH', `/seasons/${id}/settings`, { ...Object.fromEntries(tools.settings.map((x: any) => [x.key, x.value])), 'votes.rivals': false });
      assert.equal(s.config.fighterCount, teams * size);
      const { n } = await one(db.pool, `select count(*)::int n from season_weeks where season_id = $1 and phase = 'playoffs'`, [id]);
      assert.equal(n, s.playoff_rounds);
    }

    // Only the chosen characters are in, and a copy keeps them, the teams and their order.
    const chosen = melee.slice(3, 21), { id } = await edit('POST', '/seasons/new', { ...base, name: 'Eighteen', gameId: 'melee', teams: 6, teamSize: 3, characterIds: chosen });
    assert.deepEqual((await many(db.pool, 'select character_id from fighters where season_id = $1', [id])).map(f => f.character_id).sort(), [...chosen].sort());
    const view = await edit('GET', `/seasons/${id}/editor`), team = view.teams[0].id;
    const order = async (season: string, name: string) => { const v = await edit('GET', `/seasons/${season}/editor`), t = v.teams.find((x: any) => x.name === name).id; return v.fighters.filter((f: any) => f.teamId === t).sort((a: any, b: any) => a.turn - b.turn); };
    const was = await order(id, view.teams[0].name);
    await edit('PATCH', `/seasons/${id}/teams`, { pairs: { [team]: [was[2].id, was[0].id, was[1].id] } });
    const now = await order(id, view.teams[0].name);
    assert.deepEqual(now.map((f: any) => f.id), [was[2].id, was[0].id, was[1].id]);
    const copy = await edit('POST', '/seasons/new', { ...base, name: 'Copy', fromSeason: id });
    assert.deepEqual((await order(copy.id, view.teams[0].name)).map((f: any) => f.name), now.map((f: any) => f.name));
    const change = (await edit('GET', `/seasons/${id}/changes`))[0];
    assert.equal(change.action, 'team.order');
    await edit('POST', `/changes/${change.id}/undo`);
    assert.deepEqual((await order(id, view.teams[0].name)).map((f: any) => f.id), was.map((f: any) => f.id));
    // The same shape from a copy with one number changed gets new teams.
    const bigger = await edit('POST', '/seasons/new', { ...base, name: 'Pairs', fromSeason: id, teams: 9, teamSize: 2 });
    assert.deepEqual(await rosters(bigger.id), Array(9).fill(2));

    // Everyone gets a turn in a regular match, or the admin says only the first two play.
    await refuse('PATCH', `/seasons/${id}/rules`, { bestOfRegular: 1 }, 'match_too_short');
    await edit('PATCH', `/seasons/${id}/settings`, { 'lineup.who': 'first' });
    await edit('PATCH', `/seasons/${id}/rules`, { bestOfRegular: 1 });
    await refuse('PATCH', `/seasons/${id}/settings`, { 'lineup.who': 'turns' }, 'match_too_short');

    for (const [s, playoffs] of [[{ 'playoffs.from': 'season', 'playoffs.teams': 4 }, 2], [{ 'playoffs.teams': 5 }, 3], [{ 'playoffs.teams': 2 }, 1], [{ 'playoffs.from': 'conferences', 'playoffs.perConference': 1 }, 1], [{ 'playoffs.perConference': 3 }, 3]] as const) {
      await edit('PATCH', `/seasons/${id}/settings`, s);
      assert.equal((await one(db.pool, 'select playoff_rounds n from seasons where id = $1', [id])).n, playoffs, JSON.stringify(s));
    }
    await refuse('PATCH', `/seasons/${id}/settings`, { 'playoffs.perConference': 4 }, 'division_too_small');
  } finally { await L.close(); }
});

test('teams of four play a whole test season, with a fixed bracket', { timeout: 180_000 }, async () => {
  const L = await league(), { db, edit } = L;
  try {
    const { id } = await edit('POST', '/seasons/new', { name: 'Fours', gameId: 'melee', teams: 6, teamSize: 4, regularWeeks: 2, test: true }), T = `/seasons/${id}`;
    await edit('PATCH', `${T}/settings`, { 'playoffs.from': 'season', 'playoffs.teams': 6, 'playoffs.seeding': 'record', 'playoffs.bracket': 'fixed', 'standings.tiebreak': 'won,diff,h2h' });
    for (let i = 0; i < 300; i++) if ((await edit('POST', `${T}/test/jump`, { to: 'end' })).done) break;
    assert.equal((await one(db.pool, 'select phase from seasons where id = $1', [id])).phase, 'complete');
    const games = await many(db.pool, `select s.id, s.kind, g.game_number n, p.cpu_team_id team, json_agg(p.fighter_id) pair from sets s join match_games g on g.set_id = s.id join game_participants p on p.game_id = g.id where s.season_id = $1 group by 1, 2, 3, 4`, [id]);
    assert.ok(games.every(g => g.pair.length === 2));
    for (const s of new Set(games.filter(g => g.kind === 'regular').map(g => g.id))) for (const t of new Set(games.filter(g => g.id === s).map(g => g.team))) {
      const mine = games.filter(g => g.id === s && g.team === t);
      assert.deepEqual([mine.length, new Set(mine.flatMap(g => g.pair)).size], [3, 4], 'three games, and all four play');
    }
    const seed = new Map((await many(db.pool, 'select cpu_team_id id, seed from playoff_bracket_slots where season_id = $1 and round = 0', [id])).map(s => [s.id, s.seed as number]));
    const semis = (await many(db.pool, `select home_team_id h, away_team_id a from sets where season_id = $1 and kind = 'playoff' and playoff_round = 2 and status = 'complete'`, [id])).map(s => [seed.get(s.h)!, seed.get(s.a)!].sort());
    assert.equal(seed.size, 6);
    for (const [top, low] of semis) assert.ok(top === 1 ? [4, 5].includes(low!) : top === 2 && [3, 6].includes(low!), `${top} met ${low}`);
  } finally { await L.close(); }
});

test('the calendar changes after the season has started', { timeout: 180_000 }, async () => {
  const L = await league(), { db, season, edit, refuse, ok } = L, S = `/seasons/${season.id}`;
  try {
    // A league that has drafted, so its matchups have to follow.
    const lg = await ok('POST', '/v1/leagues', 'boss', { seasonId: season.id, name: 'Us', visibility: 'public', maxTeams: 4, teamName: 'boss' });
    for (const u of ['a', 'b', 'c']) await ok('POST', `/v1/leagues/${lg.id}/join`, u, { teamName: u });
    const teams = await many(db.pool, 'select id from fantasy_teams where league_id = $1 order by id', [lg.id]);
    for (const [i, t] of teams.entries()) await db.pool.query('update fantasy_teams set draft_slot = $2 where id = $1', [t.id, i + 1]);
    await db.pool.query(`update leagues set status = 'active' where id = $1`, [lg.id]);
    await edit('PATCH', `${S}/calendar`, { regularWeeks: 10 });
    const matchups = async () => (await many(db.pool, `select week_number w, count(*)::int n from fantasy_matchups where league_id = $1 group by 1 order by 1`, [lg.id])).map(r => [r.w, r.n]);
    assert.equal((await one(db.pool, 'select regular_weeks n from leagues where id = $1', [lg.id])).n, 9);

    const sets = () => many(db.pool, `select s.*, w.week_number week, w.phase, extract(isodow from s.scheduled_at at time zone 'America/New_York')::int dow, to_char(s.scheduled_at at time zone 'America/New_York', 'HH24:MI') at from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 order by s.scheduled_at`, [season.id]);
    const before = await sets();
    await L.lockAt(before[0]!.id);
    await refuse('PATCH', `${S}/calendar`, { startsOn: '2027-01-06' }, 'season_has_started');
    assert.equal((await edit('GET', `${S}/tools`)).openWeek, 2);

    // New days and times: this week stays, and later matches keep their teams. An old prediction, from when the site took them, is left alone.
    const later = before.find(s => s.week === 5)!, fan = await ok('GET', '/v1/me', 'fan');
    await db.pool.query(`insert into predictions (user_id, set_id, pick_team_id, stake, status) values ($1,$2,$3,5,'open')`, [fan.id, later.id, later.home_team_id]);
    await edit('PATCH', `${S}/calendar`, { matchDays: [5, 6], slotTimesEt: ['12:00', '13:00', '14:00', '15:00', '16:00', '17:00', '18:00'] });
    const moved = await sets(), old = new Map(before.map(s => [s.id, s]));
    assert.equal(moved.length, before.length);
    for (const s of moved) {
      const o = old.get(s.id)!;
      assert.deepEqual([s.week, s.home_team_id, s.away_team_id], [o.week, o.home_team_id, o.away_team_id]);
      if (s.week === 1) assert.equal(+s.scheduled_at, +o.scheduled_at); else assert.ok([6, 7].includes(s.dow) && s.at >= '12:00' && s.at <= '18:00');
    }
    assert.equal((await many(db.pool, 'select 1 from predictions where set_id = $1', [later.id])).length, 1);
    await refuse('PATCH', `${S}/calendar`, { slotTimesEt: ['12:00'] }, 'schedule_does_not_fit');

    // Longer: matches and matchups are added at the end. Shorter: they go.
    const weeks = async () => (await many(db.pool, 'select week_number w, phase from season_weeks where season_id = $1 order by 1', [season.id])).map(w => w.phase[0]).join('');
    const rounds = (await one(db.pool, 'select playoff_rounds n from seasons where id = $1', [season.id])).n;
    await edit('PATCH', `${S}/calendar`, { regularWeeks: 13 });
    assert.equal(await weeks(), 'r'.repeat(13) + 'p'.repeat(rounds));
    assert.equal((await sets()).length, 13 * 13);
    assert.deepEqual((await matchups()).filter(([w]) => w > 9), [[10, 2], [11, 2], [12, 2]]);
    await edit('PATCH', `${S}/calendar`, { regularWeeks: 4 });
    assert.equal(await weeks(), 'r'.repeat(4) + 'p'.repeat(rounds));
    assert.equal((await sets()).length, 4 * 13);
    assert.deepEqual((await matchups()).filter(([w]) => w > 3), []);
    assert.equal((await many(db.pool, 'select 1 from predictions')).length, 0, 'the match is gone, and an old prediction didn’t block that');

    // More matches a week, only from next week on.
    await edit('PATCH', `${S}/calendar`, { matchesPerWeek: 4, matchDays: [2, 3, 4, 5, 6], slotTimesEt: ['17:00', '18:00', '19:00', '20:00', '21:00', '22:00'] });
    const busy = await sets();
    assert.deepEqual([1, 2, 3, 4].map(w => busy.filter(s => s.week === w).length), [13, 26, 26, 26]);
    assert.equal(new Set(busy.map(s => +s.scheduled_at)).size, busy.length);

    await L.tickAt(+busy.find(s => s.week === 3)!.scheduled_at - 60 * MINUTE);
    await refuse('PATCH', `${S}/calendar`, { regularWeeks: 2 }, 'weeks_already_played');
    await refuse('PATCH', `${S}/calendar`, { regularWeeks: 3 }, 'too_short_for_leagues');
  } finally { await L.close(); }
});
