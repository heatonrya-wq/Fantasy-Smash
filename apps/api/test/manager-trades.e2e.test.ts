// Trades, claims, the fighters' deadline and undo in a manager season (docs/manager-mode.md, step M.4).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { answerTrade, freeThings, offerTrade, setClaims, tradesOf, undoTrade } from '../src/services/managerTrades.js';
import { ownerRecords } from '../src/services/managerSeason.js';
import { ownedBy, planOf, savePlan, teamsOf } from '../src/services/managerWeek.js';
import { league } from './league.js';

test('trades count from the right week, claims go by record, and undo puts everything back', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  const fails = (what: Promise<unknown>, code: string) => assert.rejects(what, (e: any) => { assert.equal(e.code, code); return true; });
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'melee', owners: 3, squads: 2, teamSize: 2, regularWeeks: 4, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select l.*, s.game_id, s.config, s.id sid from leagues l join seasons s on s.id = l.season_id where s.id = $1', [id]);
    const [ann, bob] = [(await L.join(l.id, 'ann', { teamName: 'ann', inviteCode: l.invite_code })).id, (await L.join(l.id, 'bob', { teamName: 'bob', inviteCode: l.invite_code })).id];
    for (const [t, who] of [[ann, 'ann'], [bob, 'bob']]) await ok('PUT', `/v1/fantasy-teams/${t}/auto-pick`, who, { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const cpu = (await one(pool, 'select id from fantasy_teams where league_id = $1 and computer', [l.id])).id;
    const clock = async () => (await one(pool, 'select test_now from seasons where id = $1', [id])).test_now as Date;
    const at = async <T>(f: (c: any, now: Date) => Promise<T>) => { const now = await clock(); return tx(pool, c => f(c, now)); };
    const offer = (who: string, x: any) => at((c, now) => offerTrade(c, who, x, now)), answer = (who: string, t: string, a: any) => at((c, now) => answerTrade(c, who, t, a, now));
    const has = async (who: string) => Object.values(await ownedBy(pool, who)).flat() as string[];
    const jump = async (to: string) => { while (!(await edit('POST', `/seasons/${id}/test/jump`, { to })).done && to !== 'next'); }; // a long jump goes in parts
    const total = async () => { const all = [...await has(ann), ...await has(bob), ...await has(cpu)]; assert.equal(new Set(all).size, all.length, 'nothing is owned twice'); return all.length; };
    const start = await total(), A = await ownedBy(pool, ann), B = await ownedBy(pool, bob), [a1, a2] = A.fighters as [string, string], [b1, b2] = B.fighters as [string, string];

    // What can be offered.
    await fails(offer(ann, { to: bob, gives: [a1], gets: [] }), 'uneven_trade');
    await fails(offer(ann, { to: bob, gives: [b1], gets: [b2] }), 'not_on_roster');
    await fails(offer(ann, { to: ann, gives: [a1], gets: [a2] }), 'bad_counterparty');
    await fails(offer(ann, { to: bob }), 'empty_trade');
    await fails(offer(ann, { to: bob, gives: [a1], gets: [b1], until: '2020-01-01' }), 'bad_until');

    // Agreed before the lock: this week. The other offer with the same fighter dies. Uneven numbers of items are fine.
    const [mine] = await teamsOf(pool, ann) as [string];
    await at((c, now) => savePlan(c, ann, 1, 0, { teams: { [mine]: { fighters: [a1, a2], items: A.items.slice(0, 2) } } }, now));
    const t1 = await offer(ann, { to: bob, gives: [a1, ...A.items.slice(0, 2)], gets: [b1] }), t2 = await offer(cpu, { to: ann, gives: [(await ownedBy(pool, cpu)).fighters[0]], gets: [a1] });
    await fails(answer(ann, t1.id, 'accept'), 'not_your_trade');
    await fails(answer(cpu, t1.id, 'accept'), 'not_found');
    assert.deepEqual((await tradesOf(pool, l.id, cpu, await clock())).map(t => t.id), [t2.id], 'an offer is known only to its two owners');
    assert.equal((await answer(bob, t1.id, 'accept')).fromWeek, 1);
    await fails(answer(ann, t2.id, 'accept'), 'not_pending');
    assert.ok((await tradesOf(pool, l.id, null, await clock())).some(t => t.id === t1.id && t.status === 'accepted'), 'an accepted trade is public');
    const p1 = (await planOf(pool, ann, 1)).plan.teams[mine]!;
    assert.deepEqual([p1.fighters, p1.items], [[a2], []], 'what was traded drops out of the plan');
    assert.equal(await total(), start);
    let steps = 0;
    while (!(await one(pool, 'select count(*)::int n from set_locked_settings l join sets s on s.id = l.set_id where s.season_id = $1', [id])).n) { assert.ok(steps++ < 6); await jump('next'); }

    // Agreed after the lock: the new owner has it at once, and it plays this week for the old one.
    const t3 = await offer(bob, { to: ann, gives: [b2], gets: [b1] });
    assert.equal((await answer(ann, t3.id, 'accept')).fromWeek, 2);
    assert.ok((await has(ann)).includes(b2) && (await has(bob)).includes(b1));

    // Claims: the same free item is wanted by two, and the worse record gets it.
    const free = await freeThings(pool, l), wanted = free.items[0]!, drops = [(await ownedBy(pool, ann)).items[0]!, (await ownedBy(pool, bob)).items.find(i => !A.items.includes(i))!]; // nothing from the first trade
    await fails(at((c, now) => setClaims(c, ann, [{ get: free.fighters[0], drop: drops[0] }], now)), 'claim_same_kind');
    await fails(at((c, now) => setClaims(c, ann, [{ get: drops[1], drop: drops[0] }], now)), 'not_a_free_agent');
    await at((c, now) => setClaims(c, ann, [{ get: wanted, drop: drops[0] }, { get: free.fighters[0], drop: a2 }], now));
    await at((c, now) => setClaims(c, bob, [{ get: wanted, drop: drops[1] }], now));
    await jump('week');
    const order = (await ownerRecords(pool, id, 1)).map(o => o.id), winner = order.indexOf(ann) > order.indexOf(bob) ? ann : bob;
    assert.ok((await has(winner)).includes(wanted));
    assert.ok((await has(ann)).includes(free.fighters[0]!) && !(await has(ann)).includes(a2));
    assert.equal(await total(), start);
    const lineups = async (week: number) => { const out = new Map<string, string>(); for (const r of await many(pool, `select h.seat hs, a.seat as2, l.home_fighters, l.away_fighters from set_locked_settings l join sets s on s.id = l.set_id join season_weeks w on w.id = s.week_id join cpu_teams h on h.id = s.home_team_id join cpu_teams a on a.id = s.away_team_id where s.season_id = $1 and w.week_number = $2`, [id, week])) { for (const f of r.home_fighters) out.set(f, r.hs); for (const f of r.away_fighters) out.set(f, r.as2); } return out; };
    const seat = async (t: string) => (await one(pool, 'select seat from fantasy_teams where id = $1', [t])).seat, w1 = await lineups(1);
    assert.deepEqual([w1.get(a1), w1.get(b1), w1.get(b2)], [await seat(bob), await seat(ann), await seat(bob)]);

    // Undo: back to before, unless something has moved on.
    const by = { id: null, now: await clock() };
    await fails(tx(pool, c => undoTrade(c, by, t1.id, by.now)), 'changed_hands');
    await tx(pool, c => undoTrade(c, by, t3.id, by.now));
    assert.ok((await has(ann)).includes(b1) && (await has(bob)).includes(b2));
    await fails(tx(pool, c => undoTrade(c, by, t3.id, by.now)), 'cannot_undo');

    // After the deadline (the end of week 2 here): items only.
    await jump('week');
    const w2 = await lineups(2);
    assert.deepEqual([w2.get(b1), w2.get(b2)], [await seat(ann), await seat(bob)]);
    while (+await clock() <= +(await one(pool, 'select ends_at from season_weeks where season_id = $1 and week_number = $2', [id, l.trade_deadline_week])).ends_at) await jump('next');
    // An admin can still take a fighter trade back. The fighters go back to their old owners' teams, in the places the others leave.
    await tx(pool, async c => undoTrade(c, by, t1.id, await clock()));
    assert.ok((await has(ann)).includes(a1) && (await has(bob)).includes(b1));
    assert.equal((await many(pool, `select 1 from league_messages where league_id = $1 and body like 'An admin undid the trade between %'`, [l.id])).length, 2);
    const now = [await ownedBy(pool, ann), await ownedBy(pool, bob)] as const, left = await freeThings(pool, l);
    await fails(offer(ann, { to: bob, gives: [now[0].fighters[0]], gets: [now[1].fighters[0]] }), 'fighters_locked');
    await fails(at((c, t) => setClaims(c, ann, [{ get: left.fighters[0], drop: now[0].fighters[0] }], t)), 'fighters_locked');
    const t4 = await offer(ann, { to: bob, gives: [], gets: [now[1].items[0]] });
    await answer(bob, t4.id, 'accept');
    assert.ok((await has(ann)).includes(now[1].items[0]!));
    assert.equal(await total(), start);
    await jump('week'); await jump('week');
    const last = await lineups(4);
    assert.deepEqual([last.size, last.get(a1), last.get(b1)], [12, await seat(ann), await seat(bob)]);
  } finally { await L.close(); }
});
