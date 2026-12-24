-- Fighters with the trait Getting Old, which they keep for the season, and the first week they had it (docs/negative-traits.md).
create table fighter_ages (
  fighter_id uuid primary key references fighters on delete cascade,
  from_week  smallint not null
);
