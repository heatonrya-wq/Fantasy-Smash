-- Admins can use the /admin routes while signed in. Scripts use the admin token instead.
alter table users add column is_admin boolean not null default false;

-- Handles differ by more than upper and lower case, so nobody can pass for someone else.
create unique index users_handle_lower on users (lower(handle));
