-- Fans vote on the songs of their team's home stages (Ryan, December 22, 2026).
-- Only songs the game itself plays on a stage are listed. Internal IDs are the game's own, as text: Ultimate's are hashes.
create table stage_songs (
  id          uuid primary key default gen_random_uuid(),
  stage_id    uuid not null references stages,
  internal_id text not null,
  name        text not null,
  position    smallint not null,
  unique (stage_id, internal_id)
);
alter table vote_questions drop constraint vote_questions_type_check;
alter table vote_questions add constraint vote_questions_type_check check (type in ('stage_ban','stage_protect','item_roster','item_frequency',
  'cpu_trade_approve','blind_swap_entry','rival','team_name','team_colors','walkout_music','smash_ball','stage_music'));
-- The song drawn for each stage a game could be on: {"1": {"<stage id>": "<song id>"}}
alter table set_locked_settings add column songs jsonb not null default '{}';
-- The song that played, once the match PC says it set it. Null when the game picked for itself.
alter table match_games add column song_id uuid references stage_songs;
