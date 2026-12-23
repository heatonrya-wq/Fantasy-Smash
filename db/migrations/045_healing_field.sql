-- Ultimate's own name for item kind 17. The slug stays, so seasons that use it keep it. A new database gets the name from the catalog.
update items set name = 'Healing Field' where game_id = 'ultimate' and slug = 'team-healer';
