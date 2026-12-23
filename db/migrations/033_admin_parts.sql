-- What an admin may change: null for everything, or some of 'teams', 'matches', 'season' and 'site' (apps/api/src/domain/adminParts.ts).
alter table users add column admin_parts text[] check (admin_parts <@ array['teams','matches','season','site'] and cardinality(admin_parts) > 0);
-- The site's owner. Other admins can't change or suspend them. Only the owner can hand this on.
alter table users add column is_owner boolean not null default false;
create unique index one_owner on users (is_owner) where is_owner;
-- The first admin was made by whoever set the site up.
update users set is_owner = true where id = (select id from users where is_admin and status = 'active' and auth_subject not like 'test:%' order by created_at, id limit 1);
