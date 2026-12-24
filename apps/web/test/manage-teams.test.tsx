import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { OUT, placedIn, planOf, planStops, swapsIn, type OwnerWeek } from '../lib/manager';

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
  assert.deepEqual(planStops(week, at, []), [], 'an empty place is fine');
  assert.deepEqual(planStops(week, { ...at, link: 'a' }, []), ['Team A has 3 fighters. The most is 2.']);
  assert.deepEqual(planStops(week, at, ['fox']), ['Team A needs at least two home stages.']);
  assert.deepEqual(planStops({ ...week, season: { ...week.season, teamSize: 3 } }, { ...at, link: 'a' }, ['fox']), [], 'one of three can stay out');
  assert.deepEqual(planStops(week, at, ['samus']), ['Team B needs at least one home stage.']);
  assert.deepEqual(planOf(week, { ...at, fox: 'b' }, ['fox']).teams.map(t => t.homesOut), [[], ['fox']], 'a home left out moves with its fighter');
});

test('the page counts swaps between the owner’s teams before saving', async () => {
  const swaps = { most: 1, made: 0, before: { a: ['fox', 'marth'], b: ['samus', 'link'] } }, w = { ...week, plan: { ...week.plan!, swaps } }, at = { ...placedIn(week), link: 'b' };
  assert.deepEqual([swapsIn(week, at), swapsIn(w, at), swapsIn(w, { ...at, fox: 'b', link: 'a' })], [null, 0, 1]);
  assert.deepEqual(planStops(w, { ...at, fox: 'b', marth: 'b', samus: 'a', link: 'a' }, []), ['This plan makes 2 swaps between your teams. The most is 1 a week.']);
  const { ManageTeams } = await import('../components/manage-teams');
  assert.match(renderToStaticMarkup(<ManageTeams w={w} as={{ owner: 'me', stepIn: false }} keys={[]} />), /Team swaps left this week: <b>1<\/b> of 1/);
});

test('the owner page shows the plan first, and offers to answer', async () => {
  const { ManageTeams, PARTS } = await import('../components/manage-teams');
  const page = renderToStaticMarkup(<ManageTeams w={week} as={{ owner: 'me', stepIn: false }} keys={[]} />);
  assert.match(page, /Trades \(1\)/); assert.match(page, /AI access/); assert.match(page, /Team A<\/td><td class="n" data-label="Fighters">2 of 2/); assert.doesNotMatch(page, /undefined|NaN|\[object/);
  assert.doesNotMatch(renderToStaticMarkup(<ManageTeams w={week} as={{ owner: 'me', stepIn: true }} keys={[]} />), /AI access/, 'keys stay the owner’s own');
  const as = { owner: 'me', stepIn: false };
  const [matches, trades, claims] = [PARTS.Matches, PARTS.Trades, PARTS.Claims].map(P => renderToStaticMarkup(<P w={week} as={as} />));
  assert.match(matches!, /1\. Home of zelda/); assert.match(matches!, /at <b>Team C/); assert.doesNotMatch(matches!, /Protect|Items appear/);
  assert.match(trades!, /<b>Bob<\/b> offers you: zelda, level 5/); assert.match(trades!, /Bob \(AI\)/);
  assert.match(claims!, /ness, level 5/);
  const gone = { ...week, owners: week.owners.map(o => ({ ...o, out: true })) } as OwnerWeek, form = (stepIn: boolean) => renderToStaticMarkup(<PARTS.Claims w={gone} as={{ ...as, stepIn }} />);
  assert.match(form(false), /so you can’t claim/); assert.doesNotMatch(form(false), /<button|<select/); assert.match(form(true), /<select/, 'an admin in their place still can');
  const copy = { trait: 1, level: 1, xp: 0, nextAt: 9 }, own = { ...week, yours: { ...week.yours, traits: [{ ...copy, id: 'x', name: 'Shown' }, { ...copy, id: 'y', name: 'Brand New', unseen: true }] } } as OwnerWeek;
  const offer = renderToStaticMarkup(<PARTS.Trades w={own} as={as} />).replace(/ (?=<\/label>| \(after)/g, '');
  assert.match(offer, /<input type="checkbox"\/> Shown, level 1<\/label>/); assert.match(offer, /<input type="checkbox" disabled=""\/> Brand New, level 1 \(after its first match\)/, 'a trait no match has shown can’t be offered');
});

test('traits: what each fighter has, extra traits that fit, and everyone is sent', async () => {
  const { Traits } = await import('../components/traits'), { fits, left, losses, payChoices, payText, pickText, picksOf, priceText, typesOwned } = await import('../lib/traits');
  const list = { on: true, xpPerMatch: 250, testPrices: true, startPoints: 0, limit: 3, itemLimit: 1, pay: { levels: { step: 1, gives: 1 }, percent: { step: 10, max: 20, gives: 2 }, launched: { step: 10, max: 50, gives: 1 }, stocks: { step: 1, max: 0, gives: 3 } }, main: [{ id: 590, name: 'Claus', price: 1, item: false, class: 4, type: 'attack' as const, attack: 9, defense: 8, effect: null, xpAt99: 33330 }], extra: [{ id: 1, name: 'Small', price: 1, item: true, effect: null }, { id: 2, name: 'Big', price: 2, item: true, effect: 'Autoheal' }, { id: 3, name: 'Bad', price: -4, item: false, effect: null }] };
  const copies = [{ id: 'c', trait: 590, name: 'Claus', type: 'attack' as const, level: 12, xp: 400, nextAt: 450 }], text = (p: object) => pickText({ fighter: 'fox', ...p }, list, copies);
  assert.deepEqual([text({}), text({ main: null }), text({ main: 590, extras: [1] }), text({ main: 'c' })], ['at random', 'no traits', 'Claus, new + Small', 'Claus, level 12 + random extra traits']);
  const main = list.main[0]!, can = (held: number[], l = list) => fits(l, main, held).map(x => x.id);
  assert.deepEqual([left(list, main, []), can([]), left(list, main, [3]), can([3]), can([3, 1]), can([3, 1], { ...list, itemLimit: 3 }), can([3, 1], { ...list, itemLimit: 3, limit: 2 })], [-1, [3], 3, [1, 2], [], [2], []]);
  const lots = { ...list, limit: null, extra: Array.from({ length: 70 }, (_, i) => ({ id: i + 1, name: `${i}`, price: 0, item: false, effect: null })) }, first = (n: number) => lots.extra.slice(0, n).map(x => x.id);
  assert.deepEqual([fits(lots, { ...main, price: 0 }, first(57)).length, fits(lots, { ...main, price: 0 }, first(58)).length], [13, 0], 'the form stops at what the game holds');
  assert.deepEqual([priceText(-1), priceText(-4), priceText(1), priceText(2)], ['gives 1 point', 'gives 4 points', 'costs 1 point', 'costs 2 points']);
  assert.deepEqual(picksOf(week.yours.fighters, [{ fighter: 'fox', main: null }]).slice(0, 2), [{ fighter: 'fox', main: null }, { fighter: 'marth' }]);
  assert.deepEqual([left(list, main, [], { levels: 2, percent: 20 }), fits(list, main, [], { levels: 2 }).map(x => x.id)], [5, [1, 3]], 'what is given up buys traits');
  assert.deepEqual([payChoices('levels', list, 3).map(x => x.text), payChoices('percent', list, 3).map(x => x.value), payChoices('levels', list, 1).length, payChoices('stocks', list, 9).length], [['3', '2 · gives 1 point', '1 · gives 2 points'], [0, 10, 20], 1, 1]);
  assert.deepEqual([payText({ levels: 2, percent: 30, launched: 10, stocks: 1 }, 9), payText({ levels: 1 }), text({ main: 590, extras: [1], pay: { percent: 10 } })], [['plays at level 7 instead of 9', 'starts every stock at 30%', 'launched 10% further', '1 stock fewer'], ['1 CPU level lower'], 'Claus, new + Small, starts every stock at 10%']);
  const worse = { ...list, extra: [...list.extra, { id: 10001, name: 'Shoes', price: -1, item: false, effect: 'Jumps less high' }, { id: 10003, name: 'Light', price: -1, item: false, effect: 'Easier to launch' }] };
  assert.deepEqual(losses({ fighter: 'fox', extras: [1, 10001, 10003], pay: { levels: 2, launched: 20, stocks: 1 } }, worse, 9), ['plays at level 7 instead of 9', 'is launched 20% further', 'has 1 stock fewer', 'jumps less high', 'is easier to launch']);
  const page = renderToStaticMarkup(<Traits fighters={week.yours.fighters} list={list} copies={copies} value={[{ fighter: 'fox', main: 'c', extras: [2] }]} closed={false} onChange={() => {}} />);
  assert.match(page, /<b>fox<\/b> <span class="type-sign attack">/);
  assert.deepEqual(typesOwned([...copies, { ...copies[0]!, type: 'grab' }, { ...copies[0]!, type: 'grab' }]), [['grab', 2], ['attack', 1]]);
  assert.match(page, /Claus, level 12 \+ Big/); assert.doesNotMatch(page, /<select/, 'the long lists wait until one is opened');
});

test('the types this week’s opponents own and have played, and cards for traits in a trade', async () => {
  const { TraitRivals } = await import('../components/trait-rivals'), { PARTS } = await import('../components/manage-teams'), copy = { level: 4, xp: 0, nextAt: 9 };
  const w = { ...week, trades: [{ ...week.trades[0]!, gives: ['k'], said: [{ by: 'bob', text: 'My Savage Purist!' }] }], owners: week.owners.map(o => (o.owner === 'bob' ? { ...o, owns: { ...o.owns, traits: [{ ...copy, id: 'k', trait: 5, name: 'Savage Purist', type: 'attack' as const, price: 12 }] }, typesPlayed: [{ week: 1, types: { grab: 2 } }] } : o)) } as OwnerWeek;
  const text = (x: string) => x.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  assert.equal(text(renderToStaticMarkup(<TraitRivals w={w} />)), '|This week’s opponents|Bob|Owns:| |1 |Attack|Played in week 1:| |2 |Grab|');
  assert.equal(renderToStaticMarkup(<TraitRivals w={week} />), '', 'nothing to say yet');
  const trades = renderToStaticMarkup(<PARTS.Trades w={w} as={{ league: 'l', owner: 'me' } as any} />);
  assert.match(text(trades), /offers you: \|Attack\| \|Savage Purist, level 4\| \(\|costs 12 points\|\)\|/); assert.match(text(trades), /\| Savage Purist, level 4, costs 12 points \|/, 'before it is offered too'); assert.match(trades, /“My <span class="trait-name"/); assert.match(text(trades), /\|What it does\|/);
});
