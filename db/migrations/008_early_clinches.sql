-- Before the regular season ends, a team can be sure of a playoff spot without knowing yet if it comes from the division or the wildcard.
alter table cpu_standings drop constraint cpu_standings_clinch_check;
alter table cpu_standings add constraint cpu_standings_clinch_check check (clinch in ('division','wildcard','bye','playoff','eliminated'));
