-- One test clock per match PC. The rotating UUID grants read-only access to the
-- two OBS browser sources, never to runner or administrative actions.
create table test_broadcasts (
  season_id uuid primary key references seasons on delete cascade,
  runner_id uuid not null unique references runners on delete cascade,
  ticket uuid not null unique default gen_random_uuid(),
  expires_at timestamptz not null,
  ready_set uuid references sets on delete set null,
  video jsonb
);
