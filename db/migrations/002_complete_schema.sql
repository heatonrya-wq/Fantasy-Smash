-- Tables from the data model doc that 001 left out, plus runtime helpers.

create table stat_definitions (
  key         text not null,
  game_id     text references games,
  name        text not null,
  description text
);
create unique index stat_definitions_key on stat_definitions (key, coalesce(game_id, '*'));

create table fighter_week_points (
  season_id   uuid not null references seasons,
  week_number smallint not null,
  fighter_id  uuid not null references fighters,
  ruleset_id  uuid not null references scoring_rulesets,
  points      numeric(7,2) not null,
  primary key (season_id, week_number, fighter_id, ruleset_id)
);

create table playoff_bracket_slots (
  season_id   uuid not null references seasons,
  round       smallint not null,
  slot        smallint not null,
  cpu_team_id uuid references cpu_teams,
  seed        smallint,
  set_id      uuid references sets,
  primary key (season_id, round, slot)
);

create table fantasy_standings (
  league_id       uuid not null references leagues,
  week_number     smallint not null,
  fantasy_team_id uuid not null references fantasy_teams,
  wins            smallint not null,
  losses          smallint not null,
  ties            smallint not null,
  points_for      numeric(9,2) not null,
  points_against  numeric(9,2) not null,
  rank            smallint not null,
  primary key (league_id, week_number, fantasy_team_id)
);

create table prediction_balances (
  user_id   uuid not null references users,
  season_id uuid not null references seasons,
  balance   integer not null check (balance >= 0),
  primary key (user_id, season_id)
);

create table exhibition_polls (
  id      uuid primary key default gen_random_uuid(),
  set_id  uuid not null references sets,
  type    text not null check (type in ('characters','stage','items')),
  options jsonb not null,
  results jsonb,
  source  text not null default 'twitch_chat'
);

create table user_unlocks (
  user_id     uuid not null references users,
  unlock_key  text not null,
  source      text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, unlock_key)
);

create table sim_batches (
  id           uuid primary key default gen_random_uuid(),
  season_id    uuid references seasons,
  game_id      text not null references games,
  config       jsonb not null,
  games_target integer not null,
  games_done   integer not null default 0,
  status       text not null check (status in ('queued','running','complete','failed')),
  created_at   timestamptz not null default now()
);

create table sim_results (
  batch_id    uuid not null references sim_batches,
  matchup_key text not null,
  games       integer not null,
  side_a_wins integer not null,
  stat_means  jsonb not null,
  primary key (batch_id, matchup_key)
);

create table fighter_projections (
  season_id     uuid not null references seasons,
  fighter_id    uuid not null references fighters,
  week_number   smallint not null,
  projected_pts numeric(7,2) not null,
  sim_batch_id  uuid references sim_batches,
  primary key (season_id, fighter_id, week_number)
);

alter table runner_jobs add column sim_batch_id uuid references sim_batches;

-- Fighters per side for a set, frozen when settings lock (rosters change via trades and blind swaps).
alter table set_locked_settings add column home_fighters jsonb not null default '[]';
alter table set_locked_settings add column away_fighters jsonb not null default '[]';

-- Which fantasy league week a fantasy matchup belongs to maps 1:1 to the season week.
create index fantasy_matchups_week on fantasy_matchups (league_id, week_number);
create index roster_entries_team on roster_entries (fantasy_team_id) where released_at is null;
create index ballots_question on ballots (question_id);
create index game_stat_lines_fighter on game_stat_lines (fighter_id);
create index fighter_set_points_fighter on fighter_set_points (fighter_id);

-- One ballot weight snapshot per window; shares count once per account per fighter.
create or replace view user_team_shares as
select user_id, cpu_team_id, count(distinct fighter_id)::int as shares
from current_shares
group by user_id, cpu_team_id;

-- Options keep the order they were offered in; ties in a tally go to the earlier option.
alter table vote_options add column position smallint not null default 0;
