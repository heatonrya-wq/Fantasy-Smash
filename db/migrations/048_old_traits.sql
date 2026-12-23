-- Extra traits were bundled on December 23, 2026: 25 of them went into others. Ultimate seasons whose draft had begun keep the ones they had.
-- A season is 'drafting' from the day it opens, so the phase alone doesn't say that.
update seasons s set config = config || '{"oldTraits": true}' where game_id = 'ultimate' and config ? 'manager'
  and (phase in ('regular','playoffs') or (phase = 'drafting' and exists (select 1 from leagues l where l.season_id = s.id and l.manager and l.status <> 'forming')));
