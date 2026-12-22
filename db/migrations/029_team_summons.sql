-- Teams are dealt their own Pokémon and Assist Trophies (docs/pokemon-assists-plan.md). They live beside the items, so ownership, swap
-- votes and waivers work for them as they are. The lists themselves come from apps/api/src/seed/summons, written when the API starts.
alter table items add column kind text not null default 'item' check (kind in ('item','pokemon','assist'));
-- What can come out in a locked match: [{ id, owner: 'home' | 'away' | null }]. Nobody's are used only when a team's own can't appear.
alter table set_locked_settings add column summons jsonb not null default '[]';
