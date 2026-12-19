import { many, one, type Db } from '../db.js';

// Compatible with the admin test-season clock when that optional column exists.
const eligible = `from vote_eligibility e join vote_windows w on w.id=e.window_id
  join cpu_teams t on t.id=w.cpu_team_id join seasons s on s.id=w.season_id
  cross join lateral (select coalesce((to_jsonb(s)->>'test_now')::timestamptz,$2::timestamptz) as instant) clock
  where e.user_id=$1 and e.shares>0`;
const active = `${eligible} and w.status='open' and w.opens_at<=clock.instant and w.closes_at>clock.instant`;

export async function openWindowsForUser(db: Db, user: string, now: Date) {
  return many(db,`select w.*, e.shares, t.name team_name, s.name season_name, clock.instant as server_now,
    (select coalesce(json_agg(json_build_object('id',q.id,'type',q.type,'prompt',q.prompt,
      'myOptionId',b.option_id,'options',(select json_agg(json_build_object('id',o.id,'label',o.label) order by o.position)
        from vote_options o where o.question_id=q.id)) order by q.type,q.prompt),'[]')
      from vote_questions q left join ballots b on b.question_id=q.id and b.user_id=e.user_id
      where q.window_id=w.id) questions
    ${active} order by w.closes_at,t.name`, [user,now]);
}

export async function voteCount(db: Db, user: string, now: Date) {
  return one(db,`select count(*) pending from vote_questions q join (
    select w.id ${active}) current_windows on q.window_id=current_windows.id
    where not exists (select 1 from ballots b where b.question_id=q.id and b.user_id=$1)`, [user,now]);
}

export async function pastVotes(db: Db, user: string, now: Date) {
  // Return this team's winning choice only. A blind swap's incoming fighter stays private.
  return many(db,`select q.id, q.prompt, w.team_name, w.season_name, w.closes_at, o.label choice,
      q.result->>'label' winner, q.result->>'outcome' outcome, q.result->'votes' votes
    from (select w.id, t.name team_name, s.name season_name, w.closes_at ${eligible}
      and w.status in ('closed','applied') and w.closes_at<=clock.instant) w
    join vote_questions q on q.window_id=w.id
    left join ballots b on b.user_id=$1 and b.question_id=q.id
    left join vote_options o on o.id=b.option_id
    where q.result is not null order by w.closes_at desc,q.id limit 100`, [user,now]);
}
