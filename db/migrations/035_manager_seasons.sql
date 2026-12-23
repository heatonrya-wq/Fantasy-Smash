-- Manager seasons (docs/manager-mode.md): one league, where every owner runs teams of their own.
alter table seasons add column mode text not null default 'fantasy' check (mode in ('fantasy','manager'));

-- A manager season's one league. Its places are numbered seats, so teams and schedule exist before anyone has joined:
-- whoever has a seat owns the teams with its number.
alter table leagues add column manager boolean not null default false;
create unique index one_manager_league on leagues (season_id) where manager;
alter table fantasy_teams add column seat smallint check (seat between 1 and 12);
create unique index fantasy_team_seat on fantasy_teams (league_id, seat);
alter table cpu_teams add column seat smallint check (seat between 1 and 12), add column squad smallint check (squad between 1 and 4),
  add constraint seat_and_squad check ((seat is null) = (squad is null));
create unique index cpu_team_seat on cpu_teams (season_id, seat, squad);

-- In a manager season every fighter brings their own home stage, wherever they go.
alter table fighters add column home_stage_id uuid references stages;
