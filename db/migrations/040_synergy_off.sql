-- Synergy, the new-pair penalty and blind swaps are off unless a season turns them on. Seasons that have started keep what they were
-- played with: the old defaults, written down where a season hadn't saved its own.
update seasons set config = jsonb_set(jsonb_set(config,
    '{chemistry}', '{"halfAtSets": 4, "fullAtSets": 8, "penaltySets": 4, "penaltyLevels": 1, "halfHandicap": 0.125, "fullHandicap": 0.25, "fullLevels": 0}'::jsonb || coalesce(config->'chemistry', '{}')),
    '{votes}', '{"blindSwap": true}'::jsonb || coalesce(config->'votes', '{}'))
where phase not in ('setup','drafting');
