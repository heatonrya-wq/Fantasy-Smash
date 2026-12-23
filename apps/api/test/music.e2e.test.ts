// Fans' votes for the songs of their home stages: which stages ask, how votes become odds, that they carry over, and what is recorded.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one, tx } from '../src/db.js';
import { STAGE_SONGS } from '../src/seed/songs.js';
import { carryVotes, drawSong, songVotes, stageMusic } from '../src/services/music.js';
import { closeWindow } from '../src/services/votes.js';
import { league } from './league.js';

test('a song plays as often as its share of the votes', () => {
  const votes = new Map([['a', 6], ['b', 3], ['c', 1]]), seen: Record<string, number> = { a: 0, b: 0, c: 0 };
  for (let i = 0; i < 1000; i++) seen[drawSong(votes, () => i / 1000)]!++;
  assert.deepEqual(seen, { a: 600, b: 300, c: 100 });
});

test('every listed stage has at least two songs, each once', () => {
  assert.ok(!('ssb64' in STAGE_SONGS));
  for (const [game, stages] of Object.entries(STAGE_SONGS)) for (const [stage, songs] of Object.entries(stages)) {
    assert.ok(songs.length > 1, `${game} ${stage}`);
    assert.equal(new Set(songs.map(s => s[0])).size, songs.length, `${game} ${stage}`);
  }
});

test('song votes set the odds from the next week, carry over, and are recorded when they play', { timeout: 180_000 }, async () => {
  const L = await league(), { db: { pool }, ok, tickAt, lockAt, season } = L;
  try {
    const weeks = await many(pool, 'select * from season_weeks where season_id = $1 order by week_number', [season.id]);
    // Two sets of week 2 and 3 hosted by one team, whose home stages become one with a choice of songs and one without.
    const set = await one(pool, `select s.* from sets s where s.week_id = $1 and s.kind = 'regular' order by scheduled_at limit 1`, [weeks[1].id]);
    const team = set.home_team_id, stage = async (id: number) => (await one(pool, `select id from stages where game_id = 'melee' and internal_id = $1`, [id])).id as string;
    const battlefield = await stage(31), corneria = await stage(7);
    await pool.query('delete from home_stage_pool_entries where cpu_team_id = $1', [team]);
    for (const s of [battlefield, corneria]) await pool.query('insert into home_stage_pool_entries (cpu_team_id, stage_id, from_week) values ($1,$2,1)', [team, s]);
    const songs = await many(pool, 'select id, name from stage_songs where stage_id = $1 order by position', [battlefield]);

    await tickAt(weeks[0].starts_at);
    const asked = (week: number) => many(pool, `select q.*, w.id window_id from vote_questions q join vote_windows w on w.id = q.window_id
      where w.cpu_team_id = $1 and q.type = 'stage_music' and (q.params->>'week')::int = $2`, [team, week]);
    const [first, ...more] = await asked(1);
    assert.equal(more.length, 0, 'the stage with one song has no ballot');
    assert.equal(first.params.stageId, battlefield);
    const options = await many(pool, 'select * from vote_options where question_id = $1 order by position', [first.id]);
    assert.deepEqual(options.map(o => o.label), songs.map(s => s.name));

    // Three shares for the main song, one for the other.
    const fans: string[] = [];
    for (const [handle, shares, option] of [['ann', 3, 0], ['ben', 1, 1]] as const) {
      const me = await ok('GET', '/v1/me', handle);
      await pool.query('insert into vote_eligibility (window_id, user_id, shares) values ($1,$2,$3)', [first.window_id, me.id, shares]);
      await ok('PUT', `/v1/vote-questions/${first.id}/ballot`, handle, { optionId: options[option]!.id });
      fans.push(me.id);
    }
    // The stage's own page offers a shareholder the same ballot, and others nothing.
    const mine = (who: string) => ok('GET', `/v1/seasons/${season.id}/stages/${battlefield}/mine`, who), [ballot, ...rest] = (await mine('ann')).votes;
    assert.deepEqual([ballot.id, ballot.team_id, ballot.myOptionId, ballot.options.map((o: any) => o.song), rest.length], [first.id, team, options[0]!.id, songs.map(s => s.id), 0]);
    assert.deepEqual(await mine('cat'), { votes: [] });
    assert.equal((await songVotes(pool, team, 1)).size, 0, 'nothing changes in the week of the vote');
    await tx(pool, c => closeWindow(c, first.window_id));
    assert.deepEqual([...(await songVotes(pool, team, 2)).get(battlefield)!.values()].sort(), [1, 3]);

    // Carry-over: Ann now has 2 shares and Ben has none, so only Ann's vote moves to the new ballot.
    const next = (await tx(pool, async c => {
      const w = await one(c, `insert into vote_windows (season_id, cpu_team_id, cadence, opens_at, closes_at, status) values ($1,$2,'weekly',$3,$4,'open') returning *`, [season.id, team, weeks[1].starts_at, weeks[1].ends_at]);
      await c.query('insert into vote_eligibility (window_id, user_id, shares) values ($1,$2,2)', [w.id, fans[0]]);
      const q = await one(c, `insert into vote_questions (window_id, type, prompt, params) values ($1,'stage_music','Which?',$2) returning *`, [w.id, { week: 2, stageId: battlefield }]);
      for (const [i, s] of songs.entries()) await c.query('insert into vote_options (question_id, label, value, position) values ($1,$2,$3,$4)', [q.id, s.name, JSON.stringify({ songId: s.id }), i]);
      await carryVotes(c, q as any, team, battlefield, weeks[1].starts_at);
      return { w, q };
    }));
    const moved = await many(pool, 'select b.user_id, b.weight, o.value from ballots b join vote_options o on o.id = b.option_id where b.question_id = $1', [next.q.id]);
    assert.deepEqual(moved.map(b => [b.user_id, b.weight, b.value.songId]), [[fans[0], 2, songs[0]!.id]]);

    // The home game of week 2 has a drawn song for the stage that has votes, and only for that one.
    await tickAt(weeks[1].starts_at);
    await pool.query(`update sets set status = 'void' where season_id = $1 and id <> $2`, [season.id, set.id]);
    await pool.query('delete from runner_jobs');
    await pool.query(`update sets set overrides = $2 where id = $1`, [set.id, { stages: Object.fromEntries([1, 2, 3].map(g => [g, battlefield])) }]);
    await lockAt(set.id);
    const locked = await one(pool, 'select songs from set_locked_settings where set_id = $1', [set.id]);
    for (const by of Object.values<any>(locked.songs)) { assert.deepEqual(Object.keys(by), [battlefield]); assert.ok(songs.some(s => s.id === by[battlefield])); }
    assert.ok(Object.keys(locked.songs).length >= 1);

    // The match PC is told the game's own song ID. A song it didn't confirm is not recorded.
    const job = await ok('POST', '/runner/jobs/claim', null, {}, L.run);
    assert.equal(job.set.id, set.id);
    const told = job.songsByGame['1'][battlefield];
    assert.ok(['81', '38'].includes(told.internalId));
    await L.play(1);
    assert.equal((await one(pool, 'select song_id from match_games where set_id = $1 and game_number = 1', [set.id])).song_id, null);
    await pool.query('update match_games set song_id = $2 where set_id = $1', [set.id, told.id]);
    const page = (await stageMusic(pool, team, [battlefield, corneria], 2));
    assert.ok(!page.has(corneria));
    const list = page.get(battlefield)!;
    assert.deepEqual(list.map(s => s.chance), [0.75, 0.25]);
    assert.equal(list.find(s => s.id === told.id)!.played, 1);
    assert.equal((await ok('GET', `/v1/sets/${set.id}`, null)).games[0].song, told.name);
    assert.equal((await ok('GET', `/v1/cpu-teams/${team}`, null)).homePool.find((s: any) => s.id === battlefield).songs.length, 2);
  } finally { await L.close(); }
});

test('with songs turned off there is no ballot and the game picks', { timeout: 180_000 }, async () => {
  const L = await league(), { db: { pool }, tickAt, season } = L;
  try {
    await pool.query(`update seasons set config = jsonb_set(config, '{votes}', coalesce(config->'votes', '{}') || '{"music": false}') where id = $1`, [season.id]);
    await tickAt((await one(pool, 'select starts_at from season_weeks where season_id = $1 and week_number = 1', [season.id])).starts_at);
    assert.ok((await one(pool, `select count(*)::int n from vote_questions where type = 'rival'`)).n > 0);
    assert.equal((await one(pool, `select count(*)::int n from vote_questions where type = 'stage_music'`)).n, 0);
  } finally { await L.close(); }
});
