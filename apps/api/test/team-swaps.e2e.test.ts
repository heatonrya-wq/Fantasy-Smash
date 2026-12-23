// Swaps between an owner's own teams, through the owner's calls (docs/manager-mode.md, Team swaps).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { teamSwaps, type Sides } from '../src/domain/managerRules.js';
import { answerTrade, offerTrade } from '../src/services/managerTrades.js';
import { weekView } from '../src/services/managerView.js';
import { league } from './league.js';

test('one team swap a week or the season’s own number, and any number of trades', { timeout: 420_000 }, async () => {
  const L = await league(), { db, edit, ok, call } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'melee', owners: 4, squads: 3, teamSize: 2, regularWeeks: 6, startsOn: '2027-09-01', test: true }), l = await one(pool, 'select * from leagues where season_id = $1', [id]);
    const join = async (who: string) => { const t = (await L.join(l.id, who, { teamName: who, inviteCode: l.invite_code })).id as string; await ok('PUT', `/v1/fantasy-teams/${t}/auto-pick`, who, { on: true }); return t; }, ann = await join('ann'), bob = await join('bob');
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const week = (n?: number) => ok('GET', `/v1/manager/week?owner=${ann}${n ? `&week=${n}` : ''}`, 'ann'), jump = async () => { while (!(await edit('POST', `/seasons/${id}/test/jump`, { to: 'week' })).done); };
    const put = async (n: number, teams: Sides) => call('PUT', `/v1/manager/week?owner=${ann}`, 'ann', { week: n, version: (await week(n)).plan.version, teams: Object.entries(teams).map(([team, fighters]) => ({ team, fighters })) });
    const at = async <T>(f: (c: any, now: Date) => Promise<T>) => { const now = (await one(pool, 'select test_now from seasons where id = $1', [id])).test_now as Date; return tx(pool, c => f(c, now)); };

    // The first week: anything goes.
    const first = await week(), [A, B, C] = first.you.teams as [string, string, string], F = first.yours.fighters.map((f: any) => f.id) as string[];
    assert.equal(first.plan.swaps, undefined);
    assert.equal((await put(1, { [A]: [F[0]!, F[1]!], [B]: [F[2]!, F[3]!], [C]: [F[4]!, F[5]!] })).s, 200);
    assert.equal((await put(1, { [A]: [F[5]!, F[4]!], [B]: [F[1]!, F[0]!], [C]: [F[3]!, F[2]!] })).s, 200);
    assert.equal((await put(1, { [A]: [F[0]!, F[1]!], [B]: [F[2]!, F[3]!], [C]: [F[4]!, F[5]!] })).s, 200);
    await jump();

    // One a week unless the season says otherwise, however often the plan is saved.
    const second = await week();
    assert.deepEqual([second.season.week, second.plan.swaps], [2, { most: 1, made: 0, before: { [A]: [F[0], F[1]], [B]: [F[2], F[3]], [C]: [F[4], F[5]] } }]);
    const round: Sides = { [A]: [F[4]!, F[1]!], [B]: [F[0]!, F[3]!], [C]: [F[2]!, F[5]!] };
    assert.equal((await put(2, { [A]: [F[2]!, F[1]!], [B]: [F[0]!, F[3]!], [C]: [F[4]!, F[5]!] })).b.plan.swaps.made, 1);
    assert.deepEqual((await put(2, round)).b.problems.map((x: any) => [x.code, x.value]), [['too_many_swaps', '2 of 1']]);
    await edit('PATCH', `/seasons/${id}/settings`, { 'managerPlan.teamSwaps': 2 });
    assert.equal((await put(2, round)).b.plan.swaps.made, 2);
    const three = await put(2, { [A]: [F[4]!, F[2]!], [B]: [F[0]!, F[5]!], [C]: [F[1]!, F[3]!] });
    assert.deepEqual([three.s, three.b.error, three.b.problems.map((x: any) => x.code)], [400, 'bad_week_plan', ['too_many_swaps']]);
    assert.equal((await put(2, { [A]: [F[0]!, F[1]!], [B]: [F[2]!, F[3]!], [C]: [F[4]!, F[5]!] })).b.plan.swaps.made, 0, 'back before the lock costs nothing');
    assert.equal((await put(2, round)).b.plan.swaps.made, 2);

    // A fighter from a trade is placed for free, wherever the one who left was. No number of trades is too many.
    for (let i = 0; i < 5; i++) {
      const [a, b] = await Promise.all([ann, bob].map(async o => (await one(pool, 'select r.fighter_id id from roster_entries r where r.fantasy_team_id = $1 and r.released_at is null order by r.fighter_id limit 1', [o])).id as string)), t = await at((c, now) => offerTrade(c, ann, { to: bob, gives: [a!], gets: [b!] }, now));
      await at((c, now) => answerTrade(c, bob, t.id, 'accept', now));
    }
    const after = await week(), gaps = after.plan.teams.filter((t: any) => t.fighters.length < 2), free = after.plan.unplaced.fighters as string[];
    assert.ok(after.plan.swaps.made <= 2);
    if (free.length) assert.equal((await put(2, Object.fromEntries(gaps.map((t: any) => [t.team, [...t.fighters, ...free.splice(0, 2 - t.fighters.length)]])))).s, 200);
    await jump();

    // The week after counts from there. The computers kept to it too.
    const played = async (n: number) => new Map<string, Sides>((await many(pool, 'select fantasy_team_id id, played from week_plans where week = $1 and played is not null', [n])).map(r => [r.id, Object.fromEntries(Object.entries<any>(r.played.teams).map(([t, p]) => [t, p.fighters]))]));
    assert.equal((await week()).plan.swaps.made, 0);
    await jump();
    for (const n of [2, 3]) { const [x, y] = [await played(n - 1), await played(n)]; for (const [o, teams] of y) assert.ok(teamSwaps(x.get(o)!, teams) <= 2, `week ${n}`); }

    // The season's own number.
    await edit('PATCH', `/seasons/${id}/settings`, { 'managerPlan.teamSwaps': 0 });
    assert.equal((await week()).plan.swaps.most, 0);
    assert.ok(!('swaps' in ((await weekView(pool, bob, 1, new Date('2027-12-01T00:00:00Z'))).plan as any)), 'a locked week has none');
  } finally { await L.close(); }
});
