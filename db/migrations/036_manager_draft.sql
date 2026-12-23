-- The draft and the deal of a manager season (docs/manager-mode.md, step M.2).
-- A computer owner has an account nobody can sign in to ('cpu:' and the seat). "Pick for me" picks at once, like a computer.
alter table fantasy_teams add column computer boolean not null default false, add column auto_pick boolean not null default false;
-- The first rounds can have a longer clock. pick_seconds is for the rest.
alter table drafts add column early_rounds smallint, add column early_seconds smallint,
  add constraint early_clock check ((early_rounds is null) = (early_seconds is null));

-- Items, Pokémon and Assist Trophies of owners. Fighters are in roster_entries, as in a fantasy league. Each has one owner at a time.
create table holdings (
  id              uuid primary key default gen_random_uuid(),
  league_id       uuid not null references leagues,
  fantasy_team_id uuid not null references fantasy_teams,
  item_id         uuid not null references items,
  acquired_via    text not null check (acquired_via in ('deal','claim','trade','admin')),
  acquired_at     timestamptz not null,
  released_at     timestamptz
);
create unique index holdings_exclusive on holdings (league_id, item_id) where released_at is null;
create index holdings_of on holdings (fantasy_team_id) where released_at is null;

-- Nobody reads a computer's inbox, and its account must be free to go when a draft starts over.
create function no_inbox_for_computers() returns trigger language plpgsql as $$
begin
  if exists (select 1 from users where id = new.user_id and auth_subject like 'cpu:%') then return null; end if;
  return new;
end $$;
create trigger no_inbox_for_computers before insert on notifications for each row execute function no_inbox_for_computers();
