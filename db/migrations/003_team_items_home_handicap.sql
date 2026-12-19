-- Both teams bring their items, and only the owner can use them: item id -> 'home' or 'away'.
alter table set_locked_settings add column item_owners jsonb not null default '{}';
-- Extra handicap steps for whichever team hosts the game.
alter table set_locked_settings add column home_handicap smallint not null default 0;
