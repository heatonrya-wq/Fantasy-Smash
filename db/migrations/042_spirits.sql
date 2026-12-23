-- Spirits in a manager season (docs/manager-mode.md, step M.8). An owner's copy of a primary spirit begins when it is first played.
-- Its XP is counted from finished matches, so a cancelled match takes it back and nothing counts twice.
create table spirit_copies (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references leagues,
  fantasy_team_id uuid not null references fantasy_teams,
  spirit          integer not null,              -- the game's own number
  created_at      timestamptz not null
);
create index spirit_copies_owner on spirit_copies (fantasy_team_id);
create table spirit_xp (
  copy_id uuid not null references spirit_copies on delete cascade,
  set_id  uuid not null references sets on delete cascade,
  xp      integer not null check (xp >= 0),
  primary key (copy_id, set_id)
);
create index spirit_xp_set on spirit_xp (set_id);
-- What each fighter holds in a match: { fighter: { copy, id, level, supports } }.
alter table set_locked_settings add column spirits jsonb not null default '{}';
