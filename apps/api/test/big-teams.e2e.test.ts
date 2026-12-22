// Teams bigger than one game takes: equal turns over a season, and games with four a side.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { TOGETHER } from '../src/domain/teamSize.js';
import { league } from './league.js';

test('five take equal turns two at a time, and four play together', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, refuse } = L, had = [...TOGETHER];
  const season = async (name: string, teamSize: number, more: object = {}) => {
    const { id } = await edit('POST', '/seasons/new', { name, gameId: 'melee', teams: 4, teamSize, regularWeeks: 5, test: true, ...more });
    return id as string;
  };
  const playOut = async (id: string) => {
    for (let i = 0; i < 400; i++) if ((await edit('POST', `/seasons/${id}/test/jump`, { to: 'end' })).done) break;
    assert.equal((await one(db.pool, 'select phase from seasons where id = $1', [id])).phase, 'complete');
    return many(db.pool, `select s.id "set", s.kind, g.game_number n, p.cpu_team_id team, p.fighter_id fighter from sets s join match_games g on g.set_id = s.id
      join game_participants p on p.game_id = g.id where s.season_id = $1`, [id]);
  };
  const count = <T>(list: T[], key: (x: T) => string) => { const n: Record<string, number> = {}; for (const x of list) n[key(x)] = (n[key(x)] ?? 0) + 1; return Object.values(n); };
  try {
    TOGETHER.clear();
    const pairs = await playOut(await season('Fives', 5));
    assert.ok(count(pairs, r => `${r.set} ${r.n} ${r.team}`).every(n => n === 2));
    const regular = pairs.filter(r => r.kind === 'regular'), turns = count(regular, r => r.fighter);
    assert.equal(turns.length, 20);
    assert.equal(new Set(turns).size, 1, `every fighter plays as many games: ${turns}`);
    for (const set of new Set(regular.map(r => r.set))) assert.equal(new Set(regular.filter(r => r.set === set).map(r => r.fighter)).size, 10, 'all ten play in every match');

    // A season made before the game could have four a side goes on as it was, until an admin changes it.
    const before = await season('Before', 3), at = async (id: string) => (await edit('GET', `/seasons/${id}/tools`)).settings.find((s: any) => s.key === 'lineup.together')?.value;
    assert.equal(await at(before), undefined, 'not offered yet');
    TOGETHER.set('melee', 4);
    assert.equal(await at(before), false);
    await edit('PATCH', `/seasons/${before}/settings`, { 'lineup.together': true });
    assert.equal(await at(before), true);
    const together = await playOut(await season('Fours', 4));
    assert.ok(count(together, r => `${r.set} ${r.n} ${r.team}`).every(n => n === 4), 'the whole team plays every game');
    // Nobody has to wait for a turn, so a match ends when it is won.
    const scores = await many(db.pool, `select greatest(home_games_won, away_games_won) most, home_games_won + away_games_won total from sets where season_id = (select id from seasons where name = 'Fours') and kind = 'regular'`);
    assert.ok(scores.some(s => s.total === 2) && scores.every(s => s.most === 2));

    const six = await season('Sixes', 6);
    assert.equal(await at(six), true, 'new seasons start with it');
    await refuse('PATCH', `/seasons/${six}/rules`, { bestOfRegular: 1 }, 'match_too_short');
    const sixes = (await playOut(six)).filter(r => r.kind === 'regular');
    assert.ok(count(sixes, r => `${r.set} ${r.n} ${r.team}`).every(n => n === 4));
    assert.equal(new Set(count(sixes, r => r.fighter)).size, 1);
  } finally { TOGETHER.clear(); for (const [g, n] of had) TOGETHER.set(g, n); await L.close(); }
});
