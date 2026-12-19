-- Fantasy Smash v1 schema. Every game-specific row carries game_id.

-- Game catalog
create table games (
  id             text primary key,
  name           text not null,
  runtime        text not null,
  level_min      smallint not null,
  level_max      smallint not null,
  default_config jsonb not null default '{}'
);

create table characters (
  id          uuid primary key default gen_random_uuid(),
  game_id     text not null references games,
  slug        text not null,
  name        text not null,
  internal_id integer,
  cpu_allowed boolean not null default true,
  unique (game_id, slug)
);

create table stages (
  id          uuid primary key default gen_random_uuid(),
  game_id     text not null references games,
  slug        text not null,
  name        text not null,
  internal_id integer,
  has_hazards boolean not null default false,
  unique (game_id, slug)
);

create table items (
  id          uuid primary key default gen_random_uuid(),
  game_id     text not null references games,
  slug        text not null,
  name        text not null,
  internal_id integer,
  unique (game_id, slug)
);

create table moves (
  game_id     text not null references games,
  internal_id integer not null,
  name        text not null,
  primary key (game_id, internal_id)
);

-- Season setup
create table seasons (
  id             uuid primary key default gen_random_uuid(),
  game_id        text not null references games,
  number         integer not null,
  name           text not null,
  phase          text not null check (phase in ('setup','drafting','regular','playoffs','complete')),
  regular_weeks  smallint not null,
  playoff_rounds smallint not null,
  starts_on      date not null,
  config         jsonb not null,
  unique (game_id, number)
);

create table season_weeks (
  id           uuid primary key default gen_random_uuid(),
  season_id    uuid not null references seasons,
  week_number  smallint not null,
  phase        text not null check (phase in ('regular','playoffs')),
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  finalized_at timestamptz,
  unique (season_id, week_number)
);

create table conferences (
  id        uuid primary key default gen_random_uuid(),
  season_id uuid not null references seasons,
  name      text not null
);

create table divisions (
  id            uuid primary key default gen_random_uuid(),
  conference_id uuid not null references conferences,
  name          text not null
);

create table fighters (
  id           uuid primary key default gen_random_uuid(),
  season_id    uuid not null references seasons,
  character_id uuid not null references characters,
  level        smallint not null,
  unique (season_id, character_id)
);

-- CPU teams
create table cpu_teams (
  id                uuid primary key default gen_random_uuid(),
  season_id         uuid not null references seasons,
  division_id       uuid not null references divisions,
  name              text not null,
  short_name        text not null,
  colors            jsonb not null default '{}',
  logo_url          text,
  walkout_music_url text
);

create table cpu_team_memberships (
  id          uuid primary key default gen_random_uuid(),
  cpu_team_id uuid not null references cpu_teams,
  fighter_id  uuid not null references fighters,
  from_week   smallint not null,
  to_week     smallint,
  joined_via  text not null check (joined_via in ('initial','trade','blind_swap'))
);
create unique index cpu_team_memberships_current on cpu_team_memberships (fighter_id) where to_week is null;

create table chemistry_snapshots (
  cpu_team_id   uuid not null references cpu_teams,
  week_number   smallint not null,
  sets_together smallint not null,
  state         text not null check (state in ('penalty','neutral','half','full')),
  level_mod     smallint not null,
  handicap_mod  smallint not null,
  primary key (cpu_team_id, week_number)
);

create table home_stage_pool_entries (
  id                     uuid primary key default gen_random_uuid(),
  cpu_team_id            uuid not null references cpu_teams,
  stage_id               uuid not null references stages,
  source_fighter_id      uuid references fighters,
  from_week              smallint not null,
  to_week                smallint,
  protected_through_week smallint
);

create table item_ownerships (
  id          uuid primary key default gen_random_uuid(),
  season_id   uuid not null references seasons,
  item_id     uuid not null references items,
  cpu_team_id uuid not null references cpu_teams,
  from_week   smallint not null,
  to_week     smallint
);
create unique index item_ownerships_current on item_ownerships (season_id, item_id) where to_week is null;

create table rivalries (
  id            uuid primary key default gen_random_uuid(),
  season_id     uuid not null references seasons,
  cpu_team_id   uuid not null references cpu_teams,
  rival_team_id uuid not null references cpu_teams,
  declared_week smallint not null
);

-- Schedule and matches
create table sets (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid not null references seasons,
  week_id        uuid references season_weeks,
  kind           text not null check (kind in ('regular','playoff','exhibition')),
  playoff_round  smallint,
  home_team_id   uuid references cpu_teams,
  away_team_id   uuid references cpu_teams,
  best_of        smallint not null,
  scheduled_at   timestamptz not null,
  status         text not null check (status in ('scheduled','voting','locked','live','complete','postponed','void')),
  home_games_won smallint not null default 0,
  away_games_won smallint not null default 0,
  winner_team_id uuid references cpu_teams,
  completed_at   timestamptz
);
create index sets_week on sets (week_id);
create index sets_time on sets (scheduled_at);

create table set_locked_settings (
  set_id           uuid primary key references sets,
  locked_at        timestamptz not null,
  stage_pool       jsonb not null,
  item_ids         jsonb not null,
  item_frequency   text not null,
  fighter_mods     jsonb not null,
  rng_delay_frames integer not null
);

create table match_games (
  id              uuid primary key default gen_random_uuid(),
  set_id          uuid not null references sets,
  game_number     smallint not null,
  stage_id        uuid not null references stages,
  rng_seed        bigint,
  status          text not null check (status in ('pending','live','complete','crashed','void')),
  started_at      timestamptz,
  ended_at        timestamptz,
  duration_frames integer,
  end_reason      text check (end_reason in ('stocks','time','crash')),
  winner_team_id  uuid references cpu_teams,
  replay_key      text,
  replay_sha256   text,
  parser_version  text,
  unique (set_id, game_number)
);

create table game_participants (
  game_id         uuid not null references match_games,
  fighter_id      uuid not null references fighters,
  cpu_team_id     uuid references cpu_teams,
  port            smallint not null,
  effective_level smallint not null,
  handicap        smallint not null,
  costume         smallint,
  primary key (game_id, fighter_id)
);

create table broadcast_blocks (
  id        uuid primary key default gen_random_uuid(),
  set_id    uuid not null unique references sets,
  starts_at timestamptz not null,
  segments  jsonb not null
);

-- Stats and scoring
create table game_stat_lines (
  game_id           uuid not null references match_games,
  fighter_id        uuid not null references fighters,
  kos               smallint not null default 0,
  ko_assists        smallint not null default 0,
  stocks_lost       smallint not null default 0,
  sds               smallint not null default 0,
  team_kills        smallint not null default 0,
  stocks_remaining  smallint not null default 0,
  damage_dealt      numeric(7,1) not null default 0,
  damage_to_partner numeric(7,1) not null default 0,
  damage_taken      numeric(7,1) not null default 0,
  spike_kos         smallint not null default 0,
  item_kos          smallint not null default 0,
  last_standing     boolean not null default false,
  game_win          boolean not null default false,
  extras            jsonb not null default '{}',
  source            text not null check (source in ('slp','memory','plugin','vision','manual','mock')),
  confidence        numeric(3,2) not null default 1.0,
  primary key (game_id, fighter_id)
);

create table stock_events (
  id                uuid primary key default gen_random_uuid(),
  game_id           uuid not null references match_games,
  victim_fighter_id uuid not null references fighters,
  stock_number      smallint not null,
  death_frame       integer not null,
  death_percent     numeric(5,1),
  blast_zone        text check (blast_zone in ('top','side','bottom','star','other')),
  killer_fighter_id uuid references fighters,
  kill_move_id      integer,
  is_sd             boolean not null default false,
  is_team_kill      boolean not null default false,
  is_spike          boolean not null default false,
  item_id           uuid references items
);

create table scoring_rulesets (
  id            uuid primary key default gen_random_uuid(),
  game_id       text references games,
  name          text not null,
  version       integer not null,
  weights       jsonb not null,
  set_win_bonus numeric(5,2) not null,
  created_at    timestamptz not null default now()
);

create table fighter_set_points (
  set_id          uuid not null references sets,
  fighter_id      uuid not null references fighters,
  ruleset_id      uuid not null references scoring_rulesets,
  avg_game_points numeric(7,2) not null,
  set_win_bonus   numeric(5,2) not null,
  total           numeric(7,2) not null,
  breakdown       jsonb not null,
  primary key (set_id, fighter_id, ruleset_id)
);

create table cpu_standings (
  season_id       uuid not null references seasons,
  week_number     smallint not null,
  cpu_team_id     uuid not null references cpu_teams,
  set_wins        smallint not null,
  set_losses      smallint not null,
  games_won       smallint not null,
  games_lost      smallint not null,
  division_rank   smallint not null,
  conference_rank smallint not null,
  seed            smallint,
  clinch          text check (clinch in ('division','wildcard','bye','eliminated')),
  primary key (season_id, week_number, cpu_team_id)
);

-- Users and fantasy
create table users (
  id             uuid primary key default gen_random_uuid(),
  auth_subject   text not null unique,
  handle         text not null unique,
  display_name   text not null,
  avatar_url     text,
  email_verified boolean not null default false,
  phone_verified boolean not null default false,
  status         text not null default 'active' check (status in ('active','suspended','deleted')),
  settings       jsonb not null default '{}',
  created_at     timestamptz not null default now()
);

create table leagues (
  id                  uuid primary key default gen_random_uuid(),
  season_id           uuid not null references seasons,
  name                text not null,
  visibility          text not null check (visibility in ('public','private')),
  invite_code         text unique,
  max_teams           smallint not null check (max_teams between 2 and 12),
  roster_size         smallint not null,
  starters            smallint not null,
  draft_type          text not null check (draft_type in ('snake','auction')),
  draft_at            timestamptz,
  auction_budget      integer,
  trade_deadline_week smallint not null default 8,
  trade_veto          boolean not null,
  playoff_teams       smallint not null,
  regular_weeks       smallint not null,
  commissioner_id     uuid not null references users,
  status              text not null check (status in ('forming','drafting','active','playoffs','complete')),
  created_at          timestamptz not null default now()
);

create table fantasy_teams (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references leagues,
  user_id         uuid not null references users,
  name            text not null,
  logo_url        text,
  draft_slot      smallint,
  waiver_priority smallint not null,
  joined_at       timestamptz not null default now(),
  unique (league_id, user_id)
);

create table drafts (
  league_id    uuid primary key references leagues,
  status       text not null check (status in ('scheduled','live','paused','complete')),
  current_pick smallint not null default 1,
  pick_seconds smallint not null default 90,
  started_at   timestamptz,
  completed_at timestamptz
);

create table draft_picks (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references leagues,
  round           smallint not null,
  pick_number     smallint not null,
  fantasy_team_id uuid not null references fantasy_teams,
  fighter_id      uuid references fighters,
  bid_amount      integer,
  autopicked      boolean not null default false,
  made_at         timestamptz,
  unique (league_id, pick_number)
);

create table draft_queues (
  fantasy_team_id uuid not null references fantasy_teams,
  fighter_id      uuid not null references fighters,
  rank            smallint not null,
  primary key (fantasy_team_id, fighter_id)
);

create table roster_entries (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references leagues,
  fantasy_team_id uuid not null references fantasy_teams,
  fighter_id      uuid not null references fighters,
  acquired_via    text not null check (acquired_via in ('draft','waiver','trade')),
  acquired_at     timestamptz not null,
  released_at     timestamptz
);
create unique index roster_entries_exclusive on roster_entries (league_id, fighter_id) where released_at is null;

create table lineup_slots (
  fantasy_team_id uuid not null references fantasy_teams,
  week_number     smallint not null,
  fighter_id      uuid not null references fighters,
  slot            text not null check (slot in ('starter','bench')),
  primary key (fantasy_team_id, week_number, fighter_id)
);

create table fantasy_matchups (
  id           uuid primary key default gen_random_uuid(),
  league_id    uuid not null references leagues,
  week_number  smallint not null,
  kind         text not null check (kind in ('regular','playoff')),
  home_team_id uuid not null references fantasy_teams,
  away_team_id uuid not null references fantasy_teams,
  home_points  numeric(8,2),
  away_points  numeric(8,2),
  winner_id    uuid references fantasy_teams
);

create table waiver_claims (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references leagues,
  fantasy_team_id uuid not null references fantasy_teams,
  add_fighter_id  uuid not null references fighters,
  drop_fighter_id uuid references fighters,
  week_number     smallint not null,
  status          text not null check (status in ('pending','won','lost','cancelled','invalid')),
  created_at      timestamptz not null default now(),
  processed_at    timestamptz
);

create table owner_trades (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references leagues,
  proposer_id     uuid not null references fantasy_teams,
  counterparty_id uuid not null references fantasy_teams,
  status          text not null check (status in ('proposed','accepted','vetoed','rejected','cancelled','completed','expired')),
  proposed_at     timestamptz not null default now(),
  accepted_at     timestamptz,
  veto_deadline   timestamptz,
  completed_at    timestamptz
);

create table owner_trade_items (
  trade_id     uuid not null references owner_trades,
  from_team_id uuid not null references fantasy_teams,
  fighter_id   uuid not null references fighters,
  primary key (trade_id, fighter_id)
);

create table owner_trade_vetoes (
  trade_id        uuid not null references owner_trades,
  fantasy_team_id uuid not null references fantasy_teams,
  cast_at         timestamptz not null default now(),
  primary key (trade_id, fantasy_team_id)
);

-- Voting
create view current_shares as
select distinct ft.user_id, m.cpu_team_id, re.fighter_id
from roster_entries re
join fantasy_teams ft on ft.id = re.fantasy_team_id
join cpu_team_memberships m on m.fighter_id = re.fighter_id and m.to_week is null
join users u on u.id = ft.user_id
where re.released_at is null and u.status = 'active' and u.email_verified and u.phone_verified;

create table vote_windows (
  id          uuid primary key default gen_random_uuid(),
  season_id   uuid not null references seasons,
  cpu_team_id uuid not null references cpu_teams,
  set_id      uuid references sets,
  cadence     text not null check (cadence in ('game_day','weekly')),
  opens_at    timestamptz not null,
  closes_at   timestamptz not null,
  status      text not null check (status in ('scheduled','open','closed','applied'))
);

create table vote_eligibility (
  window_id uuid not null references vote_windows,
  user_id   uuid not null references users,
  shares    smallint not null,
  primary key (window_id, user_id)
);

create table vote_questions (
  id         uuid primary key default gen_random_uuid(),
  window_id  uuid not null references vote_windows,
  type       text not null check (type in ('stage_ban','stage_protect','item_roster','item_frequency',
               'cpu_trade_approve','blind_swap_entry','rival','team_name','team_colors','walkout_music')),
  prompt     text not null,
  params     jsonb not null default '{}',
  result     jsonb,
  applied_at timestamptz
);

create table vote_options (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null references vote_questions,
  label       text not null,
  value       jsonb not null
);

create table ballots (
  question_id uuid not null references vote_questions,
  user_id     uuid not null references users,
  option_id   uuid not null references vote_options,
  weight      smallint not null,
  cast_at     timestamptz not null default now(),
  primary key (question_id, user_id)
);

create table cpu_trades (
  id                     uuid primary key default gen_random_uuid(),
  season_id              uuid not null references seasons,
  kind                   text not null default 'trade' check (kind = 'trade'),
  team_a_id              uuid not null references cpu_teams,
  team_b_id              uuid not null references cpu_teams,
  fighter_a_id           uuid not null references fighters,
  fighter_b_id           uuid not null references fighters,
  approval_a_question_id uuid references vote_questions,
  approval_b_question_id uuid references vote_questions,
  status                 text not null check (status in ('proposed','approved','rejected','completed')),
  effective_week         smallint
);

-- Force trades are blind swaps: teams vote a fighter into the week's pool;
-- the round executes only if 2+ teams entered, shuffling so no team gets its own fighter back.
create table blind_swap_rounds (
  id          uuid primary key default gen_random_uuid(),
  season_id   uuid not null references seasons,
  week_number smallint not null,
  status      text not null check (status in ('open','executed','cancelled')),
  executed_at timestamptz,
  unique (season_id, week_number)
);

create table blind_swap_entries (
  round_id            uuid not null references blind_swap_rounds,
  cpu_team_id         uuid not null references cpu_teams,
  fighter_id          uuid not null references fighters,
  entry_question_id   uuid not null references vote_questions,
  received_fighter_id uuid references fighters,
  primary key (round_id, cpu_team_id)
);

-- Predictions
create table prediction_ledger (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users,
  season_id  uuid not null references seasons,
  delta      integer not null,
  reason     text not null check (reason in ('grant','stake','payout','refund','adjustment')),
  ref_id     uuid,
  created_at timestamptz not null default now()
);

create table predictions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references users,
  set_id       uuid not null references sets,
  pick_team_id uuid references cpu_teams,
  stake        integer not null check (stake > 0),
  status       text not null check (status in ('open','won','lost','refunded')),
  payout       integer,
  created_at   timestamptz not null default now(),
  unique (user_id, set_id)
);

-- Awards and social
create table awards (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users,
  season_id  uuid not null references seasons,
  league_id  uuid references leagues,
  fighter_id uuid references fighters,
  kind       text not null check (kind in ('trophy','ring','playoff_badge','title','flair','pickem_badge','prediction_badge')),
  tier       text,
  data       jsonb not null default '{}',
  awarded_at timestamptz not null default now()
);

create table league_messages (
  id         uuid primary key default gen_random_uuid(),
  league_id  uuid not null references leagues,
  user_id    uuid references users,
  kind       text not null check (kind in ('chat','announcement')),
  body       text not null,
  created_at timestamptz not null default now()
);

create table notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references users,
  kind       text not null,
  data       jsonb not null,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);

-- Runner and ops
create table runners (
  id                uuid primary key default gen_random_uuid(),
  name              text not null unique,
  game_id           text not null references games,
  host              text not null,
  runtime_build     text not null,
  game_image_sha256 text not null,
  status            text not null check (status in ('online','busy','offline','maintenance')),
  last_heartbeat_at timestamptz,
  api_token_hash    text not null
);

create table runner_jobs (
  id           uuid primary key default gen_random_uuid(),
  runner_id    uuid references runners,
  kind         text not null check (kind in ('league_set','exhibition','sim_batch')),
  set_id       uuid references sets,
  status       text not null check (status in ('queued','claimed','running','complete','failed','cancelled')),
  attempts     smallint not null default 0,
  claimed_at   timestamptz,
  heartbeat_at timestamptz,
  finished_at  timestamptz,
  error        text
);

create table runner_events (
  id      bigserial primary key,
  job_id  uuid not null references runner_jobs,
  at      timestamptz not null default now(),
  type    text not null,
  game_id uuid references match_games,
  data    jsonb not null default '{}'
);

create table audit_log (
  id        bigserial primary key,
  actor_id  uuid references users,
  action    text not null,
  entity    text not null,
  entity_id uuid,
  before    jsonb,
  after     jsonb,
  at        timestamptz not null default now()
);
