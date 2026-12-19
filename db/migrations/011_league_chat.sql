create index league_chat_recent on league_messages(league_id, created_at desc, id desc);
create index inbox_recent on notifications(user_id, created_at desc, id desc);
create index inbox_unread on notifications(user_id) where read_at is null;

-- Fan out in the same transaction as the message. Browser push stays vote-only.
create function notify_league_members() returns trigger language plpgsql as $$
begin
  insert into notifications(user_id, kind, data, created_at)
  select t.user_id, new.kind, jsonb_build_object(
    'leagueId', l.id, 'leagueName', l.name, 'messageId', new.id,
    'body', new.body, 'handle', u.handle), new.created_at
  from fantasy_teams t join leagues l on l.id=t.league_id
  left join users u on u.id=new.user_id
  where t.league_id=new.league_id and t.user_id is distinct from new.user_id;
  return new;
end $$;
create trigger notify_members after insert on league_messages
  for each row execute function notify_league_members();

create function chat_fighter(fid uuid) returns text language sql stable as $$
  select c.name from fighters f join characters c on c.id=f.character_id where f.id=fid
$$;

-- Use delivery time even for simulated seasons and automated picks.
create function announce_league_event() returns trigger language plpgsql as $$
declare
  msg text;
  team text;
begin
  case tg_table_name
    when 'drafts' then
      msg := case new.status when 'live' then 'The draft is live.'
        when 'complete' then 'Draft complete. Set your starting lineup.'
        when 'paused' then 'The draft is paused.' end;
    when 'draft_picks' then
      select name into team from fantasy_teams where id=new.fantasy_team_id;
      msg := format('Pick %s: %s drafted %s%s.', new.pick_number, team, chat_fighter(new.fighter_id),
        case when new.autopicked then ' (auto)' else '' end);
    when 'owner_trades' then
      select format('Trade between %s and %s: %s.', a.name, b.name,
        case when new.status='accepted' and new.veto_deadline is not null then 'accepted, pending review' else new.status end)
      into msg from fantasy_teams a, fantasy_teams b where a.id=new.proposer_id and b.id=new.counterparty_id;
    when 'waiver_claims' then
      -- Only completed roster changes belong in public chat.
      if new.status='won' then
        select name into team from fantasy_teams where id=new.fantasy_team_id;
        msg := format('Waivers: %s added %s%s.', team, chat_fighter(new.add_fighter_id),
          coalesce(' and dropped ' || chat_fighter(new.drop_fighter_id), ''));
      elsif new.status in ('lost','invalid','cancelled') then
        insert into notifications(user_id,kind,data,created_at)
        select t.user_id,'waiver',jsonb_build_object('leagueId',l.id,'leagueName',l.name,
          'body',format('Your waiver claim for %s: %s.',chat_fighter(new.add_fighter_id),new.status)),clock_timestamp()
        from fantasy_teams t join leagues l on l.id=t.league_id where t.id=new.fantasy_team_id;
      end if;
    when 'fantasy_matchups' then
      select format('%sweek %s%s: %s %s, %s %s.',case when new.kind='playoff' then 'Playoff ' else '' end,
        new.week_number, case when old.home_points is null then ' final' else ' correction' end,
        h.name,new.home_points,a.name,new.away_points)
      into msg from fantasy_teams h, fantasy_teams a where h.id=new.home_team_id and a.id=new.away_team_id;
  end case;
  if msg is not null then
    insert into league_messages(league_id,kind,body,created_at) values(new.league_id,'announcement',msg,clock_timestamp());
  end if;
  return new;
end $$;

create trigger draft_started after insert on drafts for each row execute function announce_league_event();
create trigger draft_changed after update of status on drafts for each row
  when (old.status is distinct from new.status) execute function announce_league_event();
create trigger pick_made after update of fighter_id on draft_picks for each row
  when (new.fighter_id is not null and old.fighter_id is distinct from new.fighter_id) execute function announce_league_event();
create trigger trade_proposed after insert on owner_trades for each row execute function announce_league_event();
create trigger trade_changed after update of status on owner_trades for each row
  when (old.status is distinct from new.status) execute function announce_league_event();
create trigger waiver_resolved after update of status on waiver_claims for each row
  when (old.status is distinct from new.status) execute function announce_league_event();
create trigger matchup_scored after update of home_points,away_points on fantasy_matchups for each row
  when (new.home_points is not null and new.away_points is not null and
    (old.home_points,old.away_points) is distinct from (new.home_points,new.away_points))
  execute function announce_league_event();

-- Losing membership also removes private previews from the inbox and badge.
create view member_inbox as
select n.* from notifications n where not (n.data ? 'leagueId') or exists (
  select 1 from fantasy_teams t where t.user_id=n.user_id and t.league_id=(n.data->>'leagueId')::uuid
);
