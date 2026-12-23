// AI owners on the match-night show (docs/ai-owners.md, step M.12): the right line at the right moment, nothing before the lock, and no effect on the show's times.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { LONGEST } from '../src/domain/aiLines.js';
import { league } from './league.js';

test('AI owners speak before a match, between its games and after it', { timeout: 420_000 }, async () => {
  const L = await league(), { db, edit, ok, call } = L, pool = db.pool;
  try {
    const { id } = await edit('POST', '/seasons/new', { mode: 'manager', name: 'M', gameId: 'melee', owners: 4, squads: 2, teamSize: 2, regularWeeks: 4, startsOn: '2027-09-01', test: true });
    const l = await one(pool, 'select * from leagues where season_id = $1', [id]), ann = (await ok('POST', `/v1/leagues/${l.id}/join`, 'ann', { teamName: 'ann', inviteCode: l.invite_code })).id;
    await ok('PUT', `/v1/fantasy-teams/${ann}/auto-pick`, 'ann', { on: true });
    await ok('POST', `/v1/leagues/${l.id}/draft/start`, 'boss');
    const claude = (await one(pool, `select a.fantasy_team_id id from ai_owners a where a.league_id = $1 limit 1`, [l.id])).id;
    await edit('PUT', `/ai-owners/${claude}`, { kind: 'claude' });
    const { key } = await edit('POST', `/ai-owners/${claude}/keys`, {}), mine = async (method: string, url: string, b?: any) => (await call(method, `/v1/manager${url}`, null, b, { authorization: `Bearer ${key}` })).b;

    // Written ahead with the week. A line that can't be used comes back, and the rest is saved.
    const w = await mine('GET', '/week'), say = { before: 'Good evening, {opponent}. {team} is here.', gameWon: '{score}. Mine.', gameLost: '{score}. Yours, for now.', won: '{score}, and we won.', lost: '{score}, and we lost.' };
    const bad = await mine('PUT', '/week', { week: 1, matches: [{ id: w.matches[0].id, version: 0, say: { ...say, won: 'We win 3 to 0.', lost: `Blame the ${w.yours.items[0].name}.`, before: 'It was {score}.' } }] });
    assert.deepEqual([bad.saved, bad.sayRefused.map((r: any) => [r.when, r.why]).sort()], [true, [['before', 'bad_slot'], ['lost', 'gives_away'], ['won', 'has_number']]]);
    assert.deepEqual(Object.keys(bad.matches[0].say).sort(), ['gameLost', 'gameWon']);
    const good = await mine('PUT', '/week', { week: 1, matches: w.matches.map((m: any) => ({ id: m.id, say })) });
    assert.ok(!good.sayRefused && good.matches.every((m: any) => m.say.before === say.before));

    // Nobody else reads them ahead, an admin in its place included, nor its memory.
    const looked = await ok('GET', `/v1/manager/week?owner=${claude}&stepIn=1`, 'boss');
    assert.ok(!('memory' in looked) && !JSON.stringify(looked).includes('for now'));
    assert.equal((await call('GET', `/v1/manager/memory?owner=${claude}&stepIn=1`, 'boss')).s, 403);
    assert.equal((await call('PUT', `/v1/manager/week?owner=${ann}`, 'ann', { week: 1, matches: [{ id: w.matches[0].id, say }] })).s, 400);

    // Week 1, screen by screen.
    const live = async () => ok('GET', `/v1/live?season=${id}`, 'boss'), names = new Map((await many(pool, 'select c.id team, t.name, t.id from cpu_teams c join fantasy_teams t on t.seat = c.seat and t.league_id = $2 where c.season_id = $1', [id, l.id])).map(t => [t.team, t]));
    const heard: any[] = [];
    let quiet = 0, own = 0;
    for (let i = 0; i < 160 && !(await one(pool, 'select finalized_at from season_weeks where season_id = $1 and week_number = 1', [id])).finalized_at; i++) {
      const v = await live(), ai = v.show?.ai as any[] | undefined;
      if (v.show) {
        const { status } = await one(pool, 'select status from sets where id = $1', [v.set.id]), about = v.show.screen === 'pregame' ? status === 'locked' : ['break', 'postgame'].includes(v.show.screen);
        if (!about) { assert.equal(ai, undefined, `${v.show.screen}, ${status}`); quiet++; } else {
          const sides = (['home', 'away'] as const).filter(s => names.get(v[s].id)!.id !== ann);
          assert.deepEqual(ai?.map(x => x.side), sides, v.show.screen);
          for (const x of ai!) {
            assert.equal(x.by, names.get(v[x.side].id)!.name);
            assert.ok([...x.text].length <= LONGEST.show && !/[{}]/.test(x.text), x.text);
            if (names.get(v[x.side].id)!.id !== claude) continue;
            own++;
            const score = `${v[x.side].games}–${v[x.side === 'home' ? 'away' : 'home'].games}`, other = names.get(v[x.side === 'home' ? 'away' : 'home'].id)!.name;
            assert.equal(x.text, v.show.screen === 'pregame' ? `Good evening, ${other}. ${v[x.side].name} is here.` : v.show.screen === 'postgame' ? `${score}, and we ${v.winner === x.side ? 'won' : 'lost'}.` : `${score}. ${v.games.at(-1).winner === x.side ? 'Mine.' : 'Yours, for now.'}`);
          }
          assert.deepEqual((await live()).show.ai, ai, 'everyone who watches sees the same');
          heard.push(v.show.screen);
          // Without any lines the screen is the same and lasts as long.
          await pool.query(`update seasons set config = jsonb_set(config, '{aiTalk}', '{"show": false}') where id = $1`, [id]);
          const bare = await live();
          assert.deepEqual([bare.show.ai, bare.show.until, bare.show.screen, bare.show.stories], [undefined, v.show.until, v.show.screen, v.show.stories]);
          await pool.query(`update seasons set config = config - 'aiTalk' where id = $1`, [id]);
        }
      }
      await edit('POST', `/seasons/${id}/test/jump`, { to: 'show' });
    }
    assert.deepEqual([...new Set(heard)].sort(), ['break', 'postgame', 'pregame']);
    assert.ok(quiet && own, 'some screens have none, and the Claude owner was heard');

    // Hiding a line takes it off the screen, and no other takes its place.
    const { talk } = await ok('GET', `/admin/leagues/${l.id}`, 'boss'), shown = talk.lines.filter((x: any) => x.place === 'show');
    assert.ok(shown.length >= heard.length);
    await edit('DELETE', `/ai-lines/${shown[0].id}`);
    assert.ok(!(await ok('GET', `/admin/leagues/${l.id}`, 'boss')).talk.lines.some((x: any) => x.id === shown[0].id));
  } finally { await L.close(); }
});
