// Season settings that can't work are refused, with a line that says why. A season that already breaks a rule keeps working.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { many, one } from '../src/db.js';
import { league } from './league.js';

test('new seasons', { timeout: 180_000 }, async () => {
  const L = await league(), { db, edit, refuse } = L, base = { name: 'New', startsOn: '2027-09-01', gameId: 'melee' };
  try {
    const no = await L.call('POST', '/admin/seasons/new', 'boss', { ...base, teams: 14 });
    assert.deepEqual([no.s, no.b.error, no.b.said, no.b.message], [400, 'too_few_characters', true, 'Only 26 characters: 13 teams of 2 at most']);
    for (const [startsOn, code] of [['2027-02-30', 'bad_date'], ['9998-01-06', 'start_too_far'], ['2026-11-10', 'start_in_past']] as const) await refuse('POST', '/seasons/new', { ...base, startsOn }, code);
    // Smash 64 has test seasons only, and copying one doesn't get around that.
    const n64 = await edit('POST', '/seasons/new', { name: 'N64', gameId: 'ssb64', test: true });
    await refuse('POST', '/seasons/new', { name: 'N64', startsOn: base.startsOn, fromSeason: n64.id }, 'bad_game');
    // Four big teams in Ultimate once failed on the playoffs. A roster never needs more fighters than there are.
    const { id } = await edit('POST', '/seasons/new', { ...base, gameId: 'ultimate', teams: 4, teamSize: 3 }), { config } = await one(db.pool, 'select config from seasons where id = $1', [id]);
    assert.equal(config.fighterCount, 12);
    const shapes = await edit('GET', '/seasons/shapes'), own = shapes.sources[`season:${id}`];
    assert.ok(own.rosters.every((r: number, i: number) => r * (i + 2) <= 12), JSON.stringify(own.rosters));
    assert.ok(shapes.playing.some((s: any) => s.id === L.season.id) && !shapes.playing.some((s: any) => s.id === n64.id));
    // The form and the season count the same items: what brings out teams' own Pokémon is nobody's.
    const items = (await edit('GET', `/seasons/${(await edit('POST', '/seasons/new', base)).id}/editor`)).items.length;
    assert.equal(shapes.games.melee.items, items);
    // A season whose first week has begun can't open any more. Ultimate plays every night, so this one starts on Monday the 6th.
    L.setNow(new Date('2027-09-06T12:00:00Z'));
    await refuse('POST', `/seasons/${id}/open`, {}, 'start_in_past');
  } finally { await L.close(); }
});

test('changes to a season', { timeout: 180_000 }, async () => {
  const L = await league(), { db, season, edit, refuse } = L, S = `/seasons/${season.id}`, put = (config: object) => db.pool.query('update seasons set config = config || $2::jsonb where id = $1', [season.id, config]);
  try {
    await refuse('PATCH', `${S}/rules`, { baseHandicap: 9, homeHandicap: 1 }, 'handicap_too_high');
    await refuse('PATCH', `${S}/settings`, { 'playoffRules.baseHandicap': 9, 'playoffRules.homeHandicap': 1 }, 'handicap_too_high');
    await refuse('PATCH', `${S}/settings`, { 'show.pregame': 60, 'show.between': 90 }, 'bad_show_times');
    await refuse('PATCH', `${S}/settings`, { 'playoffs.from': 'season', 'playoffs.teams': 14 }, 'division_too_small');
    // This one was saved before there was a rule. It can change everything else, but not make it worse.
    await put({ baseHandicap: 9, homeHandicap: 2 });
    await edit('PATCH', `${S}/rules`, { stocks: 3 });
    await edit('PATCH', `${S}/settings`, { 'votes.rivals': false });
    await refuse('PATCH', `${S}/rules`, { homeHandicap: 3 }, 'handicap_too_high');
    await edit('PATCH', `${S}/rules`, { homeHandicap: 0 });

    // The same for playoffs too big for the season, a match too short for the teams and rosters nobody could fill.
    const { config } = await one(db.pool, 'select config from seasons where id = $1', [season.id]), now = await L.view(), one1 = now.teams[0];
    await put({ playoffs: { from: 'season', teams: 32 }, lineup: { who: 'turns', playAll: false }, bestOfRegular: 1, fantasy: { sizes: { 4: { rosterSize: 13 } } } });
    for (const page of ['editor', 'tools', 'changes']) await edit('GET', `${S}/${page}`);
    await edit('GET', '/seasons/shapes');
    await edit('PATCH', `/cpu-teams/${one1.id}`, { divisionId: now.divisions.find((d: any) => d.id !== one1.divisionId).id });
    await edit('PATCH', `${S}/teams`, { teams: { [one1.id]: { divisionId: one1.divisionId } } });
    await edit('PATCH', `${S}/settings`, { 'votes.rivals': true, 'playoffs.bracket': 'fixed' });
    await edit('PATCH', `${S}/rules`, { stocks: 4 });
    await edit('PATCH', `${S}/calendar`, { regularWeeks: 11 });
    await edit('PUT', `${S}/divisions`, { conferences: (await edit('GET', `${S}/tools`)).conferences.map((c: any, i: number) => ({ ...c, name: i ? c.name : 'Renamed' })) });
    await edit('PATCH', `${S}/settings`, { 'playoffs.teams': 6 });
    await db.pool.query('update seasons set config = $2 where id = $1', [season.id, config]);

    // One match's own handicaps follow the same rule.
    const [own] = await many(db.pool, 'select id from sets where season_id = $1 order by scheduled_at', [season.id]);
    await refuse('PATCH', `/sets/${own.id}`, { overrides: { baseHandicap: 9, homeHandicap: 1 } }, 'handicap_too_high');
    await edit('PATCH', `/sets/${own.id}`, { overrides: { baseHandicap: 9, homeHandicap: 0 } });

    // Two teams trade divisions in one save.
    const { teams } = await L.view(), a = teams[0], b = teams.find((t: any) => t.divisionId !== a.divisionId);
    await edit('PATCH', `${S}/teams`, { teams: { [a.id]: { divisionId: b.divisionId }, [b.id]: { divisionId: a.divisionId } } });
    // Emptying a division that way is refused.
    const gone = teams.filter((t: any) => t.divisionId === a.divisionId && t.id !== a.id), to = b.divisionId;
    await refuse('PATCH', `${S}/teams`, { teams: Object.fromEntries([...gone, b].map((t: any) => [t.id, { divisionId: to }])) }, 'division_too_small');

    // A draft in the past would start at once.
    const l = await L.ok('POST', '/v1/leagues', 'boss', { seasonId: season.id, name: 'League', visibility: 'public', maxTeams: 4, teamName: 'Mine' });
    await refuse('PATCH', `/leagues/${l.id}`, { draftAt: '2026-11-09T00:00:00Z' }, 'draft_in_past');
    assert.equal((await L.call('PATCH', `/v1/leagues/${l.id}`, 'boss', { draftAt: '2026-11-09T00:00:00Z' })).b.error, 'draft_in_past');
    await edit('PATCH', `/leagues/${l.id}`, { draftAt: '2026-11-15T00:00:00Z' });

    // Match times keep their own rules, and say so.
    const [m] = await many(db.pool, 'select id from sets where season_id = $1 order by scheduled_at', [season.id]);
    const late = await L.call('PATCH', `/admin/sets/${m.id}`, 'boss', { scheduledAt: '2028-01-01T00:00:00Z' });
    assert.deepEqual([late.b.error, late.b.said], ['outside_season', true]);
  } finally { await L.close(); }
});
