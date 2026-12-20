-- 013 skipped seasons where a practice match had been played. Practice doesn't start a season, so this does the same for those.
-- Matches are 30 minutes apart instead of 45. Only seasons that haven't started, and not matches an admin added or moved by hand.
with changed as (
  update seasons set config = jsonb_set(config, '{slotTimesEt}', '["19:00","19:30","20:00"]')
  where phase in ('setup','drafting') and config->'slotTimesEt' = '["19:00","19:45","20:30"]'::jsonb
    and not exists (select 1 from sets s where s.season_id = seasons.id and s.kind <> 'exhibition' and s.status in ('voting','locked','live','complete'))
  returning id
)
update sets s set scheduled_at = s.scheduled_at - case to_char(s.scheduled_at at time zone 'America/New_York', 'HH24:MI') when '19:45' then interval '15 minutes' else interval '30 minutes' end
from changed c
where s.season_id = c.id and s.kind <> 'exhibition' and s.status = 'scheduled'
  and to_char(s.scheduled_at at time zone 'America/New_York', 'HH24:MI') in ('19:45','20:30')
  and not exists (select 1 from audit_log a where a.entity = 'sets' and a.entity_id = s.id and a.undone_by is null
    and (a.action in ('set.add','set.replay') or (a.action = 'set.edit' and a.after ? 'scheduledAt')));
