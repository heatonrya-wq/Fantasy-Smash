-- The YouTube lives the site asks a match PC to make: one for each match night, and one for a streamed test season or practice match.
-- Only videos listed here are ever changed, ended or deleted on the channel.
create table youtube_lives (
  id            uuid primary key default gen_random_uuid(), -- also written in the video's description, so a PC finds a live it made before it could say so
  kind          text not null check (kind in ('night','test','practice')),
  season_id     uuid references seasons on delete set null, -- the test season
  set_ids       uuid[] not null default '{}', -- the night's matches. A night that moves is known by them
  starts_at     timestamptz not null,
  title         text not null,
  video         text unique,
  state         text not null default 'wanted' check (state in ('wanted','ready','live','ending','ended','removing','removed')),
  on_youtube    jsonb, -- the title and time YouTube has
  error         text,
  tried_at      timestamptz,
  claimed_by    uuid references runners on delete set null,
  claimed_until timestamptz,
  ending_at     timestamptz,
  created_at    timestamptz not null
);
create index youtube_lives_open on youtube_lives (state) where state not in ('ended','removed');

alter table runners add column youtube jsonb; -- whether this PC is signed in to YouTube, as it said last
