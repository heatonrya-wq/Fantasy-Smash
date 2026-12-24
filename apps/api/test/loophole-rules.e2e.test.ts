// Rules against gaming a manager season (docs/loopholes.md, Decided): who joins, two home stages in play, no trades once out of the
// playoffs, and an admin's undo when something has moved on.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { TOGETHER } from '../src/domain/teamSize.js';
import { ownersOut } from '../src/services/managerSeason.js';
import { answerTrade, dropClaims, freeThings, offerTrade, setClaims, tradesForAdmin, undoTrade } from '../src/services/managerTrades.js';
import { ownedBy, planOf, savePlan, teamsOf } from '../src/services/managerWeek.js';
import { league } from './league.js';

TOGETHER.set('melee', 3); // so a team has a home to leave out and one to ban

const base = { mode: 'manager', name: 'M', gameId: 'melee', regularWeeks: 4, startsOn: '2027-09-01', test: true };

test('an admin lets people into a manager season', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, ok, call, refuse } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { ...base, owners: 3, squads: 2, teamSize: 2 }), l = await one(pool, 'select * from leagues where season_id = $1', [id]);
    const ask = (who: string, inviteCode = l.invite_code) => call('POST', '/v1/leagues/join-by-code', who, { teamName: `${who}s`, inviteCode }), seats = () => many(pool, 'select u.handle, t.name from fantasy_teams t join users u on u.id = t.user_id where t.league_id = $1 order by t.seat', [l.id]);
    const asks = async () => (await edit('GET', `/leagues/${l.id}`)).asks as Array<{ id: string; handle: string; teamName: string }>, inbox = async (who: string) => (await ok('GET', '/v1/me/notifications', who)).map((n: any) => [n.kind, n.data.body]);

    assert.deepEqual((await ask('ann')).b, { waiting: true, league_id: l.id, league: l.name });
    assert.deepEqual(await seats(), [], 'asking gives no seat');
    assert.deepEqual((await ok('GET', '/v1/me', 'ann')).asking, [{ league: l.name, team: 'anns' }]);
    assert.equal((await ask('ann')).b.error, 'already_asked');
    assert.deepEqual((await inbox('boss'))[0], ['join_ask', 'wants to join as anns.']);
    await ask('bob');
    const [a, b] = await asks();
    assert.deepEqual([a!.handle, a!.teamName, b!.handle], ['ann', 'anns', 'bob']);
    assert.equal((await call('POST', `/admin/league-asks/${a!.id}`, 'bob', { letIn: true })).b.error, 'admin_only');
    await edit('POST', `/league-asks/${a!.id}`, { letIn: true });
    await edit('POST', `/league-asks/${b!.id}`, { letIn: false });
    assert.deepEqual([await seats(), await asks()], [[{ handle: 'ann', name: 'anns' }], []]);
    assert.deepEqual([(await inbox('ann'))[0], (await inbox('bob'))[0]], [['join_answer', 'You’re in.'], ['join_answer', 'An admin didn’t let you in.']]);
    assert.deepEqual([(await ask('bob')).b.error, (await ask('ann')).b.error], ['not_let_in', 'conflict']);
    await refuse('POST', `/league-asks/${a!.id}`, { letIn: true }, 'ask_settled');

    // An admin needs nobody's word, and can add someone who was turned down.
    assert.equal((await ask('boss')).b.name, 'bosss');
    await edit('POST', `/leagues/${l.id}/teams`, { name: 'Bobs', owner: 'bob' });
    assert.deepEqual((await seats()).map(s => s.handle), ['ann', 'boss', 'bob']);
    assert.equal((await ask('dan')).b.error, 'league_full');
    // Whoever leaves asks again.
    const mine = (await ok('GET', '/v1/me', 'ann')).teams[0].id;
    await ok('DELETE', `/v1/leagues/${l.id}/teams/${mine}`, 'ann');
    assert.equal((await ask('ann')).b.waiting, true);
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    assert.deepEqual((await ok('GET', '/v1/me', 'ann')).asking, [], 'too late once the draft starts');
  } finally { await L.close(); }
});

test('two home stages stay in play, owners who are out can’t trade, and undo says what is in its way', { timeout: 480_000 }, async () => {
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  const fails = (what: Promise<unknown>, code: string, says?: RegExp) => assert.rejects(what, (e: any) => { assert.equal(e.code, code); if (says) assert.match(e.message, says); return true; });
  try {
    const { id } = await edit('POST', '/seasons/new', { ...base, owners: 4, squads: 2, teamSize: 3 }), l = await one(pool, 'select l.*, s.game_id, s.config, s.id sid from leagues l join seasons s on s.id = l.season_id where s.id = $1', [id]);
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const owners = (await many(pool, 'select id from fantasy_teams where league_id = $1 order by seat', [l.id])).map(t => t.id as string), [ann, bob, cat] = owners as [string, string, string];
    const at = async <T>(f: (c: any, now: Date) => Promise<T>) => { const now = (await one(pool, 'select test_now from seasons where id = $1', [id])).test_now as Date; return tx(pool, c => f(c, now)); };
    const trade = async (from: string, to: string, gives: string[], gets: string[]) => { const t = await at((c, now) => offerTrade(c, from, { to, gives, gets }, now)); await at((c, now) => answerTrade(c, to, t.id, 'accept', now)); return t.id as string; }, undo = (t: string) => at((c, now) => undoTrade(c, { id: null, now }, t, now));
    const jump = async (to: string) => { while (!(await edit('POST', `/seasons/${id}/test/jump`, { to })).done && to !== 'next'); };
    // Nobody here is a computer with its own ideas: their plans and answers would be in the way.
    await pool.query('delete from ai_lines where league_id = $1', [l.id]); await pool.query('delete from ai_owners where league_id = $1', [l.id]); await pool.query('update fantasy_teams set computer = false where league_id = $1', [l.id]);

    // One home can stay out of three, not two.
    const [team] = await teamsOf(pool, ann) as [string], F = (await ownedBy(pool, ann)).fighters.slice(0, 3);
    await fails(at((c, now) => savePlan(c, ann, 1, 0, { teams: { [team]: { fighters: F, homesOut: F.slice(0, 2) } } }, now)), 'needs_a_home');
    await at((c, now) => savePlan(c, ann, 1, 0, { teams: { [team]: { fighters: F, homesOut: F.slice(0, 1) } } }, now));

    // Traded on: the newest goes back first. Given up in a claim: it can't.
    const thing = async (who: string, n = 0) => (await ownedBy(pool, who)).items[n]!, x = await thing(ann), y = await thing(bob);
    const t1 = await trade(ann, bob, [x], [y]);
    await jump('next');
    const t2 = await trade(bob, cat, [x], [await thing(cat)]);
    await fails(undo(t1), 'changed_hands', / was traded again after this\. Undo the later trade first$/);
    assert.deepEqual((await tradesForAdmin(pool, l.id)).map(t => [t.id, !!t.stop]), [[t2, false], [t1, true]]);
    await undo(t2); await undo(t1);
    assert.ok((await ownedBy(pool, ann)).items.includes(x) && (await ownedBy(pool, bob)).items.includes(y));
    const u = await thing(ann, 1), t3 = await trade(ann, bob, [u], []), free = await freeThings(pool, l);
    await at((c, now) => setClaims(c, bob, [{ get: free.items[0], drop: u }], now));
    await jump('week');
    await fails(undo(t3), 'changed_hands', / was given up in a claim after this/);
    assert.deepEqual([(await planOf(pool, ann, 2)).plan.teams[team]!.homesOut], [F.slice(0, 1)], 'last week carries on');

    // Into the playoffs until somebody is out.
    const t4 = await trade(ann, bob, [await thing(ann)], []), t5 = await trade(bob, cat, [await thing(bob, 1)], []);
    let out = new Set<string>();
    for (let i = 0; !out.size; i++) { assert.ok(i < 12); await jump('week'); out = await ownersOut(pool, id); }
    while ((await one(pool, 'select phase from seasons where id = $1', [id])).phase === 'regular') await jump('week');
    out = await ownersOut(pool, id);
    const inBracket = (await many(pool, `select distinct t.id from playoff_bracket_slots b join cpu_teams c on c.id = b.cpu_team_id join fantasy_teams t on t.league_id = $2 and t.seat = c.seat where b.season_id = $1 and b.round = 0`, [id, l.id])).map(t => t.id as string);
    const alive = owners.filter(o => !out.has(o)).sort();
    // With every owner in the bracket, nobody was out until a round had been played.
    if ((await many(pool, `select 1 from sets where season_id = $1 and kind = 'playoff' and status = 'complete' limit 1`, [id])).length) assert.ok(alive.every(o => inBracket.includes(o)));
    else assert.deepEqual(alive, inBracket.sort(), 'before the first round, whoever has a team in the bracket is in');
    if (alive.length > 1) await trade(alive[0]!, alive[1]!, [await thing(alive[0]!)], []);
    while ((await ownersOut(pool, id)).size < 2) await jump('week');
    out = await ownersOut(pool, id);
    const gone = [...out][0]!, still = owners.find(o => !out.has(o))!, gift = await thing(gone);
    await fails(at((c, now) => offerTrade(c, gone, { to: still, gives: [gift], gets: [] }, now)), 'out_of_playoffs');
    await fails(at((c, now) => offerTrade(c, still, { to: gone, gives: [], gets: [gift] }, now)), 'out_of_playoffs');
    // No claims either, unless an admin makes them. What was waiting from before is cancelled, an admin's stays.
    const want = async (n: number) => [{ get: (await freeThings(pool, l)).items[n]!, drop: gift }];
    await fails(at(async (c, now) => setClaims(c, gone, await want(0), now)), 'out_of_playoffs');
    await at(async (c, now) => setClaims(c, gone, await want(0), now, true));
    await pool.query(`insert into manager_claims (league_id, fantasy_team_id, position, get_id, drop_id, created_at) values ($1,$2,1,$3,$4,now())`, [l.id, gone, (await want(1))[0]!.get, gift]);
    await at((c, now) => dropClaims(c, id, now));
    assert.deepEqual((await many(pool, `select status, by_admin from manager_claims where fantasy_team_id = $1 and status in ('pending', 'cancelled') order by position`, [gone])).map(c => [c.status, c.by_admin]), [['pending', true], ['cancelled', false]]);
    if ((await one(pool, 'select status from leagues where id = $1', [l.id])).status === 'playoffs' || (await one(pool, 'select status from leagues where id = $1', [l.id])).status === 'active') for (const t of [t5, t4]) if (!(await tradesForAdmin(pool, l.id)).find(x => x.id === t)!.stop) await undo(t);

    // Every match, with bans drawn for whoever chose none, was on one of at least two stages for each host. One its host protects can't be banned, so all three can stay.
    const pools = (await many(pool, `select l.stage_pool from set_locked_settings l join sets s on s.id = l.set_id where s.season_id = $1`, [id])).flatMap(r => Object.values<string[]>(r.stage_pool.games).map(g => g.length));
    assert.ok(pools.length > 20 && Math.min(...pools) === 2 && Math.max(...pools) <= 3, `${Math.min(...pools)} to ${Math.max(...pools)}`);
  } finally { await L.close(); }
});
