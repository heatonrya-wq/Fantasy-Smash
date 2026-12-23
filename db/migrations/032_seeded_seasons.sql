-- Seasons the seed has made. Each is made once: one an admin deletes stays deleted, and one an admin makes with the same number is left alone.
-- season_id is only a note of which season it was. It has no foreign key, so deleting the season keeps the row.
create table seeded_seasons (
  game_id   text not null,
  number    integer not null,
  season_id uuid, -- null when a season with this number was already there, or was deleted before this table existed
  seeded_at timestamptz not null default now(),
  primary key (game_id, number)
);

with standard (game_id, number, name) as (values
  ('melee', 1, 'Season 1'), ('melee', 2, 'Season 2'), ('smash-remix', 1, 'Smash Remix Season 1'), ('brawl', 1, 'Brawl Season 1'),
  ('smash4', 1, 'Smash 4 Season 1'), ('smash4-3ds', 1, 'Smash 4 for 3DS Season 1'), ('ultimate', 1, 'Ultimate Season 1'))
insert into seeded_seasons (game_id, number, season_id)
select d.game_id, d.number, s.id from standard d left join seasons s on s.game_id = d.game_id and s.number = d.number
where s.id is not null
  -- Deleted since the last start, under its own name or a new one.
  or exists (select 1 from audit_log a where a.action = 'season.delete' and (a.before->>'name' = d.name
    or exists (select 1 from audit_log r where r.action = 'season.name' and r.entity_id = a.entity_id and r.before->>'name' = d.name)));
