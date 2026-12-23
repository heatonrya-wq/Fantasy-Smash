-- Trades and claims of a manager season (docs/manager-mode.md, step M.4). An offer is known only to its two owners; an accepted trade is public.
create table manager_trades (
  id          uuid primary key default gen_random_uuid(),
  league_id   uuid not null references leagues,
  from_id     uuid not null references fantasy_teams,
  to_id       uuid not null references fantasy_teams,
  gives       jsonb not null,                    -- ids of fighters and things, from from_id
  gets        jsonb not null,
  status      text not null check (status in ('offered','accepted','rejected','cancelled','dead','undone')),
  offered_at  timestamptz not null,
  until       timestamptz,
  answered_at timestamptz,
  from_week   smallint,                          -- the first week it counts for, once accepted
  undone_by   uuid references users,
  check (from_id <> to_id)
);
create index manager_trades_league on manager_trades (league_id, status);
create table manager_claims (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references leagues,
  fantasy_team_id uuid not null references fantasy_teams,
  position        smallint not null,
  get_id          uuid not null,
  drop_id         uuid not null,
  status          text not null default 'pending' check (status in ('pending','won','lost','invalid')),
  week            smallint,                      -- the week whose end settled it
  created_at      timestamptz not null,
  processed_at    timestamptz
);
create index manager_claims_open on manager_claims (league_id) where status = 'pending';
