-- Settings admins can change: one match's own rules, pausing, chemistry, nicknames, presets and an announcement.

alter table sets add column overrides jsonb not null default '{}';
alter table seasons add column paused_at timestamptz;

-- Added to the matches a pair has really played together. Counts only while both partners have the same value.
alter table cpu_team_memberships add column chemistry_offset smallint not null default 0;
alter table chemistry_snapshots alter column handicap_mod type real;

alter table fighters add column nickname text;
alter table fighters add column picture_url text;

-- True once an admin sets a league's own roster, starter or playoff sizes, so they no longer follow the league size.
alter table leagues add column custom_rules boolean not null default false;

create table presets (
  id         uuid primary key default gen_random_uuid(),
  game_id    text not null references games,
  name       text not null,
  settings   jsonb not null,
  teams      jsonb not null,
  created_by uuid references users,
  created_at timestamptz not null default now(),
  unique (game_id, name)
);

create table site_settings (
  key   text primary key,
  value jsonb not null
);

-- A test season runs on its own clock, which only an admin moves. Its matches get made-up results, and the public never sees it.
alter table seasons add column test_now timestamptz;

alter table roster_entries drop constraint roster_entries_acquired_via_check;
alter table roster_entries add constraint roster_entries_acquired_via_check check (acquired_via in ('draft','waiver','trade','admin'));
