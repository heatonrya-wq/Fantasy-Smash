// The weeks of a manager season: plans, match choices, carrying on, drawing and both locks (docs/manager-mode.md, step M.3).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { ownedBy, planOf, saveChoices, savePlan, teamsOf } from '../src/services/managerWeek.js';
import { league } from './league.js';

test('a week locks with a full plan, with no plan, and with things that were traded', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  const fails = (what: Promise<unknown>, code: string) => assert.rejects(what, (e: any) => { assert.equal(e.code, code); return true; });
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'melee', owners: 3, squads: 2, teamSize: 2, regularWeeks: 4, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]), ann = (await L.join(l.id, 'ann', { teamName: 'ann', inviteCode: l.invite_code })).id;
    const clock = async () => (await one(pool, 'select test_now from seasons where id = $1', [id])).test_now as Date;
    const save = async (week: number, version: number, input: any) => { const at = await clock(); return tx(pool, c => savePlan(c, ann, week, version, input, at)); };
    await fails(save(1, 0, { teams: {} }), 'draft_not_over');
    await ok('PUT', `/v1/fantasy-teams/${ann}/auto-pick`, 'ann', { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');

    // A full plan for the first team, nothing for the second.
    const own = await ownedBy(pool, ann), [A, B] = await teamsOf(pool, ann) as [string, string], other = (await one(pool, 'select id from fantasy_teams where league_id = $1 and seat = 2', [l.id])).id, theirs = await ownedBy(pool, other);
    assert.deepEqual([own.fighters.length, own.items.length], [4, 4]);
    const [i1, i2, i3] = own.items as [string, string, string], team = { fighters: own.fighters.slice(0, 2), items: [i1, i2] };
    await fails(save(1, 0, { teams: { [A]: { items: [theirs.items[0]] } } }), 'not_yours');
    await fails(save(1, 1, { teams: { [A]: team } }), 'changed_since');
    await fails(save(1, 0, { teams: { [A]: { ...team, homesOut: [own.fighters[1]!] } } }), 'needs_a_home'); // two fighters, so both homes stay
    const saved = await save(1, 0, { teams: { [A]: team }, leftOut: [i3] });
    assert.deepEqual([saved.version, saved.plan.teams[A]!.fighters, saved.plan.teams[B]!.fighters], [1, team.fighters, []]);
    await fails(save(1, 1, { teams: { [B]: { fighters: [team.fighters[0]] } } }), 'used_twice');

    // Choices for A's first home match, and for its first visit.
    const sets = await many(pool, `select s.* from sets s join season_weeks w on w.id = s.week_id where s.season_id = $1 and w.week_number = 1 and $2 in (s.home_team_id, s.away_team_id) order by s.scheduled_at`, [id, A]);
    const home = sets.find(s => s.home_team_id === A)!, away = sets.find(s => s.away_team_id === A)!, stage = (await one(pool, 'select home_stage_id s from fighters where id = $1', [team.fighters[0]])).s;
    const choose = async (set: string, version: number, x: any) => { const at = await clock(); return tx(pool, c => saveChoices(c, ann, set, version, x, at)); };
    assert.deepEqual((await choose(home.id, 0, { itemFrequency: 'high' })).can, ['songs', 'rival', 'itemFrequency']);
    await fails(choose(home.id, 1, { protect: stage }), 'bad_choice');
    await fails(choose(home.id, 1, { ban: [stage] }), 'bad_choice');
    await fails(choose(home.id, 1, { itemFrequency: 'lots' }), 'bad_choice');
    const foes = (await many(pool, `select f.home_stage_id s from roster_entries r join fighters f on f.id = r.fighter_id join fantasy_teams t on t.id = r.fantasy_team_id join cpu_teams c on c.seat = t.seat where c.id = $1 and r.league_id = $2 and r.released_at is null order by f.id`, [away.home_team_id, l.id])).map(x => x.s);
    await fails(choose(away.id, 0, { ban: foes }), 'bad_choice'); // it would leave one stage
    const other1 = await one(pool, 'select id from sets where season_id = $1 and not $2 in (home_team_id, away_team_id) and not $3 in (home_team_id, away_team_id) limit 1', [id, A, B]).catch(() => null);
    if (other1) await fails(choose(other1.id, 0, {}), 'not_your_match');

    // Until a match locks, no page's tables know anything.
    const shown = async () => (await one(pool, `select (select count(*)::int from cpu_team_memberships m join cpu_teams t on t.id = m.cpu_team_id where t.season_id = $1) f, (select count(*)::int from item_ownerships where season_id = $1) i, (select count(*)::int from home_stage_pool_entries p join cpu_teams t on t.id = p.cpu_team_id where t.season_id = $1) h`, [id]));
    assert.deepEqual(await shown(), { f: 0, i: 0, h: 0 });
    let steps = 0;
    while (!(await one(pool, 'select count(*)::int n from set_locked_settings l join sets s on s.id = l.set_id where s.season_id = $1', [id])).n) { assert.ok(steps++ < 6); await edit('POST', `/seasons/${id}/test/jump`, { to: 'next' }); }
    assert.equal((await shown()).f, 4, 'only the two teams of the first match are shown');
    assert.equal((await one(pool, 'select count(*)::int n from week_plans p join fantasy_teams t on t.id = p.fantasy_team_id where t.league_id = $1 and p.locked_at is not null', [l.id])).n, 3, 'the week is fixed for all owners');
    await fails(save(1, 1, { teams: {} }), 'week_locked');

    // A plan for week 2, and then a fighter and an item change owners. (Trades are step M.4.)
    const w2 = await save(2, 0, { teams: { [B]: { items: [i3] } }, leftOut: [] });
    assert.deepEqual(w2.plan.teams[A]!.fighters, team.fighters, 'last week carries on');
    const gone = team.fighters[0]!, came = theirs.fighters[0]!;
    await pool.query('update roster_entries set fantasy_team_id = case fighter_id when $1 then $3::uuid else $4::uuid end where league_id = $5 and fighter_id in ($1, $2) and released_at is null', [gone, came, other, ann, l.id]);
    await pool.query('update holdings set fantasy_team_id = $2 where item_id = $1 and league_id = $3', [i1, other, l.id]);

    while (!(await edit('POST', `/seasons/${id}/test/jump`, { to: 'week' })).done);
    const locked = (week: number) => many(pool, `select s.id, s.home_team_id h, s.away_team_id a, s.best_of, l.* from set_locked_settings l join sets s on s.id = l.set_id join season_weeks w on w.id = s.week_id where s.season_id = $1 and w.week_number = $2 order by s.scheduled_at`, [id, week]);
    const check = (rows: any[]) => {
      const teamOf = new Map<string, string>(), itemOf = new Map<string, string>();
      for (const r of rows) for (const [side, t] of [['home', r.h], ['away', r.a]] as const) {
        assert.equal(r[`${side}_fighters`].length, 2);
        for (const f of r[`${side}_fighters`]) { assert.equal(teamOf.get(f) ?? t, t, 'a fighter is on one team all week'); teamOf.set(f, t); }
        for (const [i, o] of Object.entries(r.item_owners)) if (o === side) { assert.equal(itemOf.get(i) ?? t, t); itemOf.set(i, t); }
        assert.ok(r.stage_pool.games[1].length > 0);
        assert.ok(Object.values<any>(r.fighter_mods).every(m => m.chemistry === 'neutral' && m.level === m.effectiveLevel));
      }
      assert.equal(teamOf.size, 12);
      return { of: (t: string) => [...teamOf].filter(([, x]) => x === t).map(([f]) => f).sort(), items: (t: string) => [...itemOf].filter(([, x]) => x === t).map(([i]) => i) };
    };
    const one1 = await locked(1), first = check(one1), h = one1.find(r => r.id === home.id || r.set_id === home.id)!, v = one1.find(r => r.set_id === away.id)!;
    assert.deepEqual(first.of(A), [...team.fighters].sort(), 'week 1 is as planned, whoever owns them now');
    assert.deepEqual(first.of(B), own.fighters.slice(2).sort(), 'the rest was drawn');
    assert.ok(first.items(A).includes(i1) && first.items(A).includes(i2) && ![...first.items(A), ...first.items(B)].includes(i3));
    assert.deepEqual([h.item_frequency, h.stage_pool.games[1].length, h.stage_pool.games[1].includes(stage)], ['high', 2, true], 'both homes are in play');
    assert.equal(v.stage_pool.games[1].length, 2);

    while (!(await edit('POST', `/seasons/${id}/test/jump`, { to: 'week' })).done);
    const second = check(await locked(2)), now = await ownedBy(pool, ann);
    assert.ok(second.of(A).includes(team.fighters[1]!) && !second.of(A).includes(gone));
    assert.deepEqual([...second.of(A), ...second.of(B)].sort(), [...now.fighters].sort());
    assert.ok(second.items(B).includes(i3) && !second.items(A).includes(i1));

    // Week 3 has no plan at all: week 2 carries on as it was played.
    assert.deepEqual((await planOf(pool, ann, 3)).plan, (await planOf(pool, ann, 2)).plan);
    while (!(await edit('POST', `/seasons/${id}/test/jump`, { to: 'week' })).done);
    assert.deepEqual(check(await locked(3)).of(A), second.of(A));
    // From the deadline on (the end of week 2 here), the teams are fixed, and things still move.
    const p4 = await planOf(pool, ann, 4), f4 = p4.plan.teams;
    await fails(save(4, p4.version, { teams: { [A]: { fighters: f4[B]!.fighters }, [B]: { fighters: f4[A]!.fighters } } }), 'fighters_locked');
    const moved = await save(4, p4.version, { teams: { [A]: { items: [i3] }, [B]: { items: [] } } });
    assert.deepEqual([moved.plan.teams[A]!.items, moved.plan.teams[A]!.fighters], [[i3], f4[A]!.fighters]);
  } finally { await L.close(); }
});
