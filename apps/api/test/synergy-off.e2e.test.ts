// Synergy, the new-pair penalty and blind swaps are off by default, and seasons under way keep them (migration 040).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasChemistry } from '../src/domain/cpuLeague.js';
import { createSeason } from '../src/services/season.js';
import { setting } from '../src/services/settings.js';
import { freshDb } from './helpers.js';

test('a season that has started keeps synergy and blind swaps, a new one has neither', async () => {
  const db = await freshDb();
  try {
    const make = async (number: number, phase: string, config: object) => {
      const s = await createSeason(db.pool, { gameId: 'melee', number, name: `S${number}`, startsOn: '2027-01-06' });
      await db.pool.query('update seasons set phase = $2, config = (config - $4::text[]) || $3::jsonb where id = $1', [s.id, phase, config, ['chemistry', 'votes']]);
      return s.id;
    };
    const old = { halfAtSets: 4, fullAtSets: 8, penaltySets: 4 };
    const ids = [await make(1, 'regular', { chemistry: old }), await make(2, 'complete', {}), await make(3, 'playoffs', { chemistry: { ...old, fullHandicap: 1 }, votes: { blindSwap: false, bans: 2 } }), await make(4, 'drafting', { chemistry: old }), await make(5, 'setup', {})];
    await db.pool.query(readFileSync(new URL('../../../db/migrations/040_synergy_off.sql', import.meta.url), 'utf8'));
    const [a, b, c, d, e] = await Promise.all(ids.map(async id => (await db.pool.query('select config from seasons where id = $1', [id])).rows[0].config));
    const usual = { penaltyLevels: 1, halfHandicap: 0.125, fullHandicap: 0.25, fullLevels: 0 };
    assert.deepEqual(a.chemistry, { ...old, ...usual });
    assert.deepEqual([a, b, c, d, e].map(x => [hasChemistry(x.chemistry), setting(x, 'votes.blindSwap')]), [[true, true], [true, true], [true, false], [false, false], [false, false]]);
    assert.deepEqual([c.chemistry.fullHandicap, c.votes], [1, { blindSwap: false, bans: 2 }], 'what a season had saved stays');
    assert.deepEqual(b.chemistry, { ...old, ...usual }, 'also when it had saved nothing');
  } finally { await db.drop(); }
});
