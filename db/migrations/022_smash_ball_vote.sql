-- Brawl: the home team's fans vote whether Smash Balls are in their home set (Ryan, December 21, 2026).
alter table vote_questions drop constraint vote_questions_type_check;
alter table vote_questions add constraint vote_questions_type_check check (type in ('stage_ban','stage_protect','item_roster','item_frequency',
  'cpu_trade_approve','blind_swap_entry','rival','team_name','team_colors','walkout_music','smash_ball'));
