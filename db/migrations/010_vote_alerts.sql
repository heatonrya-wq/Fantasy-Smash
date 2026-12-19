-- One subscription per browser endpoint. Delete queued deliveries on sign-out/unsubscribe.
create table vote_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users on delete cascade,
  endpoint text not null unique,
  keys jsonb not null
);
create index vote_push_user on vote_push_subscriptions(user_id);
create table vote_push_queue (
  subscription_id uuid references vote_push_subscriptions on delete cascade,
  notification_id uuid references notifications on delete cascade,
  window_id uuid not null references vote_windows on delete cascade,
  attempts int not null default 0,
  next_attempt timestamptz not null default now(),
  primary key (subscription_id, notification_id)
);

-- Questions and eligibility are committed together. Notify once for the initial
-- set of questions, then separately when a shareholder adds a proposal.
create function enqueue_vote_alert() returns trigger language plpgsql as $$
begin
  if new.type not in ('item_roster','cpu_trade_approve') and exists
    (select 1 from vote_questions where window_id=new.window_id and id<>new.id) then
    return new;
  end if;
  with alerts as (
    insert into notifications(user_id,kind,data)
    select e.user_id, 'vote_open', jsonb_build_object('windowId',w.id,'team',t.name,
      'questionId',new.id,'cadence',w.cadence,'closesAt',w.closes_at)
    from vote_windows w join cpu_teams t on t.id=w.cpu_team_id
    join vote_eligibility e on e.window_id=w.id
    where w.id=new.window_id and w.status='open' and e.shares>0
    returning id,user_id
  )
  insert into vote_push_queue(subscription_id,notification_id,window_id)
  select s.id,a.id,new.window_id from alerts a join vote_push_subscriptions s on s.user_id=a.user_id
  join vote_windows w on w.id=new.window_id join seasons se on se.id=w.season_id
  where se.test_now is null;
  return new;
end $$;
create trigger vote_question_alert after insert on vote_questions
  for each row execute function enqueue_vote_alert();
