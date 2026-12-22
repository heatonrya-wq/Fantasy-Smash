// The songs of home stages. A team's fans vote every week, and each song's share of the votes is how often it plays.

import { many, type Db } from '../db.js';

/** The songs of the stages that have more than one, main song first. */
export async function songsOf(db: Db, stageIds: string[]) {
  const by = new Map<string, Array<{ id: string; name: string }>>();
  for (const s of await many(db, 'select id, stage_id, name from stage_songs where stage_id = any($1) order by position', [stageIds])) by.set(s.stage_id, [...(by.get(s.stage_id) ?? []), { id: s.id, name: s.name }]);
  return new Map([...by].filter(([, songs]) => songs.length > 1));
}

/** Votes for each song of a team's stages in the last vote before `week`, by stage. A stage nobody voted on is left out: the game picks its song. */
export async function songVotes(db: Db, teamId: string, week: number) {
  const rows = await many(db, `select distinct on (q.params->>'stageId') q.params->>'stageId' stage, q.result,
      (select json_object_agg(o.id, o.value->>'songId') from vote_options o where o.question_id = q.id) songs
    from vote_questions q join vote_windows w on w.id = q.window_id
    where w.cpu_team_id = $1 and q.type = 'stage_music' and w.status in ('closed','applied') and q.result is not null and (q.params->>'week')::int < $2
    order by q.params->>'stageId', (q.params->>'week')::int desc`, [teamId, week]);
  const out = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const votes = Object.entries<string>(r.songs ?? {}).map(([option, song]) => [song, Number(r.result.totals?.[option] ?? 0)] as const).filter(([, n]) => n > 0);
    if (votes.length) out.set(r.stage, new Map(votes));
  }
  return out;
}

/** One song, picked at random. A song with 60% of the votes is picked 60% of the time. */
export function drawSong(votes: Map<string, number>, rand: () => number = Math.random) {
  let at = rand() * [...votes.values()].reduce((a, b) => a + b, 0);
  for (const [song, n] of votes) if ((at -= n) < 0) return song;
  return [...votes.keys()].at(-1)!;
}

/** Puts every shareholder's last vote for a stage's song on the new ballot, with the shares they have now. It stays until they change it. */
export async function carryVotes(db: Db, question: { id: string; window_id: string }, teamId: string, stageId: string, now: Date) {
  await db.query(`insert into ballots (question_id, user_id, option_id, weight, cast_at)
    select $1, last.user_id, o.id, e.shares, $5 from (
      select distinct on (b.user_id) b.user_id, v.value->>'songId' song from ballots b join vote_options v on v.id = b.option_id
        join vote_questions q on q.id = b.question_id join vote_windows w on w.id = q.window_id
      where w.cpu_team_id = $3 and q.type = 'stage_music' and q.params->>'stageId' = $4 and q.id <> $1
      order by b.user_id, w.opens_at desc) last
    join vote_eligibility e on e.window_id = $2 and e.user_id = last.user_id and e.shares > 0
    join vote_options o on o.question_id = $1 and o.value->>'songId' = last.song`, [question.id, question.window_id, teamId, stageId, now]);
}

/** Each home stage's songs for the team page: how often each will play, and how often it has at this team's home games. */
export async function stageMusic(db: Db, teamId: string, stageIds: string[], week: number) {
  const songs = await songsOf(db, stageIds), votes = await songVotes(db, teamId, week);
  const played = new Map((await many(db, `select g.song_id, count(*)::int n from match_games g join sets s on s.id = g.set_id
    where g.song_id is not null and g.stage_id = any($2) and s.kind <> 'exhibition'
      and case when s.kind = 'playoff' and g.game_number % 2 = 0 then s.away_team_id else s.home_team_id end = $1 group by g.song_id`, [teamId, stageIds])).map(r => [r.song_id, r.n as number]));
  return new Map([...songs].map(([stage, list]) => {
    const v = votes.get(stage), total = v ? [...v.values()].reduce((a, b) => a + b, 0) : 0;
    return [stage, list.map(s => ({ ...s, chance: v ? (v.get(s.id) ?? 0) / total : null, played: played.get(s.id) ?? 0 }))];
  }));
}
