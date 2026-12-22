-- Large automatic test seasons: what an admin asked for, how far the run is, and its report. One run for each test season.
create table test_runs (
  season_id   uuid primary key references seasons,
  plan        jsonb not null,                 -- leagues, seed, pages, speed
  status      text not null default 'ready' check (status in ('ready','running','waiting','paused','stopped','failed','complete')),
  wants       text check (wants in ('pause','stop')), -- what the admin asked a running run to do
  real_sets   uuid[] not null default '{}',   -- matches the match PC plays in the real game
  waiting_set uuid references sets,           -- the real match the run is waiting for
  progress    jsonb not null default '{}',
  report      jsonb,
  started_at  timestamptz,
  updated_at  timestamptz not null default now()
);
