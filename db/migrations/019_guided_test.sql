-- A guided test season: test owners vote, trade and manage their teams, and an admin can steer what happens.
-- test_run holds what the admin has steered. Null means an ordinary test season, or a real one.
alter table seasons add column test_run jsonb;

-- What happened in a guided test season, in plain words.
create table test_log (
  id        bigserial primary key,
  season_id uuid not null references seasons on delete cascade,
  at        timestamptz not null,
  kind      text not null,
  text      text not null,
  why       text,
  href      text,
  forced    boolean not null default false
);
create index test_log_season on test_log (season_id, id desc);
