-- A live draft posts every pick and a lot of chat, which people there see anyway. Those stay in the league's chat and no longer fill the inbox. The rest is as in 043.
create or replace function notify_league_members() returns trigger language plpgsql as $$
begin
  if new.ai_line_id is not null then return new; end if;
  if exists (select 1 from leagues where id = new.league_id and status = 'drafting') and (new.kind = 'chat' or new.body ~ '^Pick [0-9]+: ') then
    return new;
  end if;
  insert into notifications(user_id, kind, data, created_at)
  select t.user_id, new.kind, jsonb_build_object(
    'leagueId', l.id, 'leagueName', l.name, 'messageId', new.id,
    'body', new.body, 'handle', u.handle), new.created_at
  from fantasy_teams t join leagues l on l.id=t.league_id
  left join users u on u.id=new.user_id
  where t.league_id=new.league_id and t.user_id is distinct from new.user_id;
  return new;
end $$;
