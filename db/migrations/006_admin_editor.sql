-- Everything a match needs is copied when its settings lock, so later edits can't change a match partway through.
alter table set_locked_settings add column rules jsonb;
alter table set_locked_settings add column characters jsonb;

-- Admins can put two fighters on each other's teams.
alter table cpu_team_memberships drop constraint cpu_team_memberships_joined_via_check;
alter table cpu_team_memberships add constraint cpu_team_memberships_joined_via_check check (joined_via in ('initial','trade','blind_swap','admin'));

-- Checked at the end of each statement, so two fighters can trade characters in one update.
alter table fighters drop constraint fighters_season_id_character_id_key;
alter table fighters add constraint fighters_season_id_character_id_key unique (season_id, character_id) deferrable;

-- Votes on a match that was moved, changed or cancelled.
alter table vote_windows drop constraint vote_windows_status_check;
alter table vote_windows add constraint vote_windows_status_check check (status in ('scheduled','open','closed','applied','cancelled'));

-- The season a change belongs to, and the later change that undid it.
alter table audit_log add column season_id uuid references seasons;
alter table audit_log add column undone_by bigint references audit_log;
create index audit_log_season on audit_log (season_id, id desc);
