-- Points an admin adds to or takes from a fantasy team in one week, on top of what its starters score.
create table fantasy_adjustments (
  fantasy_team_id uuid not null references fantasy_teams on delete cascade,
  week_number     smallint not null,
  points          numeric(6,2) not null,
  primary key (fantasy_team_id, week_number)
);
-- Someone who can't write in league chats. Everything else still works for them.
alter table users add column muted boolean not null default false;
