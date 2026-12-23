-- Owners in a manager season plan a week and have no lineup, so the draft's last message says that. The rest is as in 011.
create or replace function announce_league_event() returns trigger language plpgsql as $$
declare
  msg text;
  team text;
begin
  case tg_table_name
    when 'drafts' then
      msg := case new.status when 'live' then 'The draft is live.'
        when 'complete' then case when (select manager from leagues where id=new.league_id) then 'Draft complete. Plan your first week.'
          else 'Draft complete. Set your starting lineup.' end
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
