-- A week's special can have a time slot of its own. It is in primetime only while its headline match is still at that time,
-- so moving the match, or undoing the move, ends it. `primetime_from` is where the match was, to put it back.
alter table season_weeks
  add column primetime_at timestamptz,
  add column primetime_from timestamptz;
