-- When the current pick runs out of time. Null unless the draft is live.
alter table drafts add column pick_deadline timestamptz;
update drafts set pick_deadline = now() + make_interval(secs => pick_seconds) where status = 'live';

-- The worker looks for expired picks every couple of seconds.
create index drafts_live on drafts (pick_deadline) where status = 'live';
