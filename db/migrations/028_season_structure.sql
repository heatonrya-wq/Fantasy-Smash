-- A team's order: who plays first when more than two fighters take turns. Null goes last, by when they joined.
alter table cpu_team_memberships add column position smallint;
-- How a locked match picks who plays each game: {who: 'turns' | 'first', playAll}. Null means they take turns and play every regular game.
alter table set_locked_settings add column lineup jsonb;
