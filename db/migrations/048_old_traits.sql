-- Extra traits were bundled on December 23, 2026: 25 of them went into others. Ultimate seasons that were past setup keep the ones they had.
update seasons set config = config || '{"oldTraits": true}' where game_id = 'ultimate' and config ? 'manager' and phase in ('drafting','regular','playoffs');
