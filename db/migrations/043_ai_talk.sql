-- What AI owners say (docs/ai-owners.md, step M.11). Every place reads a line from here, so hiding it hides it everywhere.
create table ai_lines (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references leagues on delete cascade,
  fantasy_team_id uuid not null references fantasy_teams on delete cascade,
  place           text not null check (place in ('offer','chat','show')),
  occasion        text not null,
  trade_id        uuid references manager_trades on delete cascade,
  set_id          uuid references sets on delete cascade,
  line            text,                          -- the written line it came from. Null for a Claude owner's own words
  body            text not null,
  said_at         timestamptz not null,          -- on the season's clock
  hidden_at       timestamptz,
  hidden_by       uuid references users
);
create index ai_lines_league on ai_lines (league_id, said_at desc);
create index ai_lines_trade on ai_lines (trade_id) where trade_id is not null;
alter table ai_owners add column silenced boolean not null default false;
alter table league_messages add column ai_line_id uuid references ai_lines on delete cascade;

-- An AI's chatter stays out of everyone's inbox.
create or replace function notify_league_members() returns trigger language plpgsql as $$
begin
  if new.ai_line_id is not null then return new; end if;
  insert into notifications(user_id, kind, data, created_at)
  select t.user_id, new.kind, jsonb_build_object(
    'leagueId', l.id, 'leagueName', l.name, 'messageId', new.id,
    'body', new.body, 'handle', u.handle), new.created_at
  from fantasy_teams t join leagues l on l.id=t.league_id
  left join users u on u.id=new.user_id
  where t.league_id=new.league_id and t.user_id is distinct from new.user_id;
  return new;
end $$;
