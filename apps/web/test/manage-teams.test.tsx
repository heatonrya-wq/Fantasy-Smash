import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { OUT, placedIn, planOf, planStops, type OwnerWeek } from '../lib/manager';

const none = { items: [], pokemon: [], assists: [] }, fighter = (id: string) => ({ id, name: id, slug: id, level: 5, home: { id: `s-${id}`, name: `Home of ${id}`, songs: [] } });
const week = {
  now: '2027-01-05T12:00:00Z', season: { id: 's', name: 'S', status: 'active', week: 2, openWeek: 2, weeks: 4, playoffRounds: 1, teamSize: 2, fightersLockAt: null }, you: { owner: 'me', name: 'Ann', wins: 1, losses: 0, place: 1, teams: ['a', 'b'] }, todo: [],
  plan: { version: 3, locked: false, locksAt: '2027-01-06T00:00:00Z', teams: [{ team: 'a', name: 'Team A', fighters: ['fox', 'marth'], ...none, items: ['bat'], homesOut: ['fox'] }, { team: 'b', name: 'Team B', fighters: ['samus'], ...none, homesOut: [] }], leftOut: ['fan'], unplaced: { fighters: ['link'], ...none } },
  matches: [{ id: 'm', at: '2027-01-06T00:02:00Z', locksAt: '2027-01-06T00:00:00Z', locked: false, status: 'scheduled', team: 'a', home: false, against: { team: 'c', name: 'Team C', owner: 'bob' }, version: 1, choices: { ban: ['s-zelda'] }, can: ['songs', 'rival', 'ban'] }],
  yours: { ...none, fighters: ['fox', 'marth', 'samus', 'link'].map(fighter), items: [{ id: 'bat', name: 'Bat' }, { id: 'fan', name: 'Fan' }] }, free: { ...none, fighters: [fighter('ness')] },
  trades: [{ id: 't', from: 'bob', to: 'me', gives: ['zelda'], gets: ['fox'], status: 'offered', until: null, fromWeek: null }], claims: [],
  owners: [{ owner: 'me', name: 'Ann', computer: false, place: 1, wins: 1, losses: 0, points: 9, owns: { ...none, fighters: [fighter('fox')] }, teams: [{ team: 'a', name: 'Team A' }, { team: 'b', name: 'Team B' }] }, { owner: 'bob', name: 'Bob', computer: true, place: 2, wins: 0, losses: 1, points: 3, owns: { ...none, fighters: [fighter('zelda'), fighter('peach')] }, teams: [{ team: 'c', name: 'Team C' }] }],
} as unknown as OwnerWeek;

test('a plan goes back as it came, and only real mistakes stop it', () => {
  const at = placedIn(week);
  assert.deepEqual(at, { fox: 'a', marth: 'a', samus: 'b', link: '', bat: 'a', fan: OUT });
  const sent = planOf(week, at, ['fox']);
  assert.deepEqual([sent.version, sent.leftOut, sent.teams[0]], [3, ['fan'], { team: 'a', fighters: ['fox', 'marth'], items: ['bat'], pokemon: [], assists: [], homesOut: ['fox'] }]);
  assert.deepEqual(planStops(week, at, ['fox']), [], 'an empty place is fine');
  assert.deepEqual(planStops(week, { ...at, link: 'a' }, []), ['Team A has 3 fighters. The most is 2.']);
  assert.deepEqual(planStops(week, at, ['fox', 'marth']), ['Team A needs at least one home stage.']);
  assert.deepEqual(planOf(week, { ...at, fox: 'b' }, ['fox']).teams.map(t => t.homesOut), [[], ['fox']], 'a home left out moves with its fighter');
});

test('the owner page shows the plan first, and offers to answer', async () => {
  const { ManageTeams, PARTS } = await import('../components/manage-teams');
  const page = renderToStaticMarkup(<ManageTeams w={week} as={{ owner: 'me', stepIn: false }} keys={[]} />);
  assert.match(page, /Trades \(1\)/); assert.match(page, /AI access/); assert.match(page, /Team A<\/td><td class="n">2 of 2/); assert.doesNotMatch(page, /undefined|NaN|\[object/);
  assert.doesNotMatch(renderToStaticMarkup(<ManageTeams w={week} as={{ owner: 'me', stepIn: true }} keys={[]} />), /AI access/, 'keys stay the owner’s own');
  const as = { owner: 'me', stepIn: false };
  const [matches, trades, claims] = [PARTS.Matches, PARTS.Trades, PARTS.Claims].map(P => renderToStaticMarkup(<P w={week} as={as} />));
  assert.match(matches!, /1\. Home of zelda/); assert.match(matches!, /at <b>Team C/); assert.doesNotMatch(matches!, /Protect|Items appear/);
  assert.match(trades!, /<b>Bob<\/b> offers you: zelda, level 5/); assert.match(trades!, /Bob \(AI\)/);
  assert.match(claims!, /ness, level 5/);
});

test('spirits: what each fighter holds, supports that fit, and everyone is sent', async () => {
  const { Spirits } = await import('../components/spirits'), { fits, pickText, picksOf } = await import('../lib/spirits');
  const list = { on: true, xpPerMatch: 250, primaries: [{ id: 590, name: 'Claus', class: 4, slots: 2, type: 'attack', attack: 9, defense: 8, effect: null, xpAt99: 33330 }], supports: [{ id: 1, name: 'Small', cost: 1, effect: null }, { id: 2, name: 'Big', cost: 2, effect: 'Autoheal' }] };
  const copies = [{ id: 'c', spirit: 590, name: 'Claus', level: 12, xp: 400, nextAt: 450 }], text = (p: object) => pickText({ fighter: 'fox', ...p }, list, copies);
  assert.deepEqual([text({}), text({ spirit: null }), text({ spirit: 590, supports: [1] }), text({ spirit: 'c' })], ['at random', 'no traits', 'Claus, new + Small', 'Claus, level 12 + random extra traits']);
  assert.deepEqual([fits(list, [], 2).length, fits(list, [1], 1).length], [2, 0]);
  assert.deepEqual(picksOf(week.yours.fighters, [{ fighter: 'fox', spirit: null }]).slice(0, 2), [{ fighter: 'fox', spirit: null }, { fighter: 'marth' }]);
  const page = renderToStaticMarkup(<Spirits fighters={week.yours.fighters} list={list} copies={copies} value={[{ fighter: 'fox', spirit: 'c', supports: [2] }]} closed={false} onChange={() => {}} />);
  assert.match(page, /Claus, level 12 \+ Big/); assert.doesNotMatch(page, /<select/, 'the long lists wait until one is opened');
});
