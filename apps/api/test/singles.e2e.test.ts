// Seasons without teams: every fighter competes alone, one against one.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { entryColor, shortNames, SINGLES_GAMES } from '../src/domain/singles.js';
import { gameLines, nightLines, pregameLines } from '../src/services/storylines.js';
import { league } from './league.js';

test('every fighter gets their own short name and color', () => {
  const names = ['Mario', 'Dr. Mario', 'Marth', 'Mii Brawler', 'Mii Gunner', 'Mii Swordfighter', 'Mr. Game & Watch', 'R.O.B.', 'Pokémon Trainer', 'Marina', 'Marin', 'Marie', 'Maria'], short = shortNames(names);
  assert.equal(new Set(short).size, names.length);
  for (const s of short) assert.match(s, /^[A-Z0-9]{2,4}$/);
  assert.equal(new Set(Array.from({ length: 96 }, (_, i) => entryColor(i))).size, 96);
  for (let i = 0; i < 96; i++) assert.match(entryColor(i), /^#[0-9a-f]{6}$/);
});

test('a season without teams, from the form to the champion', { timeout: 300_000 }, async () => {
  const L = await league(), { db, edit, refuse, ok } = L, pool = db.pool, base = { startsOn: '2027-09-01', teamSize: 1 };
  const had = [...SINGLES_GAMES];
  try {
    SINGLES_GAMES.clear();
    await refuse('POST', '/seasons/new', { ...base, name: 'Early', gameId: 'melee', teams: 26 }, 'singles_not_ready');
    for (const g of ['melee', 'ssb64', 'ultimate']) SINGLES_GAMES.add(g);
    const shapes = await edit('GET', '/seasons/shapes');
    assert.deepEqual([shapes.games.melee.singles, shapes.games.brawl.singles, shapes.limits.singles, shapes.limits.size], [true, false, [12, 96], [2, 6]]);
    await refuse('POST', '/seasons/new', { ...base, name: 'Few', gameId: 'melee', teams: 11 }, 'bad_fighter_count');

    // Every game's whole cast fits, whatever stages and items it has.
    for (const [gameId, teams] of [['melee', 26], ['ssb64', 12], ['ultimate', 96]] as const) {
      const { id } = await edit('POST', '/seasons/new', { ...base, name: gameId, gameId, teams, regularWeeks: 2, test: true });
      const rows = await many(pool, `select t.name, t.short_name s, c.name "of", (select count(*)::int from home_stage_pool_entries p where p.cpu_team_id = t.id) stages from cpu_teams t
        join cpu_team_memberships m on m.cpu_team_id = t.id join fighters f on f.id = m.fighter_id join characters c on c.id = f.character_id where t.season_id = $1`, [id]);
      assert.deepEqual([rows.length, new Set(rows.map(r => r.s)).size], [teams, teams], gameId);
      assert.ok(rows.every(r => r.name === r.of && r.stages === 1), gameId);
    }

    const { id } = await edit('POST', '/seasons/new', { ...base, name: 'Solo', gameId: 'melee', teams: 12, characterIds: shapes.games.melee.characters.slice(0, 12).map((c: any) => c.id), regularWeeks: 2, test: true }), T = `/seasons/${id}`;
    const v = await edit('GET', `${T}/editor`), [a, b] = v.fighters, tools = await edit('GET', `${T}/tools`);
    assert.ok(!tools.settings.some((s: any) => /chemistry|lineup|blindSwap|votes.trades/.test(s.key)));
    assert.ok(tools.settings.some((s: any) => s.key === 'votes.rivals'));
    const swap = { pairs: { [a.teamId]: [b.id], [b.teamId]: [a.id] } }, named = async () => (await one(pool, 'select name from cpu_teams where id = $1', [a.teamId])).name;
    await edit('PATCH', `${T}/teams`, swap);
    assert.equal(await named(), b.name, 'before the season, two fighters can trade places');
    await edit('PATCH', `${T}/teams`, { pairs: { [a.teamId]: [a.id], [b.teamId]: [b.id] } });
    await edit('PATCH', `/fighters/${a.id}`, { nickname: 'Champ' });
    assert.equal(await named(), 'Champ');
    await edit('POST', `/changes/${(await edit('GET', `${T}/changes`))[0].id}/undo`);
    assert.equal(await named(), a.name);

    for (let i = 0; i < 300; i++) if ((await edit('POST', `${T}/test/jump`, { to: 'end' })).done) break;
    assert.equal((await one(pool, 'select phase from seasons where id = $1', [id])).phase, 'complete');
    const games = await many(pool, `select g.id, count(p.*)::int n, bool_or(l.last_standing) last, sum(l.ko_assists + l.team_kills)::int partner from match_games g join sets s on s.id = g.set_id
      join game_participants p on p.game_id = g.id join game_stat_lines l on l.game_id = g.id and l.fighter_id = p.fighter_id where s.season_id = $1 group by g.id`, [id]);
    assert.ok(games.length > 20 && games.every(g => g.n === 2 && !g.last && g.partner === 0));
    const asked = (await many(pool, `select distinct q.type from vote_questions q join vote_windows w on w.id = q.window_id where w.season_id = $1`, [id])).map(q => q.type);
    assert.ok(asked.includes('rival') && !asked.some(t => /blind_swap|trade|stage_ban|stage_protect/.test(t)), asked.join());
    assert.ok((await many(pool, 'select state from chemistry_snapshots c join cpu_teams t on t.id = c.cpu_team_id where t.season_id = $1', [id])).every(c => c.state === 'neutral'));

    // What the show says is about a fighter, not a team.
    const sets = await many(pool, `select * from sets where season_id = $1 and status = 'complete' and week_id is not null order by scheduled_at`, [id]), said: string[] = [];
    for (const s of sets) said.push(...[...await pregameLines(pool, s), ...await gameLines(pool, s, 1)].map(l => `${l.kind}: ${l.text}`));
    said.push(...(await nightLines(pool, sets.slice(-4))).map(l => `${l.kind}: ${l.text}`));
    for (const line of said) {
      assert.doesNotMatch(line, /\bteams?\b|partner|pair\b|chemistry|of the four|undefined/i);
      if (!line.includes('Ice Climbers')) assert.doesNotMatch(line, / (have won|have lost|are out|are in|are top|are the|were down) /, line);
    }
    const team = await ok('GET', `/v1/cpu-teams/${a.teamId}`, 'boss');
    assert.equal(team.fighters[0].chemistry, undefined);

    // A copy is a season without teams too, and a copy with pairs has teams again.
    const copy = await edit('POST', '/seasons/new', { name: 'Again', startsOn: '2028-01-05', fromSeason: id }), pairs = await edit('POST', '/seasons/new', { name: 'Pairs', startsOn: '2028-05-03', fromSeason: id, teams: 6, teamSize: 2 });
    const config = async (s: string) => (await one(pool, 'select config from seasons where id = $1', [s])).config.singles;
    assert.deepEqual([await config(copy.id), await config(pairs.id)], [true, undefined]);
  } finally { SINGLES_GAMES.clear(); for (const g of had) SINGLES_GAMES.add(g); await L.close(); }
});
