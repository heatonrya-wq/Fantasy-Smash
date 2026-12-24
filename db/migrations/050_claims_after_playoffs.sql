-- Owners who are out of the playoffs don't claim. What was waiting is cancelled, except what an admin asked for in their place.
alter table manager_claims drop constraint manager_claims_status_check,
  add constraint manager_claims_status_check check (status in ('pending','won','lost','invalid','cancelled')),
  add column by_admin boolean not null default false;
