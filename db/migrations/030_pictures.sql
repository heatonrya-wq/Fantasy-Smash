-- Pictures admins upload: team logos and fighter pictures. They live in the database, so backups include them.
create table pictures (
  id uuid primary key default gen_random_uuid(),
  sha256 text not null unique,
  type text not null check (type in ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  bytes bytea not null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now()
);
