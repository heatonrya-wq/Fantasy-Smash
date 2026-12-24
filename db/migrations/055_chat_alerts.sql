-- Alerts when an AI owner writes in league chat. Times here are real ones, in test seasons too.
-- Who has a league's chat or draft open, so they get no alert about what they are reading.
create table chat_open (
  user_id uuid references users on delete cascade,
  league_id uuid references leagues on delete cascade,
  at timestamptz not null,
  primary key (user_id, league_id)
);
-- The newest line each device was told of, for each league.
create table chat_push (
  subscription_id uuid references mobile_push_subscriptions on delete cascade,
  league_id uuid references leagues on delete cascade,
  told_to timestamptz,
  told_at timestamptz not null,
  primary key (subscription_id, league_id)
);
