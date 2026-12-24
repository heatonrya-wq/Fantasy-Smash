// Seasons from before the bundles keep the extra traits they had (migration 048). One whose draft hasn't begun gets today's.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { many, one } from '../src/db.js';
import { BEFORE, BUNDLES } from '../src/domain/spirits.js';
import { ON } from '../src/domain/traitPoints.js';
import { spiritList } from '../src/services/spirits.js';
import { league } from './league.js';

test('a season whose draft has begun keeps its old traits, one before its draft gets the bundles', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, ok } = L, pool = db.pool;
  try {
    const begin = async (name: string) => {
      const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name, gameId: 'ultimate', owners: 2, squads: 2, teamSize: 2, regularWeeks: 4, startsOn: '2027-09-01', test: true });
      const l = await one(pool, 'select * from leagues where season_id = $1', [id]);
      for (const who of ['ann', 'bob']) { // asks to join, and the admin lets them in
        await ok('POST', `/v1/leagues/${l.id}/join`, who, { teamName: who, inviteCode: l.invite_code });
        await edit('POST', `/leagues/${l.id}/teams`, { name: who, owner: who });
      }
      const owners = (await many(pool, 'select id from fantasy_teams where league_id = $1 order by seat', [l.id])).map(t => t.id as string);
      return { id, league: l.id as string, owners };
    };
    const running = await begin('Running'), waiting = await begin('Waiting');
    for (const [i, who] of ['ann', 'bob'].entries()) await ok('PUT', `/v1/fantasy-teams/${running.owners[i]}/auto-pick`, who, { on: true });
    await ok('POST', `/v1/leagues/${running.league}/draft/start`, 'boss');
    await pool.query(readFileSync(new URL('../../../db/migrations/048_old_traits.sql', import.meta.url), 'utf8'));
    await pool.query(`update seasons set config = config - 'traitPoints' where id = $1`, [running.id]); // a season from then has no prices or list of its own
    const old = async (id: string) => (await one(pool, `select config ? 'oldTraits' v from seasons where id = $1`, [id])).v;
    assert.deepEqual([await old(running.id), await old(waiting.id)], [true, false]);
    const extras = async (owner: string) => new Set((await spiritList(pool, owner)).extra.map(x => x.id));
    const before = await extras(running.owners[0]!), after = await extras(waiting.owners[0]!);
    assert.deepEqual([[...BUNDLES.keys()].some(id => before.has(id)), [...BUNDLES.keys()].every(id => after.has(id) === ON.has(id))], [false, true]);
    assert.ok([...BEFORE].some(id => before.has(id)));
    assert.ok(![...BEFORE].some(id => after.has(id)));
  } finally { await L.close(); }
});
