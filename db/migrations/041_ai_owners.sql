-- AI owners of a manager season (docs/ai-owners.md, step M.10). Which character a seat plays, and a Claude owner's notebook.
-- What an AI owner remembers is read from the trades, claims and results themselves, so it can't be misremembered and a corrected result corrects it.
create table ai_owners (
  fantasy_team_id uuid primary key references fantasy_teams on delete cascade,
  league_id       uuid not null references leagues,
  kind            text not null default 'computer' check (kind in ('computer','claude')),
  character       text not null,
  unique (league_id, character)
);
create table ai_notebooks (
  fantasy_team_id uuid primary key references fantasy_teams on delete cascade,
  body            text not null default '' check (length(body) <= 4000),
  version         integer not null default 1,
  saved_at        timestamptz not null
);
