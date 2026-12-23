-- What owners of a manager season choose (docs/manager-mode.md, step M.3). HIDDEN: only services/managerWeek.ts reads these tables.
-- When a match locks, its two teams' fighters, homes and things are copied to where every page and the match PC look.
create table week_plans (
  fantasy_team_id uuid not null references fantasy_teams,
  week            smallint not null,
  plan            jsonb,                         -- as saved, or null: last week's carries on
  version         integer not null default 0,
  saved_at        timestamptz,
  played          jsonb,                         -- after carrying on and drawing, fixed when the week locks
  locked_at       timestamptz,
  primary key (fantasy_team_id, week)
);
create table match_choices (
  set_id      uuid not null references sets,
  cpu_team_id uuid not null references cpu_teams,
  choices     jsonb not null default '{}',
  version     integer not null default 0,
  saved_at    timestamptz,
  played      jsonb,
  primary key (set_id, cpu_team_id)
);
