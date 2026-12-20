-- One editorial selection per week. Null selects the last eligible match.
alter table season_weeks
  add column headline_set uuid references sets(id) on delete set null,
  add column headline_title varchar(80) not null default '',
  add column holiday_special boolean not null default false;
