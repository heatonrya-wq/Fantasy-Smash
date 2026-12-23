-- People ask to join a manager season's league, and an admin lets them in (docs/manager-mode.md, Joining).
create table league_asks (
  id          uuid primary key default gen_random_uuid(),
  league_id   uuid not null references leagues,
  user_id     uuid not null references users,
  team_name   text not null,
  status      text not null default 'waiting' check (status in ('waiting','in','refused')),
  asked_at    timestamptz not null default now(),
  answered_at timestamptz,
  answered_by uuid references users,
  unique (league_id, user_id)
);

-- When an admin undid a trade, and the first week that plays without it.
alter table manager_trades add column undone_at timestamptz, add column undone_from_week smallint;

-- An admin hears who wants to join a league they have no team in. Everything else about a league still goes to its members only.
create or replace view member_inbox as
select n.* from notifications n where not (n.data ? 'leagueId')
  or (n.kind = 'join_ask' and exists (select 1 from users u where u.id=n.user_id and u.is_admin))
  or exists (select 1 from fantasy_teams t where t.user_id=n.user_id and t.league_id=(n.data->>'leagueId')::uuid);
