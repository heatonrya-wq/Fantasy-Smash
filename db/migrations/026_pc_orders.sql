-- What an admin asks a match PC to do from the website, and what the PC last said about itself.
create table pc_orders (
  id         bigint generated always as identity primary key,
  runner_id  uuid not null references runners,
  kind       text not null,
  data       jsonb not null default '{}', -- never a stream key
  by_user    uuid references users,
  created_at timestamptz not null,
  taken_at   timestamptz,
  done_at    timestamptz,
  error      text
);
create index pc_orders_waiting on pc_orders (runner_id, id) where taken_at is null;
alter table runners add column pc_state jsonb, add column pc_state_at timestamptz;
