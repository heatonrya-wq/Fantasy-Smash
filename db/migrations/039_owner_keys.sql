-- Keys that let a program act for one owner of a manager season (docs/manager-mode.md, step M.5). Only a key's SHA-256 hash is saved.
create table owner_keys (
  id              uuid primary key default gen_random_uuid(),
  fantasy_team_id uuid not null references fantasy_teams on delete cascade,
  name            text not null,
  hash            text not null unique,
  last_four       text not null,
  created_at      timestamptz not null default now(),
  last_used_at    timestamptz,
  revoked_at      timestamptz
);
create index owner_keys_of on owner_keys (fantasy_team_id) where revoked_at is null;
