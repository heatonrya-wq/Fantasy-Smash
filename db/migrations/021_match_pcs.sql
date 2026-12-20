alter table runners add column pc_priority integer check (pc_priority between 1 and 999),
  add column pc_session uuid, add column pc_until timestamptz, add column pc_active boolean not null default false;
update runners set pc_priority=1 where name='command-center';
create unique index single_active_match_pc on runners(pc_active) where pc_active;
