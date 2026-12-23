// Nobody votes in a manager season, so no page of one may speak of votes. In a fantasy season the same pages still do.
// The pages are rendered as they are, with a pretend API behind them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createElement, type ReactNode } from 'react';
import { renderToReadableStream } from 'react-dom/server.edge';

process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY = 'test';
const js = (code: string) => `data:text/javascript,${encodeURIComponent(code)}`;
register(js(`const stand = ${JSON.stringify({
  'next/headers': js('export const cookies = async () => new Map(); export const headers = async () => new Headers();'),
  'next/cache': js('export const revalidatePath = () => {};'),
  '@clerk/nextjs/server': js(`export const auth = async () => ({ getToken: async () => 'token' });`),
})};
export const resolve = (name, context, next) => stand[name] ? { url: stand[name], shortCircuit: true } : name.endsWith('.css') ? { url: 'data:text/javascript,', shortCircuit: true } : next(name, context);`));

const none = { items: [], pokemon: [], assists: [] }, at = '2027-01-06T00:02:00Z';
const stage = (id: string, name: string) => ({ id, name, has_hazards: false, source_fighter_id: 'f1', songs: [{ id: 'g1', name: 'Main Theme', chance: null, played: 0 }, { id: 'g2', name: 'Menu', chance: null, played: 0 }] });
const fighter = (id: string, name: string, team: string) => ({ id, name, character: name, slug: 'mario', game: 'melee', level: 7, cpu_team_id: team, season_id: 's', season_points: 0, seasonPoints: 0, log: [], home: { id: `h-${id}`, name: `Home of ${name}`, songs: [{ id: 'g1', name: 'Main Theme' }, { id: 'g2', name: 'Menu' }] } });
const set = { id: 'm', season_id: 's', week: 2, kind: 'regular', status: 'scheduled', scheduled_at: at, best_of: 3, home_team_id: 'a', away_team_id: 'c', home_name: 'Riptide', away_name: 'Sky Comets', home_games_won: 0, away_games_won: 0, winner_team_id: null, overrides: {}, headliner: null, playoff_round: null, playoff_rounds: 1, odds: { home: 0.6, away: 0.4 }, settings: null, games: [], points: [] };

/** The pretend API. `owner` is whether the signed-in person runs Riptide. */
function api(managed: boolean, owner: boolean, singles = false, secret = false) {
  const config = { bestOfPlayoff: 5, wildcardsPerConference: 1, gameDayVote: { opensMinutesBefore: 15, closesMinutesBefore: 2 }, ...(singles ? { singles: true } : {}), ...(managed ? { manager: { owners: 2, squads: 1 }, managerSize: singles ? 1 : 2 } : {}) };
  const season = { id: 's', game_id: 'melee', number: 1, name: 'Winter', phase: 'regular', starts_on: '2027-01-04', regular_weeks: 4, playoff_rounds: 1, currentWeek: 2, paused: false, test_now: null, config, mode: managed ? 'manager' : 'fantasy' };
  const fighters = [fighter('f1', 'Mario', 'a'), fighter('f2', 'Luigi', 'a'), fighter('f3', 'Peach', 'c'), fighter('f4', 'Bowser', 'c')].filter(f => !singles || ['f1', 'f3'].includes(f.id));
  const team = (id: string, name: string) => ({ id, season_id: 's', name, short_name: name, colors: { primary: '#ff5a67' }, division: 'East', conference: 'North', week: 2, fighters: secret ? [] : fighters.filter(f => f.cpu_team_id === id), homePool: secret ? [] : [stage(`h-${id}`, `${name} Hall`)], items: secret ? [] : [{ id: 'i1', name: 'Bat' }], rivals: [{ rival_team_id: 'c', name: 'Sky Comets', declared_week: 1 }], schedule: [set], logo_url: null });
  const rows = [['a', 'Riptide'], ['c', 'Sky Comets']].map(([id, name], i) => ({ id, name, short_name: name, colors: { primary: '#ff5a67' }, conference: 'North', division: 'East', wins: 1, losses: 0, gamesWon: 2, gamesLost: 0, divisionRank: i + 1, conferenceRank: i + 1, clinch: null }));
  const league = { id: 'l', season_id: 's', name: 'Big League', manager: managed, status: 'active', max_teams: 2, roster_size: 2, starters: 2, playoff_teams: 0, regular_weeks: 4, currentWeek: 2, commissioner_id: 'bob', draft_at: null, teams: [{ id: 'o', name: 'Ann’s teams', handle: 'ann', user_id: 'u' }, { id: 'p', name: 'Bob’s teams', handle: 'bob', user_id: 'bob' }], standings: [] };
  const things = (id: string) => ({ ...none, fighters: fighters.filter(f => f.cpu_team_id === id) });
  const week = { now: '2027-01-05T12:00:00Z', season: { id: 's', name: 'Winter', status: 'active', week: 2, openWeek: 2, weeks: 4, playoffRounds: 1, teamSize: 2, fightersLockAt: null }, you: { owner: 'o', name: 'Ann’s teams', wins: 1, losses: 0, place: 1, teams: ['a'] }, todo: [],
    plan: { version: 1, locked: false, locksAt: at, teams: [{ team: 'a', name: 'Riptide', fighters: ['f1', 'f2'], ...none, homesOut: [] }], leftOut: [], unplaced: things('x') },
    matches: [{ id: 'm', at, locksAt: '2027-01-06T00:00:00Z', locked: false, status: 'scheduled', team: 'a', home: true, against: { team: 'c', name: 'Sky Comets', owner: 'p' }, version: 0, choices: { protect: 'h-f1' }, can: ['songs', 'rival', 'protect', 'itemFrequency', 'smashBalls'] }],
    yours: things('a'), free: things('x'), trades: [], claims: [], owners: [{ owner: 'o', name: 'Ann’s teams', computer: false, place: 1, wins: 1, losses: 0, points: 9, owns: things('a'), teams: [{ team: 'a', name: 'Riptide' }] }, { owner: 'p', name: 'Bob’s teams', computer: true, place: 2, wins: 0, losses: 1, points: 3, owns: things('c'), teams: [{ team: 'c', name: 'Sky Comets' }] }] };
  const answers: Record<string, unknown> = {
    '/v1/seasons': [season], '/v1/seasons/s': season, '/v1/seasons/s/standings': rows, '/v1/seasons/s/schedule': [set], '/v1/seasons/s/fighters': fighters, '/v1/look': {}, '/v1/live': { state: 'none', video: null },
    '/v1/seasons/s/owners': [{ id: 'o', name: 'Ann’s teams', computer: false, wins: 1, losses: 0, points: 9, teams: ['a'] }, { id: 'p', name: 'Bob’s teams', computer: true, wins: 0, losses: 1, points: 3, teams: ['c'] }],
    '/v1/cpu-teams/a': team('a', 'Riptide'), '/v1/cpu-teams/c': team('c', 'Sky Comets'), '/v1/sets/m': set, ...Object.fromEntries(fighters.map(f => [`/v1/fighters/${f.id}`, f])),
    '/v1/cpu-teams/a/item-votes': { shares: 2, closes: at, items: [{ id: 'i1', name: 'Bat', owner: 'a', team: 'Riptide' }], questions: [], history: [] },
    '/v1/me': { id: 'u', handle: 'ann', displayName: 'Ann', avatarUrl: null, isAdmin: false, emailVerified: true, teams: owner ? [{ id: 'o', name: 'Ann’s teams', league_id: 'l', league_name: 'Big League', season_id: 's', manager: managed }] : [] },
    '/v1/me/votes/count': { pending: 3 }, '/v1/me/votes/history': [], '/v1/vote-windows': [], '/v1/me/votes/push': { publicKey: null },
    '/v1/me/notifications': [{ id: 'n', created_at: at, read_at: null, kind: 'announcement', data: { leagueId: 'l', leagueName: 'Big League', body: 'Welcome.' } }],
    '/v1/leagues/l': league, '/v1/leagues/l/matchups': [], '/v1/leagues/l/draft': null, '/v1/leagues': [], '/v1/manager/week': week, '/v1/manager/keys': [],
    '/v1/fantasy-teams/o': { id: 'o', league_id: 'l', season_id: 's', user_id: 'u', name: 'Ann’s teams', handle: 'ann', week: 2, weekPoints: 0, roster: [] },
  };
  // A stage page: the owner's pick or the shareholder's ballot goes to the person looking, and to nobody else.
  const venue = { id: 'h-f1', slug: 'battlefield', name: 'Battlefield' }, tunes = [{ id: 'g1', name: 'Main Theme' }, { id: 'g2', name: 'Menu' }];
  answers['/v1/games/melee/items'] = []; answers['/v1/games/melee/stages'] = [venue];
  answers['/v1/seasons/s/stages/h-f1'] = { ...venue, game_id: 'melee', manager: managed, songs: tunes, homes: [{ team_id: 'a', fighter: fighters[0], songs: managed ? [] : tunes.map((t, i) => ({ ...t, chance: i, played: 0 })) }], games: [] };
  answers['/v1/seasons/s/stages/h-f1/mine'] = !owner ? {} : managed ? { owner: 'o', idle: ['Luigi'], picks: [{ week: 2, fighters: [{ id: 'f1', name: 'Mario' }], song: 'g2', locked: false, matches: [{ id: 'm', team: 'a', version: 0, songs: { 'h-f1': 'g2' }, at, against: 'Sky Comets', locksAt: '2027-01-06T00:00:00Z', locked: false }] }] }
    : { votes: [{ id: 'q', team_id: 'a', closes_at: at, myOptionId: null, options: [{ id: 'x', song: 'g1' }, { id: 'y', song: 'g2' }] }] };
  globalThis.fetch = (async (url: string | URL) => {
    const path = new URL(url).pathname;
    // Week 1 can't be planned any more, but its last match is still open.
    if (path === '/v1/manager/week' && new URL(url).searchParams.get('week') === '1') return Response.json({ ...week, season: { ...week.season, week: 1 }, matches: [{ ...week.matches[0], id: 'm1', at: '2027-01-05T23:30:00Z' }] });
    return path in answers ? answers[path] === null ? new Response('{}', { status: 404 }) : Response.json(answers[path]) : new Response(JSON.stringify({ error: 'not_found', path }), { status: 404 });
  }) as typeof fetch;
}

async function text(node: ReactNode) {
  let failed: unknown;
  const { PathnameContext } = await import('next/dist/shared/lib/hooks-client-context.shared-runtime.js') as any, { AppRouterContext } = await import('next/dist/shared/lib/app-router-context.shared-runtime.js') as any;
  const stream = await renderToReadableStream(createElement(AppRouterContext.Provider, { value: { refresh() {}, push() {} } }, createElement(PathnameContext.Provider, { value: '/' }, node)), { onError: e => { failed = e; } });
  await stream.allReady;
  const html = (await new Response(stream).text()).replaceAll('<!-- -->', '');
  if (failed) throw failed;
  return html;
}
/** The page, or the address it sends you to. */
async function open(file: string, params: object = {}, query: object = {}): Promise<string> {
  const { default: Page } = await import(file);
  try { return await text(await Page({ params: Promise.resolve(params), searchParams: Promise.resolve(query) })); } catch (e) {
    const digest = String((e as { digest?: string }).digest ?? '');
    if (digest.startsWith('NEXT_REDIRECT')) return `to ${digest.split(';')[2]}`;
    throw e;
  }
}
/** What people read, hover cards and labels for screen readers included. Addresses don't count. */
const read = (html: string) => html.replace(/ (?:href|action|class|id|name|src)="[^"]*"/g, '');
const VOTE = /\bvot(e|es|ed|er|ers|ing)\b/i;

const PAGES: Array<[string, string, object?, object?]> = [
  ['home', '../app/page'], ['a team', '../app/teams/[id]/page', { id: 'a' }], ['another team', '../app/teams/[id]/page', { id: 'c' }], ['a fighter', '../app/fighters/[id]/page', { id: 'f1' }], ['a match', '../app/sets/[id]/page', { id: 'm' }],
  ['the inbox', '../app/notifications/page'], ['the league', '../app/leagues/[id]/page', { id: 'l' }], ['the standings', '../app/standings/page'], ['the schedule', '../app/schedule/page'], ['the leagues', '../app/leagues/page'], ['the stages', '../app/stages/page'], ['a stage', '../app/stages/[id]/page', { id: 'h-f1' }],
];
const SECTIONS = ['overview', 'getting-started', 'your-week', 'roster-moves', 'playoffs', 'scoring', 'fighter-league', 'stages-items', 'chemistry', 'watching', 'faq'];

for (const [who, owner] of [['an owner', true], ['somebody else', false]] as const) test(`a manager season never speaks of votes to ${who}`, async () => {
  api(true, owner);
  const { Tabs } = await import('../components/nav');
  const seen: Array<[string, string]> = [['the menus', await text(createElement(Tabs))]];
  for (const [name, file, params, query] of PAGES) seen.push([name, await open(file, params, query)]);
  for (const s of SECTIONS) seen.push([`How to Play, ${s}`, await open('../app/about/[[...section]]/page', { section: [s] })]);
  if (owner) for (const tab of ['plan', 'matches']) seen.push([`Manage teams, ${tab}`, await open('../app/leagues/[id]/manage/page', { id: 'l' }, { tab })]);
  api(true, owner, true); // everyone alone, where the team's page is the fighter's
  seen.push(['a fighter alone', await open('../app/fighters/[id]/page', { id: 'f1' })]);
  for (const [name, html] of seen) { assert.doesNotMatch(html, /^to /, name); assert.doesNotMatch(read(html), VOTE, name); assert.doesNotMatch(html, /href="\/votes|\/items"/, name); }
});

test('an owner chooses where the choice is shown, and nobody else learns of it', async () => {
  api(true, true);
  const { Tabs } = await import('../components/nav'), menus = await text(createElement(Tabs));
  assert.equal(menus.match(/href="\/leagues\/l\/manage"[^>]*>(?:<svg.*?<\/svg>)?My Teams/g)?.length, 2, 'on the computer and on the phone');
  assert.match(await open('../app/leagues/[id]/page', { id: 'l' }), /2 owners · 2 fighters each</, 'nobody starts or sits out');
  const match = await open('../app/sets/[id]/page', { id: 'm' });
  assert.match(match, /Your choices/); assert.match(match, /Protect<select/); assert.match(match, /Songs<\/summary>/);
  assert.match(await open('../app/teams/[id]/page', { id: 'a' }), /manage\?tab=matches">Match choices/);
  assert.doesNotMatch(await open('../app/teams/[id]/page', { id: 'c' }), /Match choices|Week plan/, 'not their team');
  assert.match(await open('../app/page'), /Week plan/);
  assert.match(await open('../app/stages/[id]/page', { id: 'h-f1' }), /Mario: Menu/);
  // Match choices begin with the matches still open this week, and the plan with the next week that can be planned.
  assert.match(await open('../app/page'), /Week 1<\/div>.*href="\/sets\/m1"/s);
  const manage = '../app/leagues/[id]/manage/page', shown = /aria-label="Week (\d)"[^>]*aria-current|aria-current="page"[^>]*aria-label="Week (\d)"/;
  assert.equal((await open(manage, { id: 'l' }, { tab: 'matches' })).match(shown)?.slice(1).join(''), '1');
  assert.equal((await open(manage, { id: 'l' })).match(shown)?.slice(1).join(''), '2');
  assert.equal(await open('../app/votes/page'), 'to /leagues/l/manage');
  assert.equal(await open('../app/teams/[id]/items/page', { id: 'a' }), 'to /leagues/l/manage');
  assert.equal(await open('../app/teams/[id]/items/page', { id: 'c' }), 'to /teams/c');
  assert.equal(await open('../app/fantasy-teams/[id]/page', { id: 'o' }), 'to /leagues/l/manage');
  assert.equal(await open('../app/leagues/[id]/roster/page', { id: 'l' }), 'to /leagues/l/manage');
  assert.equal(await open('../app/about/[[...section]]/page', { section: ['voting'] }), 'to /about/your-week');
  assert.doesNotMatch(match, /win chance|60%/i);
  api(true, false);
  assert.doesNotMatch(await open('../app/sets/[id]/page', { id: 'm' }), /Your choices|Protect/);
  assert.equal(await open('../app/votes/page'), 'to /leagues');
  assert.doesNotMatch(await open('../app/stages/[id]/page', { id: 'h-f1' }), /Your song|song-pick/);
});

test('a fantasy season still has its votes', async () => {
  api(false, true);
  const { Tabs } = await import('../components/nav'), menus = await text(createElement(Tabs));
  assert.equal(menus.match(/href="\/votes"/g)?.length, 2); assert.match(menus, /My Votes \(3\)/); assert.doesNotMatch(menus, /My Teams/);
  assert.match(await open('../app/page'), /Votes \(3\)/);
  assert.match(await open('../app/teams/[id]/page', { id: 'a' }), /Item votes/);
  assert.match(await open('../app/teams/[id]/items/page', { id: 'a' }), /<h1[^>]*>Item votes<\/h1>/);
  assert.match(await open('../app/votes/page'), /<h1>My Votes<\/h1>/);
  assert.match(await open('../app/notifications/page'), /Vote alerts/);
  assert.match(await open('../app/stages/[id]/page', { id: 'h-f1' }), /Your vote/);
  assert.match(await open('../app/about/[[...section]]/page', { section: ['voting'] }), /Your shares/);
  assert.doesNotMatch(await open('../app/sets/[id]/page', { id: 'm' }), /Your choices|win chance|60%/i);
  assert.match(await open('../app/leagues/[id]/page', { id: 'l' }), /2 rostered, 2 starting/);
  api(false, true, true);
  assert.match(await open('../app/fighters/[id]/page', { id: 'f1' }), /Item votes/);
});

test('what a team brings is left out until it is known, without empty boxes', async () => {
  api(true, false, false, true);
  assert.doesNotMatch(await open('../app/sets/[id]/page', { id: 'm' }), /undefined|CPU level|Possible stages|Before the set|>Items</);
  assert.doesNotMatch(await open('../app/teams/[id]/page', { id: 'c' }), /undefined|>Fighters<|Home stages|Team items/);
  api(true, false);
  assert.match(await open('../app/sets/[id]/page', { id: 'm' }), /Possible stages/); assert.match(await open('../app/teams/[id]/page', { id: 'c' }), /Home stages/);
});

test('rule words and the admin pages follow the season', async () => {
  const { GLOSSARY, term, TERMS } = await import('../lib/terms'), { menuFor } = await import('../lib/admin-pages');
  for (const k of ['rival', 'bench', 'stageVotes', 'smashBalls'] as const) { assert.doesNotMatch(term(k, true).meaning, VOTE, k); assert.match(term(k).meaning, /vote/i, k); assert.ok(SECTIONS.includes(term(k, true).page), k); }
  assert.equal(term('level', true), TERMS.level); assert.equal(term('sd', true), GLOSSARY.sd);
  const pages = (managed: boolean) => menuFor(null, managed).flatMap(([, list]) => list.map(([p]) => p));
  assert.ok(pages(false).includes('votes')); assert.ok(!pages(true).includes('votes')); assert.equal(pages(true).length, pages(false).length - 1);
});

test('a finished match shows the level each fighter played at', async () => {
  const was = { ...set }, point = (fighter_id: string) => ({ fighter_id, set_id: 'm', avg_game_points: 5, set_win_bonus: 0, total: 5 }), pay = { levels: 2 };
  const line = (fighter_id: string) => ({ fighter_id, kos: 1, ko_assists: 0, sds: 0, team_kills: 0, stocks_remaining: 1, damage_dealt: 90 });
  Object.assign(set, { status: 'complete', home_games_won: 2, winner_team_id: 'a', points: ['f1', 'f3'].map(point), games: [{ id: 'g', game_number: 1, stage: 'Battlefield', winner_team_id: 'a', duration_frames: 60, end_reason: null, lines: ['f1', 'f3'].map(line), events: [] }],
    settings: { item_frequency: 'medium', item_ids: [], home_fighters: ['f1', 'f2'], away_fighters: ['f3', 'f4'], traits: { f1: { id: 1, name: 'Giant', type: 'attack', level: 3, extras: [], pay } }, fighter_mods: { f1: { level: 5, effectiveLevel: 5 }, f3: { level: 7, effectiveLevel: 7 } } } });
  try {
    api(true, false);
    const html = await open('../app/sets/[id]/page', { id: 'm' });
    const levels = [...html.matchAll(/<tr><td>.*?<\/td>/g)].map(m => m[0].replace(/<[^>]+>/g, '').trim());
    assert.deepEqual(levels, ['MarioL5', 'PeachL7', 'PeachL7', 'MarioL5'], 'the points, then the game with the visitors first');
  } finally { Object.assign(set, was); }
});
