-- AI owners speak through Claude (docs/ai-owners.md, step M.13). Written lines take over whenever a call can't be made.
create table ai_calls (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references leagues on delete cascade,
  fantasy_team_id uuid not null references fantasy_teams on delete cascade,
  at              timestamptz not null default clock_timestamp(),   -- the real clock, which the monthly bill goes by
  place           text not null,
  occasion        text not null,
  model           text not null,
  tokens_in       integer, tokens_cached integer, tokens_written integer, tokens_out integer,
  dollars         numeric(10,6) not null,                           -- the most it can cost until it is over, then what it did cost
  outcome         text not null default 'open',
  given           jsonb                                             -- what the character was told, kept two weeks to trace a leak. Never a key
);
create index ai_calls_at on ai_calls (at);
create index ai_calls_league on ai_calls (league_id, place, at);

-- How a person talks to an AI owner. What it feels is worked out from these, so a deleted message is forgotten too.
create table ai_remarks (
  message_id      uuid not null references league_messages on delete cascade,
  fantasy_team_id uuid not null references fantasy_teams on delete cascade,   -- the AI owner it was said to
  by_id           uuid not null references fantasy_teams on delete cascade,
  tone            text not null check (tone in ('rude','nice','sorry','plain')),
  pick            integer,
  at              timestamptz not null,                             -- on the season's clock
  primary key (message_id, fantasy_team_id)
);
create index ai_remarks_to on ai_remarks (fantasy_team_id, by_id, at);

alter table ai_lines drop constraint ai_lines_place_check;
alter table ai_lines add constraint ai_lines_place_check check (place in ('offer','chat','show','draft'));
alter table ai_lines add column mood text not null default 'calm' check (mood in ('calm','pleased','annoyed','gloating')), add column pick integer;

-- Why an AI owner took a fighter. Only that character is ever told.
create table ai_pick_reasons (
  pick_id         uuid primary key references draft_picks on delete cascade,
  why             jsonb not null
);
-- ai_seconds: how long a computer waits before its pick. talked_pick and talked_at: how far the AI owners have followed the draft.
-- real_time: a test season's draft with a person in it. Its season's clock moves with real time while it is live; beat_at is when it last did.
alter table drafts add column real_time boolean not null default false, add column beat_at timestamptz;
alter table drafts add column ai_seconds integer not null default 0, add column talked_pick integer not null default 0, add column talked_at timestamptz not null default clock_timestamp();
