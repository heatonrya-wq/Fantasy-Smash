// A newly picked trait stays hidden from everyone but its owner until a match has shown it. One test for each way it could get out, on
// made-up rows. The query that says what no match has shown runs in manager-spirits.e2e.test.ts.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Db } from '../src/db.js';
import { SPIRITS, traitName } from '../src/domain/spirits.js';
import { offerTrade } from '../src/services/managerTrades.js';
import { secretsOf } from '../src/services/managerWeek.js';
import { DEFAULT_CONFIG } from '../src/services/season.js';
import { copyCards } from '../src/services/spirits.js';

const usable = [...SPIRITS.values()].filter(s => s.offered && typeof s.needs !== 'number'), [seen, fresh, early] = usable.filter(s => s.role === 'primary').map(s => s.id) as [number, number, number], [played, coming] = usable.filter(s => s.role === 'support').map(s => s.id) as [number, number];
const now = new Date('2027-01-05T12:00:00Z'), config = { ...DEFAULT_CONFIG, manager: true, managerSize: 1 };
const copies = [{ id: 'ann-old', owner: 'ann', spirit: seen, xp: 500 }, { id: 'ann-new', owner: 'ann', spirit: fresh, xp: 0 }, { id: 'bob-new', owner: 'bob', spirit: early, xp: 0 }];

/** A database that knows only these rows, by what a query asks for. The first that fits answers, and anything else is empty. */
function rows(more: Array<[RegExp, (p: any[]) => object[]]> = []) {
  const asked: string[] = [], known: typeof more = [...more,
    [/c\.id::text not in/, () => [{ id: 'ann-new' }, { id: 'bob-new' }]],
    [/c\.fantasy_team_id owner/, () => copies],
    [/select id, spirit from spirit_copies/, ([o]) => copies.filter(c => c.owner === o)],
    [/l\.id league from fantasy_teams/, () => [{ id: 's', game_id: 'ultimate', config, league: 'l' }]],
    [/for update of l/, () => [{ id: 'l', sid: 's', status: 'active', config, game_id: 'ultimate', season_weeks: 4 }]],
    [/select id from fantasy_teams where id::text/, ([o]) => [{ id: o }]],
    [/select \* from fantasy_teams where id/, ([o]) => [{ id: o, league_id: 'l' }]],
    [/select league_id from fantasy_teams/, () => [{ league_id: 'l' }]],
    [/select regular_weeks, phase from seasons/, () => [{ regular_weeks: 4, phase: 'setup' }]],
    [/insert into manager_trades/, () => [{ id: 't', status: 'offered' }]]];
  const db = { query: async (sql: string, p: any[] = []) => { asked.push(sql); const r = known.find(([k]) => k.test(sql))?.[1](p) ?? []; return { rows: r, rowCount: r.length }; } };
  return { db: db as unknown as Db, asked };
}

test('the owners’ list of the website and the API: only the reader’s own new traits, marked', async () => {
  const seenBy = async (reader: string) => Object.fromEntries([...await copyCards(rows().db, 'l', reader)].map(([o, list]) => [o, list.map(c => [c.id, c.unseen])]));
  assert.deepEqual(await seenBy('ann'), { ann: [['ann-old', undefined], ['ann-new', true]] });
  assert.deepEqual(await seenBy('bob'), { ann: [['ann-old', undefined]], bob: [['bob-new', true]] });
});

test('trades: a new trait can’t be offered, and asking for one tells nothing', async () => {
  const offer = async (gives: string[], gets: string[]) => { const r = rows(); return offerTrade(r.db, 'ann', { to: 'bob', gives, gets }, now).then(() => 'sent', e => { assert.ok(!r.asked.some(q => /insert/.test(q))); return `${e.status} ${e.code}`; }); };
  assert.equal(await offer(['ann-old'], []), 'sent');
  assert.equal(await offer(['ann-new'], []), '409 not_shown_yet');
  assert.equal(await offer([], ['bob-new']), await offer([], ['no-such-thing']));
  assert.equal(await offer(['ann-new'], ['bob-new']), '400 not_on_roster', 'nor does asking along with a new one of one’s own');
});

test('AI owners’ talk: new traits are secret, also when next week’s plan no longer has them', async () => {
  const locked = { teams: { A: { fighters: ['f1'] }, B: { fighters: ['f2'] } }, traits: [{ fighter: 'f1', main: 'ann-old', extras: [played] }, { fighter: 'f2', main: 'ann-new', extras: [coming] }] };
  const { db } = rows([[/order by c\.squad/, () => [{ id: 'A' }, { id: 'B' }]], [/from week_plans p where/, () => [{ played: locked, shown: ['A'] }]], [/from seasons s join leagues/, () => [{ id: 's', config, game_id: 'ultimate' }]]]);
  assert.deepEqual((await secretsOf(db, 'ann', now)).spirits.map(traitName).sort(), [...new Set([fresh, coming])].flatMap(x => (x === fresh ? [traitName(x), traitName(x)] : [traitName(x)])).sort());
});
