# Fantasy Smash data model and APIs

Dec 18, 2026 · @Ryan

## Conventions

This is the v1 data model and API surface for the Fantasy Smash spec. It is a plan, not code; names and types will shift during the build.

- **Database:** Postgres. All timestamps are `timestamptz` in UTC. Primary keys are UUIDs (`uuid`, time-ordered v7) unless noted; catalog tables use readable text keys.
- **Multi-game:** every game-specific row carries `game_id` (`melee`, `ssb64`, `brawl`, `smash4`, `ultimate`). Characters, stages, items and moves are catalog data per game, never hard-coded.
- **Seasons scope the CPU league.** Fighters, CPU teams, divisions, schedule and votes all belong to a season, so each season can use a different game, format and layout.
- **Settings live in JSON config** at the game and season level, so per-game differences (level range, roster sizes, match format, scoring weights) need no schema change.
- **History is kept, not overwritten.** Team memberships, roster entries, stage pools and item assignments have start and end weeks or timestamps, so chemistry, trades and past standings can always be rebuilt.
- **Derived data is cached in snapshot tables** (standings, weekly points, chemistry) that background jobs rebuild from raw facts.
- **Secrets stay secret.** Per-game RNG seeds and vote results before close are never exposed by the public API.

## Data inventory

Everything the system stores, grouped by domain. Each item maps to a table in the schema sections below.

| Domain | Data |
| --- | --- |
| Game catalog | Supported games and their emulator/runtime; characters; stages (with CPU suitability and hazards); items; moves (for kill-move attribution); stat definitions per game |
| Season setup | Seasons (game, number, phase, dates, format and rules config); weeks; conferences; divisions; fighters (character + rolled level per season) |
| CPU teams | Teams and identity (name, colors, logo, walkout music); membership history (who partnered whom, from which week, via season start, trade or blind swap); chemistry snapshots per week; home stage pools with history and protections; item ownership with history; rivalries |
| Schedule and matches | Sets (regular, playoff, exhibition) with home/away, week, time, best-of, status and result; locked pre-game settings (stage pool, items, item frequency, levels, handicaps, secret RNG delay); individual games (stage, secret seed, timing, winner, end reason); game participants (fighter, port, effective level, handicap, costume) |
| Replays | Raw `.slp` files in object storage with checksum, size and parser version |
| Stats | Per-game stat line per fighter (normalized core columns + game-specific extras, source and confidence); per-stock events (death frame, %, blast zone, killer, kill move, SD, team-kill, spike, item KO) |
| Scoring and standings | Scoring rulesets (weights per stat key, set-win bonus, version); fantasy points per fighter per set with breakdown; weekly fighter points; CPU league standings per week (record, games, division/conference rank, seed, clinch); playoff bracket |
| Users | Account linked to the auth provider; handle, display name, avatar; email and phone verification; status (active, suspended); notification settings |
| Fantasy leagues | Leagues (season, size, visibility, invite code, roster/starter counts, draft type and time, trade and playoff rules, commissioner); fantasy teams (owner, name, logo, draft slot, waiver priority) |
| Draft | Draft state (status, current pick, timer, auction budget); picks and bids; each owner’s pick queue |
| Rosters and lineups | Roster entries with acquisition source and dates (exclusive per league); weekly lineups with per-fighter lock times |
| Fantasy competition | Weekly head-to-head matchups and scores; fantasy standings per week; fantasy playoff bracket |
| Transactions | Waiver claims (add, drop, priority, status); owner trades, traded fighters and veto votes |
| Voting | Vote windows (team, set, type, open/close times); questions (stage ban, stage protect, item roster, item frequency, trade approval, force trade, rival, identity, walkout music, stage song); options; ballots with weight; eligibility snapshot of each user’s shares at open; applied results |
| CPU trades | Proposed trades between CPU teams with linked approval votes, status and effective week; weekly blind swap rounds (force trades) with each entering team’s fighter, its entry vote and the team it was shuffled to |
| Predictions | Free prediction points ledger and balances per season; picks per set or exhibition; settlement |
| Exhibitions | Exhibition sets and chat-vote polls (characters, stage, items) with results |
| Awards and social | Trophies, rings, badges, titles and flair per user; unlocked stickers and emotes; league chat and system announcements; notifications |
| Broadcast | Broadcast blocks per set with segment timings; overlay state |
| Runner and ops | Runner machines (game, versions, heartbeat); jobs (league set, exhibition, simulation batch) with status and attempts; runner event log for crash recovery |
| Simulation | Simulation batches (config, game count); aggregated results by matchup, level and stage; projected fantasy points per fighter |
| Audit and moderation | Audit log of admin and sensitive actions (stat corrections, voided sets, bans) |

Season setup creates two active item ownership rows per CPU team. Items without an active ownership row for the season are on waivers. Planned item trades and waiver swaps will close and create ownership records in one transaction, preserving the two-item roster. Resolve competing waiver claims in reverse CPU standings order. Direct trades require both teams’ shareholder approval. The item voting and settlement endpoints are part of Step 2.8.

**Teams' own Pokémon and Assist Trophies** (migration 029, `services/summons.ts`, docs/pokemon-assists-plan.md) are rows in `items` with `kind` `pokemon` or `assist`, written from `apps/api/src/seed/summons` whenever the API starts. Ownership, swap votes, waivers and history use `item_ownerships`, so every query over items has to ask for the kind it wants. `seasons.config.summons` is `{pokemon: {on, each, leftOut}, assist: {...}}`; a season without it has none, and its Poké Balls and Assist Trophies are ordinary team items. While a kind is on, the item that brings it out is in every match and belongs to nobody. `set_locked_settings.summons` is `[{id, owner}]`, and the runner's job has `summons` only when that list isn't empty. Each team keeps at least one of each kind that is on.
- `PATCH /admin/seasons/{id}/summons` takes any of `{pokemon: {on, each, leftOut}, assist: {...}, redeal: true}` until the season's first match locks. `GET /admin/seasons/{id}/tools` shows them under `summons`.
- `PATCH /admin/cpu-teams/{id}` takes `summonIds`. `PATCH /admin/seasons/{id}/teams` moves them in `owners`, like items. One match's own are `overrides.summons.{kind}.{home, away}` in `PATCH /admin/sets/{id}`.

## Schema: game catalog and season setup

Catalog tables are seeded per game and rarely change. A season picks one game and holds its full rules config.

```sql
create table games (
  id              text primary key,          -- 'melee', 'ssb64', 'brawl', 'smash4', 'ultimate'
  name            text not null,
  runtime         text not null,             -- 'slippi-dolphin', 'mupen64plus', 'dolphin', 'cemu', 'switch-emu'
  level_min       smallint not null,
  level_max       smallint not null,
  default_config  jsonb not null default '{}' -- roster sizes, format, scoring defaults
);

create table characters (
  id          uuid primary key,
  game_id     text not null references games,
  slug        text not null,
  name        text not null,
  internal_id integer,                       -- the game's own character id
  cpu_allowed boolean not null default true,
  unique (game_id, slug)
);

create table stages (
  id          uuid primary key,
  game_id     text not null references games,
  slug        text not null,
  name        text not null,
  internal_id integer,
  has_hazards boolean not null default false,
  cpu_viable  boolean not null default true, -- CPUs handle it acceptably
  unique (game_id, slug)
);

create table items (
  id          uuid primary key,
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

create table stat_definitions (
  key         text not null,                 -- 'kills', 'sds', 'spike_kos', ...
  game_id     text references games,         -- null = available in every game
  name        text not null,
  description text,
  primary key (key, coalesce(game_id, '*'))  -- expression key; implement as unique index
);

create table seasons (
  id              uuid primary key,
  game_id         text not null references games,
  number          integer not null,
  name            text not null,
  phase           text not null check (phase in ('setup','drafting','regular','playoffs','complete')),
  regular_weeks   smallint not null,         -- 12 for Melee S1
  playoff_rounds  smallint not null,
  starts_on       date not null, -- the day of the first match
  config          jsonb not null,            -- format, stocks, timer, team_attack, level range,
                                             -- chemistry params, item frequency default, scoring_ruleset_id
  unique (game_id, number)
);

create table season_weeks (
  id          uuid primary key,
  season_id   uuid not null references seasons,
  week_number smallint not null,
  phase       text not null check (phase in ('regular','playoffs')),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  finalized_at timestamptz,                  -- set by the finalize-week job
  unique (season_id, week_number)
);

create table conferences (
  id        uuid primary key,
  season_id uuid not null references seasons,
  name      text not null
);

create table divisions (
  id            uuid primary key,
  conference_id uuid not null references conferences,
  name          text not null
);

create table fighters (
  id           uuid primary key,
  season_id    uuid not null references seasons,
  character_id uuid not null references characters,
  level        smallint not null,            -- rolled once per season, revealed before the draft
  unique (season_id, character_id)
);
```

Career stats for a character across seasons join `fighters` on `character_id`.

## Schema: CPU teams, schedule, sets and games

A CPU team’s current roster, home pool and items are the rows whose end week is null. Locked settings are written once per set when votes close and are what the runner plays.

```sql
create table cpu_teams (
  id           uuid primary key,
  season_id    uuid not null references seasons,
  division_id  uuid not null references divisions,
  name         text not null,                -- votable identity
  colors       jsonb not null default '{}',
  logo_url     text,
  walkout_music_url text
);

create table cpu_team_memberships (
  id          uuid primary key,
  cpu_team_id uuid not null references cpu_teams,
  fighter_id  uuid not null references fighters,
  from_week   smallint not null,
  to_week     smallint,                      -- null = current
  joined_via  text not null check (joined_via in ('initial','trade','blind_swap'))
);
-- one current team per fighter
create unique index on cpu_team_memberships (fighter_id) where to_week is null;

create table chemistry_snapshots (
  cpu_team_id    uuid not null references cpu_teams,
  week_number    smallint not null,
  sets_together  smallint not null,
  state          text not null check (state in ('penalty','neutral','half','full')),
  level_mod      smallint not null,          -- -1, 0 or +1
  handicap_mod   smallint not null,          -- 0, +1 or +2
  primary key (cpu_team_id, week_number)
);

create table home_stage_pool_entries (
  id               uuid primary key,
  cpu_team_id      uuid not null references cpu_teams,
  stage_id         uuid not null references stages,
  source_fighter_id uuid references fighters, -- the partner this stage suits; leaves with them
  from_week        smallint not null,
  to_week          smallint,
  protected_through_week smallint            -- set by a protect vote
);

create table item_ownerships (
  id          uuid primary key,
  season_id   uuid not null references seasons,
  item_id     uuid not null references items,
  cpu_team_id uuid not null references cpu_teams,
  from_week   smallint not null,
  to_week     smallint
);
create unique index on item_ownerships (season_id, item_id) where to_week is null;

create table rivalries (
  id            uuid primary key,
  season_id     uuid not null references seasons,
  cpu_team_id   uuid not null references cpu_teams,
  rival_team_id uuid not null references cpu_teams,
  declared_week smallint not null
);

create table sets (
  id             uuid primary key,
  season_id      uuid not null references seasons,
  week_id        uuid references season_weeks, -- null for exhibitions
  kind           text not null check (kind in ('regular','playoff','exhibition')),
  playoff_round  smallint,
  home_team_id   uuid references cpu_teams,    -- null for ad hoc exhibitions
  away_team_id   uuid references cpu_teams,
  best_of        smallint not null,             -- 3 regular, 5 playoff
  scheduled_at   timestamptz not null,
  status         text not null check (status in
                   ('scheduled','voting','locked','live','complete','postponed','void')),
  home_games_won smallint not null default 0,
  away_games_won smallint not null default 0,
  winner_team_id uuid references cpu_teams,
  completed_at   timestamptz
);

create table set_locked_settings (
  set_id          uuid primary key references sets,
  locked_at       timestamptz not null,
  stage_pool      jsonb not null,  -- stage ids per game number after bans and protects
  item_ids        jsonb not null,
  item_frequency  text not null,
  fighter_mods    jsonb not null,  -- per fighter: effective level, handicap (form, chemistry, training)
  rng_delay_frames integer not null -- secret; never exposed publicly
);

create table match_games (
  id               uuid primary key,
  set_id           uuid not null references sets,
  game_number      smallint not null,
  stage_id         uuid not null references stages,
  home_side_pool   boolean not null,  -- drawn from the home team's pool
  rng_seed         bigint,            -- secret
  status           text not null check (status in ('pending','live','complete','crashed','void')),
  started_at       timestamptz,
  ended_at         timestamptz,
  duration_frames  integer,
  end_reason       text check (end_reason in ('stocks','time','crash')),
  winner_team_id   uuid references cpu_teams,
  replay_key       text,              -- object storage key for the .slp
  replay_sha256    text,
  parser_version   text,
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
  id         uuid primary key,
  set_id     uuid not null references sets unique,
  starts_at  timestamptz not null,
  segments   jsonb not null           -- pregame, reveal, games, postgame timings
);
```

## Schema: stats, scoring and standings

The stat line has typed columns for the normalized stats every game reports, plus a JSON field for game-specific extras. Stock events keep kill-level detail for attribution, highlights and recomputation.

```sql
create table game_stat_lines (
  game_id            uuid not null references match_games,
  fighter_id         uuid not null references fighters,
  kos                smallint not null default 0,
  ko_assists         smallint not null default 0,
  stocks_lost        smallint not null default 0,
  sds                smallint not null default 0,
  team_kills         smallint not null default 0,
  stocks_remaining   smallint not null default 0,
  damage_dealt       numeric(7,1) not null default 0,  -- to opponents
  damage_to_partner  numeric(7,1) not null default 0,
  damage_taken       numeric(7,1) not null default 0,
  spike_kos          smallint not null default 0,
  item_kos           smallint not null default 0,
  last_standing      boolean not null default false,
  extras             jsonb not null default '{}',      -- e.g. Melee openings_per_kill, l_cancels
  source             text not null check (source in ('slp','memory','plugin','vision','manual')),
  confidence         numeric(3,2) not null default 1.0,
  primary key (game_id, fighter_id)
);

create table stock_events (
  id               uuid primary key,
  game_id          uuid not null references match_games,
  victim_fighter_id uuid not null references fighters,
  stock_number     smallint not null,
  death_frame      integer not null,
  death_percent    numeric(5,1),
  blast_zone       text check (blast_zone in ('top','side','bottom','star','other')),
  killer_fighter_id uuid references fighters,  -- last hitter; null for a clean SD
  kill_move_id     integer,                    -- moves.internal_id for this game
  is_sd            boolean not null default false,
  is_team_kill     boolean not null default false,
  is_spike         boolean not null default false,
  item_id          uuid references items       -- set for item KOs
);

create table scoring_rulesets (
  id             uuid primary key,
  game_id        text references games,        -- null = any game
  name           text not null,
  version        integer not null,
  weights        jsonb not null,               -- {"game_win":3,"kos":2,"sds":-2,...}
  set_win_bonus  numeric(5,2) not null,        -- +5, added after averaging
  created_at     timestamptz not null default now()
);

create table fighter_set_points (
  set_id          uuid not null references sets,
  fighter_id      uuid not null references fighters,
  ruleset_id      uuid not null references scoring_rulesets,
  avg_game_points numeric(7,2) not null,
  set_win_bonus   numeric(5,2) not null,
  total           numeric(7,2) not null,
  breakdown       jsonb not null,             -- points per stat key, per game
  primary key (set_id, fighter_id, ruleset_id)
);

create table fighter_week_points (
  season_id   uuid not null references seasons,
  week_number smallint not null,
  fighter_id  uuid not null references fighters,
  ruleset_id  uuid not null references scoring_rulesets,
  points      numeric(7,2) not null,          -- sum of the week's two set totals
  primary key (season_id, week_number, fighter_id, ruleset_id)
);

create table cpu_standings (
  season_id     uuid not null references seasons,
  week_number   smallint not null,
  cpu_team_id   uuid not null references cpu_teams,
  set_wins      smallint not null,
  set_losses    smallint not null,
  games_won     smallint not null,
  games_lost    smallint not null,
  division_rank smallint not null,
  conference_rank smallint not null,
  seed          smallint,                       -- once clinched
  clinch        text check (clinch in ('division','wildcard','bye','playoff','eliminated')),
  primary key (season_id, week_number, cpu_team_id)
);

create table playoff_bracket_slots (
  season_id   uuid not null references seasons,
  round       smallint not null,
  slot        smallint not null,
  cpu_team_id uuid references cpu_teams,
  set_id      uuid references sets,
  primary key (season_id, round, slot)
);
```

Team-kill and friendly-damage attribution comes from the last-hit data in the replay. Manual corrections write `source = 'manual'` and an audit log entry.

## Schema: users and fantasy leagues

Exclusive ownership is enforced by a partial unique index: a fighter can have only one open roster entry per league.

```sql
create table users (
  id              uuid primary key,
  auth_subject    text not null unique,       -- id from the auth provider
  handle          text not null unique,
  display_name    text not null,
  avatar_url      text,
  email_verified  boolean not null default false,
  phone_verified  boolean not null default false,
  status          text not null default 'active' check (status in ('active','suspended','deleted')),
  settings        jsonb not null default '{}', -- notification preferences
  created_at      timestamptz not null default now()
);

create table leagues (
  id                  uuid primary key,
  season_id           uuid not null references seasons,
  name                text not null,
  visibility          text not null check (visibility in ('public','private')),
  invite_code         text unique,
  max_teams           smallint not null check (max_teams between 2 and 12),
  roster_size         smallint not null,      -- from the league-size table
  starters            smallint not null,
  draft_type          text not null check (draft_type in ('snake','auction')),
  draft_at            timestamptz,
  auction_budget      integer,
  trade_deadline_week smallint not null default 8,
  trade_veto          boolean not null,       -- false for 2-3 team leagues
  playoff_teams       smallint not null,      -- 0, 2, 3 or 4
  regular_weeks       smallint not null,
  commissioner_id     uuid not null references users,
  status              text not null check (status in ('forming','drafting','active','playoffs','complete')),
  created_at          timestamptz not null default now()
);

create table fantasy_teams (
  id               uuid primary key,
  league_id        uuid not null references leagues,
  user_id          uuid not null references users,
  name             text not null,
  logo_url         text,
  draft_slot       smallint,
  waiver_priority  smallint not null,
  joined_at        timestamptz not null default now(),
  unique (league_id, user_id)
);

create table drafts (
  league_id      uuid primary key references leagues,
  status         text not null check (status in ('scheduled','live','paused','complete')),
  current_pick   smallint not null default 1,
  pick_seconds   smallint not null default 90,
  started_at     timestamptz,
  completed_at   timestamptz
);

create table draft_picks (
  id              uuid primary key,
  league_id       uuid not null references leagues,
  round           smallint not null,
  pick_number     smallint not null,
  fantasy_team_id uuid not null references fantasy_teams,
  fighter_id      uuid references fighters,
  bid_amount      integer,                  -- auction only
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
  id              uuid primary key,
  league_id       uuid not null references leagues,
  fantasy_team_id uuid not null references fantasy_teams,
  fighter_id      uuid not null references fighters,
  acquired_via    text not null check (acquired_via in ('draft','waiver','trade')),
  acquired_at     timestamptz not null,
  released_at     timestamptz
);
create unique index on roster_entries (league_id, fighter_id) where released_at is null;

create table lineup_slots (
  fantasy_team_id uuid not null references fantasy_teams,
  week_number     smallint not null,
  fighter_id      uuid not null references fighters,
  slot            text not null check (slot in ('starter','bench')),
  locked_at       timestamptz,             -- start of the fighter's first set that week
  primary key (fantasy_team_id, week_number, fighter_id)
);

create table fantasy_matchups (
  id            uuid primary key,
  league_id     uuid not null references leagues,
  week_number   smallint not null,
  kind          text not null check (kind in ('regular','playoff')),
  home_team_id  uuid not null references fantasy_teams,
  away_team_id  uuid not null references fantasy_teams,
  home_points   numeric(8,2),
  away_points   numeric(8,2),
  winner_id     uuid references fantasy_teams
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

create table waiver_claims (
  id               uuid primary key,
  league_id        uuid not null references leagues,
  fantasy_team_id  uuid not null references fantasy_teams,
  add_fighter_id   uuid not null references fighters,
  drop_fighter_id  uuid references fighters,
  week_number      smallint not null,
  status           text not null check (status in ('pending','won','lost','cancelled','invalid')),
  processed_at     timestamptz
);

create table owner_trades (
  id              uuid primary key,
  league_id       uuid not null references leagues,
  proposer_id     uuid not null references fantasy_teams,
  counterparty_id uuid not null references fantasy_teams,
  status          text not null check (status in
                    ('proposed','accepted','vetoed','rejected','cancelled','completed','expired')),
  proposed_at     timestamptz not null,
  accepted_at     timestamptz,
  veto_deadline   timestamptz,             -- accepted_at + 24h
  completed_at    timestamptz
);

create table owner_trade_items (
  trade_id      uuid not null references owner_trades,
  from_team_id  uuid not null references fantasy_teams,
  fighter_id    uuid not null references fighters,
  primary key (trade_id, fighter_id)
);

create table owner_trade_vetoes (
  trade_id        uuid not null references owner_trades,
  fantasy_team_id uuid not null references fantasy_teams,
  cast_at         timestamptz not null,
  primary key (trade_id, fantasy_team_id)
);
```

## Schema: voting, predictions, awards and social

Shares are derived, not stored as a balance: a user holds one share per distinct fighter on a CPU team that they roster in any active league (one share per account per fighter, however many leagues). Eligibility is snapshotted when a window opens, so roster moves mid-vote don’t change weights.

```sql
create view current_shares as
select distinct ft.user_id, m.cpu_team_id, re.fighter_id
from roster_entries re
join fantasy_teams ft on ft.id = re.fantasy_team_id
join cpu_team_memberships m on m.fighter_id = re.fighter_id and m.to_week is null
join users u on u.id = ft.user_id
where re.released_at is null
  and u.status = 'active' and u.email_verified; -- phone comes back with step 2.1

create table vote_windows (
  id          uuid primary key,
  season_id   uuid not null references seasons,
  cpu_team_id uuid not null references cpu_teams,  -- whose shareholders vote
  set_id      uuid references sets,                 -- game-day windows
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
  id         uuid primary key,
  window_id  uuid not null references vote_windows,
  type       text not null check (type in
               ('stage_ban','stage_protect','item_roster','item_frequency','cpu_trade_approve',
                'blind_swap_entry','rival','team_name','team_colors','walkout_music')),
  params     jsonb not null default '{}',   -- e.g. the opponent's pool for a ban
  result     jsonb,                         -- hidden until close
  applied_at timestamptz
);

create table vote_options (
  id          uuid primary key,
  question_id uuid not null references vote_questions,
  label       text not null,
  value       jsonb not null                -- stage id, item list, fighter id, name...
);

create table ballots (
  question_id uuid not null references vote_questions,
  user_id     uuid not null references users,
  option_id   uuid not null references vote_options,
  weight      smallint not null,            -- shares from vote_eligibility
  cast_at     timestamptz not null,
  primary key (question_id, user_id)        -- re-voting replaces the ballot
);

create table cpu_trades (
  id             uuid primary key,
  season_id      uuid not null references seasons,
  kind           text not null default 'trade' check (kind = 'trade'), -- chosen two-team swap
  team_a_id      uuid not null references cpu_teams,
  team_b_id      uuid not null references cpu_teams,
  fighter_a_id   uuid not null references fighters,  -- leaves team A
  fighter_b_id   uuid not null references fighters,  -- leaves team B
  approval_a_question_id uuid references vote_questions,
  approval_b_question_id uuid references vote_questions,
  status         text not null check (status in ('proposed','approved','rejected','completed')),
  effective_week smallint
);

-- Force trades are blind swaps: teams vote a fighter into the week's pool;
-- it executes only if 2+ teams entered, shuffling fighters so no team gets its own back.
create table blind_swap_rounds (
  id          uuid primary key,
  season_id   uuid not null references seasons,
  week_number smallint not null,
  status      text not null check (status in ('open','executed','cancelled')), -- cancelled = fewer than 2 entries
  executed_at timestamptz,
  unique (season_id, week_number)
);

create table blind_swap_entries (
  round_id         uuid not null references blind_swap_rounds,
  cpu_team_id      uuid not null references cpu_teams,
  fighter_id       uuid not null references fighters,   -- fighter sent into the pool
  entry_question_id uuid not null references vote_questions,
  received_fighter_id uuid references fighters,         -- set when executed
  primary key (round_id, cpu_team_id)
);

create table prediction_balances (
  user_id   uuid not null references users,
  season_id uuid not null references seasons,
  balance   integer not null,
  primary key (user_id, season_id)
);

create table prediction_ledger (
  id         uuid primary key,
  user_id    uuid not null references users,
  season_id  uuid not null references seasons,
  delta      integer not null,
  reason     text not null check (reason in ('grant','stake','payout','refund','adjustment')),
  ref_id     uuid,                          -- the prediction it belongs to
  created_at timestamptz not null default now()
);

create table predictions (
  id           uuid primary key,
  user_id      uuid not null references users,
  set_id       uuid not null references sets,  -- league sets and exhibitions
  pick_team_id uuid references cpu_teams,
  pick_side    text check (pick_side in ('home','away')), -- for ad hoc exhibitions
  stake        integer not null,
  status       text not null check (status in ('open','won','lost','refunded')),
  payout       integer,
  created_at   timestamptz not null default now(),
  unique (user_id, set_id)
);

create table exhibition_polls (
  id       uuid primary key,
  set_id   uuid not null references sets,
  type     text not null check (type in ('characters','stage','items')),
  options  jsonb not null,
  results  jsonb,
  source   text not null default 'twitch_chat'
);

create table awards (
  id         uuid primary key,
  user_id    uuid not null references users,
  season_id  uuid not null references seasons,
  league_id  uuid references leagues,
  fighter_id uuid references fighters,     -- for fighter playoff perks
  kind       text not null check (kind in
               ('trophy','ring','playoff_badge','title','flair','pickem_badge','prediction_badge')),
  tier       text,                         -- e.g. 'champion', 'finals', 'semis', 'playoffs', 'silver'
  data       jsonb not null default '{}',
  awarded_at timestamptz not null default now()
);

create table user_unlocks (
  user_id    uuid not null references users,
  unlock_key text not null,                -- sticker or emote id
  source     text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, unlock_key)
);

create table league_messages (
  id         uuid primary key,
  league_id  uuid not null references leagues,
  user_id    uuid references users,        -- null = system announcement
  kind       text not null check (kind in ('chat','announcement')),
  body       text not null,
  data       jsonb,
  created_at timestamptz not null default now()
);

create table notifications (
  id         uuid primary key,
  user_id    uuid not null references users,
  kind       text not null,
  data       jsonb not null,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
```

## Schema: runner, simulation and operations

The runner records every state change as an event, so after a crash it can resume a set from the last completed game.

```sql
create table runners (
  id                uuid primary key,
  name              text not null unique,
  game_id           text not null references games,
  host              text not null,
  runtime_build     text not null,          -- emulator build, pinned per season
  game_image_sha256 text not null,          -- exact ISO/ROM version
  status            text not null check (status in ('online','busy','offline','maintenance')),
  last_heartbeat_at timestamptz,
  api_token_hash    text not null
);

create table runner_jobs (
  id           uuid primary key,
  runner_id    uuid references runners,
  kind         text not null check (kind in ('league_set','exhibition','sim_batch')),
  set_id       uuid references sets,
  sim_batch_id uuid,                        -- references sim_batches
  status       text not null check (status in ('queued','claimed','running','complete','failed','cancelled')),
  attempts     smallint not null default 0,
  claimed_at   timestamptz,
  heartbeat_at timestamptz,
  finished_at  timestamptz,
  error        text
);

create table runner_events (
  id        bigserial primary key,
  job_id    uuid not null references runner_jobs,
  at        timestamptz not null default now(),
  type      text not null,                  -- booting, menus, game_started, game_ended,
                                            -- replay_uploaded, crashed, resumed
  game_id   uuid references match_games,
  data      jsonb not null default '{}'
);

create table sim_batches (
  id          uuid primary key,
  season_id   uuid references seasons,
  game_id     text not null references games,
  config      jsonb not null,               -- matchups, levels, stages, items, handicaps, count
  games_target integer not null,
  games_done  integer not null default 0,
  status      text not null check (status in ('queued','running','complete','failed')),
  created_at  timestamptz not null default now()
);

create table sim_results (
  batch_id     uuid not null references sim_batches,
  matchup_key  text not null,               -- canonical key: characters, levels, stage, items, mods
  games        integer not null,
  side_a_wins  integer not null,
  stat_means   jsonb not null,              -- mean stat line and fantasy points per fighter
  primary key (batch_id, matchup_key)
);

create table fighter_projections (
  season_id     uuid not null references seasons,
  fighter_id    uuid not null references fighters,
  week_number   smallint not null,          -- 0 = preseason / draft rankings
  projected_pts numeric(7,2) not null,
  sim_batch_id  uuid references sim_batches,
  primary key (season_id, fighter_id, week_number)
);

create table audit_log (
  id        bigserial primary key,
  actor_id  uuid references users,          -- null = system job
  action    text not null,                  -- stat_correction, void_set, ban_user, settings_override...
  entity    text not null,
  entity_id uuid,
  before    jsonb,
  after     jsonb,
  at        timestamptz not null default now()
);
```

Simulation games are not stored game by game: only the aggregates in `sim_results` are kept, so millions of simulated games don’t bloat the database.

## Public REST API

All routes are under `/v1`, return JSON and use the auth provider’s session token. Read routes for league data are public; anything that changes state needs a signed-in, verified user. Writes are rejected after the relevant lock (lineup lock, draft pick timer, vote close, trade deadline) with a clear error code.

| Area | Method and path | Purpose |
| --- | --- | --- |
| Account | `GET /me` | Profile, verification state, current leagues |
| Account | `PATCH /me` | Handle, display name, avatar, notification settings |
| Account | `GET /me/shares` | Shares held per CPU team right now |
| Account | `GET /me/notifications`, `GET /me/notifications/count`, `POST /me/notifications/read` | Up to 100, unread first. Count returns `{unread}`. Send `{ids}` with 1 to 100 notification UUIDs to mark your own as read. Returns `{updated}`. |
| Catalog | `GET /games`, `GET /games/{game}/characters`, `/stages`, `/items` | Per-game catalogs |
| Season | `GET /seasons`, `GET /seasons/{id}` | Season list and config (format, rules, weeks) |
| Season | `GET /seasons/{id}/standings?week=` | CPU standings, clinches, playoff picture |
| Season | `GET /seasons/{id}/schedule?week=&team=` | Sets with times and status |
| Season | `GET /seasons/{id}/bracket` | Fighter playoff bracket |
| CPU teams | `GET /cpu-teams/{id}` | Partners, chemistry, home pool, items, rival, identity, record |
| Fighters | `GET /seasons/{id}/fighters` | Pool with level, team, projections, ownership % |
| Fighters | `GET /fighters/{id}` | Season and career stats, game log, fantasy points |
| Sets | `GET /sets/{id}` | Locked settings (minus secrets) once locked; games, stat lines, stock events, points |
| Sets | `GET /games/{id}/replay` | Signed download URL for the `.slp` |
| Leagues | `GET /leagues?public=true&size=` | Browse public leagues with open spots |
| Leagues | `POST /leagues` | Create a league (size drives roster, starters and playoff defaults) |
| Leagues | `GET /leagues/{id}`, `PATCH /leagues/{id}` | Read; commissioner edits settings before the draft |
| Leagues | `POST /leagues/{id}/join` | Join a public league or with an invite code |
| Leagues | `DELETE /leagues/{id}/teams/{teamId}` | Leave, or commissioner removes before the draft |
| Draft | `GET /leagues/{id}/draft` | State, order, picks, timer (`secondsLeft`) |
| Draft | `POST /leagues/{id}/draft/start` | Commissioner starts early. Otherwise the draft starts itself at `draft_at`, once the league has two teams |
| Draft | `POST /leagues/{id}/draft/picks` | Make a pick (snake). Refused once the 90-second clock runs out; the worker then picks from the owner’s queue, else the highest level left |
| Draft | `POST /leagues/{id}/draft/bids` | Nominate or bid (auction) |
| Draft | `PUT /fantasy-teams/{id}/draft-queue` | Ranked autopick queue |
| Rosters | `GET /fantasy-teams/{id}` | Roster, lineup, record, waiver priority |
| Lineups | `PUT /fantasy-teams/{id}/lineups/{week}` | Set starters; locked fighters can’t move |
| Roster | `GET /leagues/{id}/transactions` | Members only. League clock, trade deadline, veto hours, priority order, rosters, own claims and league awards, own offers and reviewed trades. Returns veto counts and whether the caller voted. |
| Waivers | `GET /leagues/{id}/free-agents` | Unrostered fighters |
| Waivers | `POST /leagues/{id}/waiver-claims`, `DELETE /waiver-claims/{id}` | Submit or cancel a claim |
| Trades | `POST /leagues/{id}/trades` | Propose a fighter trade |
| Trades | `POST /trades/{id}/accept`, `/reject`, `/cancel` | Recipient accepts or rejects. Sender cancels. |
| Trades | `POST /trades/{id}/veto` | Uninvolved owners vote during the configured window (default 24 hours) |
| Competition | `GET /leagues/{id}/matchups?week=` | Head-to-head scores, live during the week |
| Competition | `GET /leagues/{id}/standings` | Fantasy standings and playoff picture |
| Social | `GET /leagues/{id}/messages`, `POST /leagues/{id}/messages` | Latest 200 messages, newest first. Public leagues allow public reads. Private reads and all posts require membership. Send `{body}` with 1 to 1000 characters. Only system events generate announcements. |
| Voting | `GET /cpu-teams/{id}/item-votes` | Signed-in team board, available items, voting weight, personal choices and recent decisions |
| Voting | `POST /cpu-teams/{id}/item-votes` | Propose one exchange using `{give, get}` item IDs. The current owner determines the second ballot or waiver status. Returns `questionId`. Cast a separate ballot to approve. |
| Voting | `GET /vote-windows` | Open eligible windows across seasons with shares, deadlines, options and the user's saved choices, season clock and weekly fighter choices. Live option totals are restricted to eligible game-day voters when enabled. |
| Voting | `GET /me/votes/count`, `GET /me/votes/history` | Unanswered question count and the latest 100 closed questions for eligible teams, with option totals and all winning choices |
| Mobile | `PUT /me/mobile-push`, `DELETE /me/mobile-push` | Signed-in browser subscription JSON or endpoint. Separate opt-in for drafts, voting deadlines, matches and results. Uses the public key from `GET /me/votes/push`. |
| Voting | `GET /me/votes/push`, `PUT /me/votes/push`, `DELETE /me/votes/push` | Read the public application key, subscribe this device or remove its endpoint |
| Voting | `GET /vote-windows/{id}` | Questions, options, the user’s weight, live tallies (tallies only if shown on stream) |
| Voting | `PUT /vote-questions/{id}/ballot` | Cast or change a ballot until close |
| Voting | `POST /cpu-teams/{id}/trade-proposals` | Use `{toTeamId, give, get}` with two fighter IDs. Both teams need an open weekly window in the same season. Proposing is separate from voting. |
| Predictions | `GET /me/predictions`, `POST /sets/{id}/predictions` | Pick and stake free points before the set locks |
| Leaderboards | `GET /leaderboards/predictions?season=` | Prediction points ranking |
| Leaderboards | `GET /leaderboards/champions?season=` | Cross-league ranking weighted by league size |
| Awards | `GET /users/{handle}` | Public profile, trophy case, rings, titles, flair |

## Realtime, runner API, admin API and background jobs

### Realtime channels (WebSocket)

| Channel | Who subscribes | Events |
| --- | --- | --- |
| `set:{id}` | Site, overlays | Status changes, stage reveal, game start/end, stock events, live fantasy points |
| `vote:{windowId}` | Shareholders, overlays | Countdown, live tallies, close, applied result |
| `league:{id}` | League members | Draft picks and timer, chat, trade proposals and vetoes, waiver results |
| `matchup:{id}` | The two owners | Live head-to-head score during the week |
| `user:{id}` | That user | Notifications, award unlocks |
| `overlay:{runnerId}` | OBS browser sources | Scene changes, matchup card data, break screens, standings ticker |

### Runner API

Machine-authenticated with each runner’s API token. The runner pulls work; the backend never pushes commands to it.

| Method and path | Purpose |
| --- | --- |
| `POST /runner/heartbeat` | Status, versions, current job |
| `POST /runner/jobs/claim` | Claim the next due job (league set first, else exhibition or simulation) |
| `GET /runner/jobs/{id}/settings` | Locked settings, including the secret RNG delay; only after lock. `songsByGame` has the song drawn for each game and stage (docs/music-votes.md) |
| `POST /runner/jobs/{id}/events` | State changes for the event log and live updates: `game_started` (with the stage), `game_failed`, `wrong_settings` |
| `POST /runner/practice`, `/runner/practice/drop` | Start a practice match between two league teams with their real settings (it never counts), or end it early |
| `POST /runner/games/{id}/replay-upload` | Get a signed upload URL for the `.slp` |
| `POST /runner/games/{id}/complete` | Winner, frames, end reason, replay checksum |
| `POST /runner/jobs/{id}/complete`, `/fail` | Finish or fail the job (retries a crashed game) |
| `POST /runner/sim-batches/{id}/results` | Upload simulation aggregates |
| `POST /runner/exhibitions/{id}/poll-results` | Chat-vote results that set the exhibition’s characters, stage and items |

### Admin API

Restricted to admins; every write lands in the audit log.

| Method and path | Purpose |
| --- | --- |
| `POST /admin/seasons` | Create a season for a game with its config |
| `POST /admin/seasons/{id}/roll-levels` | Roll and store fighter levels |
| `POST /admin/seasons/{id}/teams` | Create CPU teams, partners, divisions |
| `POST /admin/seasons/{id}/pools` | Assign home stage pools and items |
| `POST /admin/seasons/{id}/schedule` | Import the solver’s schedule |
| `POST /admin/seasons/{id}/phase` | Advance phase (drafting, regular, playoffs, complete) |
| `GET /admin/seasons/{id}/editor` | Everything the admin pages can change, with its limits |
| `PATCH /admin/fighters/{id}` | Level or character. A character trades with its current holder |
| `POST /admin/fighters/{id}/swap` | Trade teams with another fighter |
| `PATCH /admin/cpu-teams/{id}` | Name, short name, color, logo, division, home stages, items |
| `PATCH /admin/seasons/{id}/rules` | Stocks, timer, team attack, items, handicaps, best of, chemistry |
| `POST /admin/seasons/{id}/sets`, `PATCH /admin/sets/{id}` | Add a match, or change its time or teams |
| `PATCH /admin/sets/{id}` with `overrides` | Rules for one match: stocks, timer, team attack, items, length, stage for each game |
| `POST /admin/sets/{id}/void`, `/replay`, `/relock` | Cancel or replay a match, or lock it again with the latest settings |
| `GET /admin/seasons/{id}/changes`, `POST /admin/changes/{id}/undo` | Who changed what, and undo |
| `PATCH /admin/sets/{id}/result` | Correct game winners, stats or the score, or give a result to a match nobody played. Recalculates everything after it |
| `PATCH /admin/seasons/{id}/scoring` | Points for each stat, from now on or for the whole season |
| `GET /admin/seasons/{id}/tools` | Settings with their limits, calendar, divisions, chemistry, partners, points, presets |
| `PATCH /admin/seasons/{id}/settings`, `/calendar`, `/teams` | Season settings, weeks and match times, or every team in one save |
| `PUT /admin/seasons/{id}/divisions` | Conferences, divisions and which teams are in them |
| `POST /admin/seasons/{id}/levels` | Reroll or balance all levels |
| `POST /admin/seasons/{id}/pause`, `/open`, `PATCH /admin/seasons/{id}` | Pause, show a new season to everyone, rename |
| `POST /admin/seasons/new` | A season copied from another, a preset or the defaults. Optional: `teams`, `teamSize`, `characterIds`, `regularWeeks`. `test: true` makes a test season |
| `POST /admin/seasons/{id}/presets`, `.../presets/{id}/load`, `DELETE /admin/presets/{id}` | Save, load and delete presets |
| `GET /admin/seasons/{id}/test`, `POST .../test/jump`, `.../test/owners` | Test seasons: what is next, jump to it, fill leagues with test owners |
| `POST /admin/seasons/guided` | A guided test season: `fromSeason`, `weeks`, and `leagues` with `name`, `teams` and `you` |
| `GET /admin/seasons/{id}/test/guide`, `POST .../test/steer` | What is happening and why, leagues, open votes with totals, next matches; set a vote's shares, an owner's shares, a match's winner or an owner's style, or have an owner act now. Migration 019 adds `seasons.test_run` and `test_log` |
| `GET /v1/live` → `show` | The match-night show: `screen` (opening, pregame, game, break, postgame or wrapup), `until`, and what that screen needs. Null when no show is on. `?season={id}` gives an admin the same for a test season |
| `POST .../test/jump` with `to: show` | Step a test season to the next part of the stream |
| `GET /admin/seasons/{id}/leagues`, `GET`/`PATCH /admin/leagues/{id}` | Fantasy leagues and their settings |
| `POST /admin/leagues/{id}/teams`, `PATCH`/`DELETE /admin/fantasy-teams/{id}` | Fantasy teams and owners |
| `PUT /admin/leagues/{id}/rosters`, `PUT /admin/fantasy-teams/{id}/lineups/{week}` | Rosters and lineups, including final weeks |
| `PATCH /admin/draft-picks/{id}`, `POST /admin/leagues/{id}/draft/pause`, `PATCH /admin/matchups/{id}` | Draft picks, pausing a draft, matchups |
| `GET /admin/users`, `PATCH /admin/users/{id}` | Find people; names, suspension, admin role, `adminParts` (what an admin can change: some of `teams`, `matches`, `season`, `site`, or null for everything) and `isOwner`. Other admins can't change the owner, and only the owner can hand that on. A limited admin can read every admin page's data but gets `not_your_part` when changing another part (`domain/adminParts.ts`). Migration 034 makes the only admin the owner; with more than one, nobody is until `POST /admin/users/{handle}/admin` (admin token) names the first |
| `PUT /admin/announcement`, `GET /v1/announcement` | The message at the top of the site, with an optional link and times to show it from and until. `GET /admin/announcement` also gives one that isn't showing |
| `PUT /admin/look`, `GET /v1/look` | The site's name, logo, colors, menu and home page. Only what differs from the standard; `{}` resets it |
| `GET /admin/seasons/shapes` | Every game's characters, stages and items, and how each season and preset is made up, for the New season form |
| `POST /admin/pictures`, `GET /v1/pictures/{id}` | Store a team logo or fighter picture (PNG, JPEG, WebP or GIF up to 900 KB, sent as bytes) and read it back. It answers with an address, which the team or fighter is then saved with |
| `POST /admin/runners`, `POST /admin/sim-batches` | Register a runner, queue a simulation batch |
| `GET /admin/runners/connection`, `POST /admin/runners/connection` | Whether the match PC is on, what it plays, what waits and this week’s problems; or make its new code, which cuts off the old one |

### Background jobs

Run by the worker from a queue, triggered by events or a schedule.

| Job | Trigger | Does |
| --- | --- | --- |
| `open_vote_window` | Schedule | Snapshots eligibility, opens questions, notifies shareholders |
| `close_vote_window` | `closes_at` | Tallies weighted ballots, writes results, locks set settings |
| `queue_runner_job` | Set locked | Creates the league-set runner job |
| `parse_replay` | Replay uploaded | slippi-js parse into stat lines and stock events |
| `score_set` | Set complete | Fighter set points, live matchup totals |
| `finalize_week` | Week’s last set | Weekly points, fantasy matchup results, both standings, chemistry snapshots, CPU trade effects |
| `process_waivers` | After finalize\_week | Rolling-priority claims |
| `complete_owner_trade` | Veto deadline | Moves roster entries and shares, or marks vetoed |
| `settle_predictions` | Set complete | Payouts to the ledger |
| `award_perks` | Playoff rounds, season end | Trophies, rings, badges, unlocks, league announcements |
| `refresh_projections` | Sim batch complete | Fighter projections and draft rankings |
| `runner_watchdog` | Every minute | Flags stale heartbeats, re-queues stuck jobs |
| execute\_blind\_swaps | Weekly trade window closes | Cancels the round if fewer than 2 teams entered; otherwise shuffles entered fighters so no team gets its own back, moves memberships, starts chemistry penalties, queues the stream reveal |

### Command center rehearsals

Migration 016 adds `test_broadcasts`, one active test season per runner and one runner per test season. A two-minute lease uses wall time. Runner-authenticated POSTs under `/runner/rehearsal/` list eligible seasons (`list`), acquire a session (`start`), advance the clock or receive the next real job (`step`), set the private YouTube destination (`video`) and release the session (`stop`). The ordinary heartbeat renews the session with its ticket. Replay uploads and job events use the existing runner contracts. `GET /v1/rehearsal` accepts only an active read ticket in `x-show-ticket` and returns the selected test scoreboard without a video link. Public streams never receive its game statistics. The commands and screen options are documented in tools/control/README.md.
