-- Seasons of the later games were set up with Melee's match times in their settings, though their matches are at other times. The
-- playoffs, the calendar editor and the guide use the settings. Only seasons whose matches really are at the new times change.
update seasons s set config = jsonb_set(s.config, '{slotTimesEt}', t.times)
from (values ('smash4-3ds', '["16:00","16:30","17:00"]'::jsonb), ('smash4', '["17:30","18:00","18:30"]'), ('smash-remix', '["20:30","21:00","21:30"]'),
  ('ssb64', '["20:30","21:00","21:30"]'), ('brawl', '["22:00","22:30","23:00"]')) t(game, times)
where s.game_id = t.game and s.config->'slotTimesEt' = '["19:00","19:30","20:00"]'
  and exists (select 1 from sets where season_id = s.id and kind = 'regular')
  and not exists (select 1 from sets where season_id = s.id and kind = 'regular' and not t.times ? to_char(scheduled_at at time zone 'America/New_York', 'HH24:MI'));
