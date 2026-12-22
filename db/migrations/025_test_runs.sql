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

-- Lookups that read whole tables until now, which shows once there are hundreds of leagues.
create index leagues_season on leagues (season_id);
create index fantasy_teams_user on fantasy_teams (user_id);
create index owner_trades_league on owner_trades (league_id);
create index owner_trade_items_trade on owner_trade_items (trade_id);
create index waiver_claims_league on waiver_claims (league_id);
create index vote_windows_season on vote_windows (season_id, status);
create index vote_windows_set on vote_windows (set_id);
create index vote_eligibility_user on vote_eligibility (user_id);
create index vote_questions_window on vote_questions (window_id);
create index vote_options_question on vote_options (question_id);
create index sets_season on sets (season_id);
