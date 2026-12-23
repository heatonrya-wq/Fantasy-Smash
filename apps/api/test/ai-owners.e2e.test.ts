// AI owners in a real manager season: characters, memory, offers, the floor and a Claude seat (docs/ai-owners.md, step M.10).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { CHARACTERS } from '../src/domain/aiCharacters.js';
import { memoriesOf, mindOf } from '../src/services/aiOwners.js';
import { offerTrade } from '../src/services/managerTrades.js';
import { ownedBy } from '../src/services/managerWeek.js';
import { league } from './league.js';

test('computers play characters, remember what happened, and a Claude seat runs with an admin’s key', { timeout: 420_000 }, async () => {
  const L = await league(), { db, edit, ok, call } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'melee', owners: 6, squads: 2, teamSize: 2, regularWeeks: 4, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]), ann = (await ok('POST', `/v1/leagues/${l.id}/join`, 'ann', { teamName: 'ann', inviteCode: l.invite_code })).id;
    await ok('PUT', `/v1/fantasy-teams/${ann}/auto-pick`, 'ann', { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const seats = await many(pool, 'select a.*, t.name from ai_owners a join fantasy_teams t on t.id = a.fantasy_team_id where a.league_id = $1 order by t.seat', [l.id]);
    assert.deepEqual([seats.length, new Set(seats.map(s => s.character)).size], [5, 5]);
    for (const s of seats) assert.equal(s.name, CHARACTERS.find(c => c.slug === s.character)!.name);

    // One seat goes to a Claude session.
    const claude = seats[0]!.fantasy_team_id, K = async () => { const { key } = await edit('POST', `/ai-owners/${claude}/keys`, {}); return { authorization: `Bearer ${key}` }; };
    assert.equal((await call('POST', `/admin/ai-owners/${claude}/keys`, 'boss', {})).s, 404, 'not before it is a Claude seat');
    await edit('PUT', `/ai-owners/${claude}`, { kind: 'claude' });
    assert.equal((await call('PUT', `/admin/ai-owners/${claude}`, 'boss', { character: seats[1]!.character })).b.error, 'season_started');
    const old = await K(), key = await K(), mine = (method: string, url: string, b?: any) => call(method, `/v1/manager${url}`, null, b, key);
    assert.equal((await call('GET', '/v1/manager/week', null, undefined, old)).s, 401);
    let w = (await mine('GET', '/week')).b;
    assert.deepEqual([w.character.name, w.memory.notebook, w.memory.recent], [seats[0]!.name, { text: '', version: 0 }, []]);
    w = (await mine('PUT', '/week', { week: 1, notebook: { version: 0, text: 'Ann drafts well.' } })).b;
    assert.deepEqual([w.saved, w.memory.notebook], [true, { text: 'Ann drafts well.', version: 1 }]);
    const anns = await ok('GET', `/v1/manager/week?owner=${ann}`, 'ann');
    assert.ok(!('memory' in anns) && !JSON.stringify(anns).includes('drafts well') && anns.owners.find((o: any) => o.owner === claude).character.about);
    assert.equal((await call('PUT', `/v1/manager/week?owner=${ann}`, 'ann', { week: 1, notebook: { version: 0, text: 'x' } })).s, 400);

    // The floor: neither kind gives something for nothing, and a person may.
    const now = (await one(pool, 'select test_now from seasons where id = $1', [id])).test_now as Date, give = async (from: string, to: string) => offerTrade(pool, from, { to, gives: (await ownedBy(pool, from)).items.slice(0, 1), gets: [] }, now);
    for (const s of seats.slice(0, 2)) await assert.rejects(tx(pool, () => give(s.fantasy_team_id, ann)), (e: any) => e.code === 'too_uneven');
    const gift = await ok('POST', `/v1/manager/trades?owner=${ann}`, 'ann', { to: seats[1]!.fantasy_team_id, gives: anns.yours.items.slice(0, 1).map((i: any) => i.id), gets: [] });
    assert.equal(gift.status, 'accepted');

    // To the end, and every memory is something that happened and that the owner could see then.
    for (let i = 0; !(await edit('POST', `/seasons/${id}/test/jump`, { to: 'end' })).done; i++) assert.ok(i < 60);
    const end = (await one(pool, 'select test_now from seasons where id = $1', [id])).test_now as Date, mind = await mindOf(pool, seats[1]!.fantasy_team_id, end), trades = await many(pool, 'select * from manager_trades where league_id = $1', [l.id]);
    assert.ok(mind!.feelings.size > 0 && trades.some(t => t.from_id !== ann), 'they made offers of their own');
    for (const s of seats) {
      const all = await memoriesOf(pool, s.fantasy_team_id, end), seat = (await one(pool, 'select seat from fantasy_teams where id = $1', [s.fantasy_team_id])).seat;
      const { n } = await one(pool, `select count(*)::int n from sets x join cpu_teams h on h.id = x.home_team_id join cpu_teams a on a.id = x.away_team_id where x.season_id = $1 and x.status = 'complete' and h.seat <> a.seat and $2 in (h.seat, a.seat)`, [id, seat]);
      assert.equal(all.filter(m => ['won', 'lost'].includes(m.kind)).length, n);
      for (const m of all) if (m.data.trade) { const t = trades.find(x => x.id === m.data.trade)!; assert.ok([t.from_id, t.to_id].includes(s.fantasy_team_id) || ['accepted', 'undone'].includes(t.status), 'nobody hears of others’ offers'); }
      assert.deepEqual((await memoriesOf(pool, s.fantasy_team_id, now)).filter(m => m.at > now), []);
    }
    const page = (await mine('GET', `/memory?about=${ann}`)).b;
    assert.ok(page.length && page.every((m: any) => m.about === ann && !('deed' in m)));
    assert.equal((await call('GET', `/v1/manager/memory?owner=${ann}`, 'ann')).s, 404);
  } finally { await L.close(); }
});
