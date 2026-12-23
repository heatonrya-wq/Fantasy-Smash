-- AI owners on the show (docs/ai-owners.md, step M.12). A Claude owner writes its lines ahead, as hidden as the rest of its match choices.
alter table match_choices add column say jsonb;
-- One line for each owner and screen, whoever watches first.
alter table ai_lines add column part text;
create unique index ai_lines_show on ai_lines (set_id, fantasy_team_id, part) where part is not null;
