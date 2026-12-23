import { many, one, type Db } from '../db.js';

// Test seasons advance separately from the wall clock.
const eligible = `from vote_eligibility e join vote_windows w on w.id=e.window_id
  join cpu_teams t on t.id=w.cpu_team_id join seasons s on s.id=w.season_id
  cross join lateral (select coalesce(s.test_now,$2::timestamptz) as instant) clock
  where e.user_id=$1 and e.shares>0`;
const active = `${eligible} and w.status='open' and w.opens_at<=clock.instant and w.closes_at>clock.instant`;

export async function openWindowsForUser(db: Db, user: string, now: Date) {
  return many(db,`select w.*, e.shares, t.name team_name, s.name season_name, s.game_id, clock.instant as server_now,
    s.test_now is not null as test_clock,
    case when w.cadence='weekly' and (s.config #>> '{votes,trades}') is distinct from 'false' then
      (select json_agg(json_build_object('id',f.id,'name',coalesce(f.nickname,c.name),'level',f.level,
          'team',other.name,'teamId',other.id) order by other.name,c.name)
       from vote_windows ow join cpu_teams other on other.id=ow.cpu_team_id
       join season_weeks sw on sw.season_id=ow.season_id and clock.instant between sw.starts_at and sw.ends_at
       join cpu_team_memberships m on m.cpu_team_id=other.id and m.from_week<=sw.week_number
         and (m.to_week is null or m.to_week>=sw.week_number)
       join fighters f on f.id=m.fighter_id join characters c on c.id=f.character_id
       where ow.season_id=w.season_id and ow.cadence='weekly' and ow.status='open'
         and ow.opens_at<=clock.instant and ow.closes_at>clock.instant)
    end as trade_roster,
    (select coalesce(json_agg(json_build_object('id',q.id,'type',q.type,'kind',(select i.kind from items i where q.type='item_roster' and i.id::text=q.params->>'give' and i.kind<>'item'),'prompt',q.prompt,'stage',(select st.name from stages st where q.type='stage_music' and st.id::text=q.params->>'stageId'),
      'myOptionId',b.option_id,'options',(select json_agg(json_strip_nulls(json_build_object(
        'id',o.id,'label',o.label,'votes',case when w.cadence='game_day' and s.config #>> '{votes,liveGameDayTallies}'='true'
          then (select coalesce(sum(v.weight),0) from ballots v where v.question_id=q.id and v.option_id=o.id)
        end)) order by o.position)
        from vote_options o where o.question_id=q.id)) order by q.type,q.prompt),'[]')
      from vote_questions q left join ballots b on b.question_id=q.id and b.user_id=e.user_id
      where q.window_id=w.id) questions
    ${active} order by w.closes_at,t.name`, [user,now]);
}

/** The open votes on one stage's song that this person may cast, for the stage's own page. */
export async function stageVotes(db: Db, user: string, seasonId: string, stageId: string, now: Date) {
  return many(db,`select q.id, w.cpu_team_id team_id, w.closes_at, b.option_id "myOptionId",
      (select json_agg(json_build_object('id',o.id,'song',o.value->>'songId') order by o.position) from vote_options o where o.question_id=q.id) options
    from (select w.id, w.cpu_team_id, w.season_id, w.closes_at, t.name team ${active}) w join vote_questions q on q.window_id=w.id
    left join ballots b on b.question_id=q.id and b.user_id=$1
    where w.season_id=$3 and q.type='stage_music' and q.params->>'stageId'=$4 order by w.team`, [user,now,seasonId,stageId]);
}

export async function voteCount(db: Db, user: string, now: Date) {
  return one(db,`select count(*) pending from vote_questions q join (
    select w.id ${active}) current_windows on q.window_id=current_windows.id
    where not exists (select 1 from ballots b where b.question_id=q.id and b.user_id=$1)`, [user,now]);
}

export async function pastVotes(db: Db, user: string, now: Date) {
  // Return this team's winning choice only. A blind swap's incoming fighter stays private.
  return many(db,`select q.id, q.type, q.prompt, w.team_name, w.season_name, w.closes_at, o.label choice,
      q.result->>'label' winner, coalesce(q.result->>'outcome',trade.status) outcome, q.result->'votes' votes, q.result ? 'tied' tied,
      (select json_agg(json_build_object('label',op.label,'votes',coalesce((q.result->'totals'->>op.id::text)::int,0),
        'won',op.id::text=q.result->>'optionId' or coalesce(q.result->'values','[]') @> jsonb_build_array(op.value))
        order by op.position) from vote_options op where op.question_id=q.id) as tally
    from (select w.id, t.name team_name, s.name season_name, w.closes_at ${eligible}
      and w.status in ('closed','applied') and w.closes_at<=clock.instant) w
    join vote_questions q on q.window_id=w.id
    left join ballots b on b.user_id=$1 and b.question_id=q.id
    left join vote_options o on o.id=b.option_id
    left join cpu_trades trade on q.id in (trade.approval_a_question_id,trade.approval_b_question_id)
    where q.result is not null order by w.closes_at desc,q.id limit 100`, [user,now]);
}
