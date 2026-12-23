import test from 'node:test';
import assert from 'node:assert/strict';
import { league } from './league.js';
import { many, one, tx } from '../src/db.js';
import { lockSettings } from '../src/services/matches.js';

test('one match can have its own levels, handicaps and no chemistry', { timeout: 150000 }, async () => {
  const L = await league();
  try {
    const { edit, refuse, db: { pool }, season } = L;
    const [first, second] = await many(pool, 'select * from sets where season_id = $1 order by scheduled_at', [season.id]), v = await L.view();
    const of = (team: string) => v.fighters.filter((f: any) => f.teamId === team), [own, partner] = of(first.home_team_id), [guest] = of(first.away_team_id);
    for (const [o, code] of [[{ fighters: { [first.id]: { level: 3 } } }, 'bad_rule'], [{ fighters: { [own.id]: { level: 99 } } }, 'bad_level'], [{ fighters: { [own.id]: { handicap: 5.01 } } }, 'bad_rule'],
      [{ fighters: [] }, 'bad_rule'], [{ chemistry: 'no' }, 'bad_rule'], [{ baseHandicap: 10 }, 'bad_rule']] as const) await refuse('PATCH', `/sets/${first.id}`, { overrides: o }, code);

    await edit('PATCH', `/cpu-teams/${first.home_team_id}`, { chemistryMatches: 8 });
    await edit('PATCH', `/sets/${first.id}`, { overrides: { baseHandicap: 4, homeHandicap: 1, chemistry: false, fighters: { [own.id]: { level: 3, handicap: 7.5 }, [guest.id]: {} } } });
    assert.deepEqual((await one(pool, 'select overrides from sets where id = $1', [first.id])).overrides, { baseHandicap: 4, homeHandicap: 1, chemistry: false, fighters: { [own.id]: { level: 3, handicap: 7.5 } } });
    const locked = await tx(pool, c => lockSettings(c, first.id, L.at())), mods = locked.fighter_mods;
    assert.deepEqual(mods[own.id], { level: own.level, effectiveLevel: 3, handicap: 7.5, chemistry: 'neutral' });
    assert.deepEqual(mods[partner.id], { level: partner.level, effectiveLevel: partner.level, handicap: 4, chemistry: 'neutral' });
    assert.equal(locked.home_handicap, 1);

    // The next match follows the season again.
    const other = await tx(pool, c => lockSettings(c, second.id, L.at()));
    assert.ok(Object.values<any>(other.fighter_mods).every(m => m.handicap === 5));
  } finally { await L.close(); }
});
