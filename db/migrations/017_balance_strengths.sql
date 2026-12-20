-- New strengths for seasons that haven't started (Ryan, December 20, 2026). See docs/balance-testing.md.
-- The home boost goes from a quarter of a handicap step to three sixteenths. Chemistry effects that still match the old defaults
-- are dropped, so the new defaults in domain/cpuLeague.ts apply. Values an admin chose are kept.
update seasons set config = jsonb_set(config, '{homeHandicap}', '0.1875')
where phase in ('setup','drafting') and config->'homeHandicap' = '0.25'::jsonb;

update seasons set config = jsonb_set(config, '{chemistry}', (config->'chemistry') - array(
  select key from jsonb_each(config->'chemistry') where key in ('halfHandicap','fullHandicap','fullLevels') and value = '1'::jsonb))
where phase in ('setup','drafting') and jsonb_typeof(config->'chemistry') = 'object';
