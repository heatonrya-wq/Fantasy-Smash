-- 017 only looked for a home boost of a quarter step. Seasons made before December 19, 2026 still had the first default, a whole step.
-- Same change for those, unless an admin set the boost by hand.
update seasons set config = jsonb_set(config, '{homeHandicap}', '0.1875')
where phase in ('setup','drafting') and config->'homeHandicap' = '1'::jsonb
  and not exists (select 1 from audit_log a where a.entity = 'seasons' and a.entity_id = seasons.id and a.undone_by is null and a.action = 'season.rules' and a.after ? 'homeHandicap');
