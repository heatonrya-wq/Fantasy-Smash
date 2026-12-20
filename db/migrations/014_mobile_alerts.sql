-- Independent opt-in. Existing vote endpoints keep receiving only ballot openings.
create table mobile_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  created_at timestamptz not null default now()
);
create index mobile_push_user on mobile_push_subscriptions(user_id);
create table mobile_push_delivery (
  subscription_id uuid references mobile_push_subscriptions on delete cascade,
  kind text not null,
  event_id uuid not null,
  attempts int not null default 1,
  next_attempt timestamptz not null,
  expires_at timestamptz not null,
  sent boolean not null default false,
  primary key (subscription_id, kind, event_id)
);
create index mobile_push_expiry on mobile_push_delivery(expires_at);
