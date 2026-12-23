import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { fit, ShowScreen } from '../components/show-screens';

const team = (name: string, color: string) => ({ id: name, name, shortName: name, color, games: 1, items: [], summons: [], fighters: [{ id: name, name: 'Mario', level: 9, points: null }] });
const fighter = (i: number) => ({ id: String(i), name: ['Pokémon Trainer Charizard', 'Captain Falcon', 'Mario', 'Banjo & Kazooie', 'Pyra', 'Mythra', 'King K. Rool', 'Lucas'][i], slug: 'mario', game: 'ultimate', side: i % 2 ? 'home' : 'away', points: 30 - i * 3, kos: 2, falls: 1, team: 'Riptide', color: '#ff5a67' });
const match = (id: string) => ({ id, scheduledAt: '2027-01-08T01:00:00Z', status: 'complete', kind: 'regular', round: null, homeGames: 2, awayGames: 1, home: team('Riptide', '#ff5a67'), away: team('Sky Comets', '#5aa2ff'), winner: 'home', special: null });
const story = { kind: 'On a run', text: 'Riptide have won six in a row, their longest run of the season, and haven’t lost at home since week two.' };
const live = (screen: string, show: object) => ({
  state: 'between', video: null, onNow: true, winner: 'home', home: team('Riptide', '#ff5a67'), away: team('Sky Comets', '#5aa2ff'), stats: null,
  set: { id: 's', gameId: 'ultimate', kind: 'regular', week: 3, round: null, bestOf: 3, scheduledAt: '2027-01-08T01:00:00Z' },
  game: { number: 2, stage: null, startedAt: null }, games: [{ number: 1, stage: 'Battlefield', winner: 'home' }], show: { screen, until: null, stories: [], ...show },
}) as any;
const draw = (name: string, l: any) => {
  const html = renderToStaticMarkup(<div className="live"><div className="live-game"><ShowScreen live={l} now={null} label="Week 3" /></div><div className="live-side" /></div>);
  if (process.env.SHOW_HTML) writeFileSync(`${process.env.SHOW_HTML}/${name}.html`, `${html}<script>const __name = f => f; (${fit})(document.querySelector('.show'))</script>`);
  return html;
};
const message = 'Grand Finals this Friday at 8. The winner plays the champions of Melee Season 1 in a special match on Sunday night.';

test('the show has only what the admin chose', () => {
  assert.doesNotMatch(draw('pregame', live('pregame', { cards: null, votes: null })), /show-card|show-votes|show-stories/);
  assert.match(draw('opening', live('opening', { message, tonight: ['a', 'b', 'c'].map(match), standings: [] })), /show-message/);
  const end = draw('wrapup', live('wrapup', { message, stories: [story, story], tonight: ['a', 'b', 'c', 'd'].map(match), fighters: [0, 1, 2, 3, 4].map(fighter), standings: [], next: [] }));
  assert.match(end, /Best fighters tonight/);
  assert.doesNotMatch(draw('bare', live('wrapup', { tonight: [match('a')], fighters: [], standings: [], next: [] })), /Best fighters|show-message/);
});

test('before a match each fighter has its type and who it hits harder, once the API sends them', () => {
  const card = (types?: object[]) => ({ record: '3–1', place: '1st in East', form: ['W'], chemistry: null, types });
  const html = draw('types', live('pregame', { votes: null, cards: { away: card([{ fighter: 'Fox', type: 'attack', over: ['Kirby', 'Luigi'], under: [] }]), home: card([{ fighter: 'Kirby', type: 'grab', over: [], under: ['Fox'] }, { fighter: 'Luigi', type: 'grab', over: [], under: ['Fox'] }, { fighter: 'Mario', type: 'neutral', over: [], under: [] }]) } }));
  assert.match(html, /Fox <span class="type-sign attack"><svg.*?<\/svg>Attack<\/span> <b>Hits Kirby and Luigi 30% harder<\/b>/);
  assert.equal(html.match(/Hits/g)!.length, 3);
  assert.doesNotMatch(draw('no-types', live('pregame', { votes: null, cards: { away: card(), home: card() } })), /type-sign/);
});

test('AI owners have their own place on three screens, and none without a line', () => {
  const ai = [{ side: 'home', by: 'Mr. Finley', text: 'Lovely match, friend.' }, { side: 'away', by: 'Jinx', text: 'x'.repeat(110) }];
  for (const [name, show] of [['pregame', { cards: null, votes: null }], ['break', { fighters: [0, 1].map(fighter) }], ['postgame', { fighters: [0, 1].map(fighter), moves: [] }]] as const) {
    assert.match(draw(`said-${name}`, live(name, { ...show, stories: [story], ai })), /<q>Lovely match, friend\.<\/q><small>Mr\. Finley, AI owner/);
    assert.doesNotMatch(draw(`quiet-${name}`, live(name, show)), /show-said/);
  }
});

test('a break after a game of four against four', () => {
  assert.equal(draw('break', live('break', { message, stories: [story, story], fighters: [0, 1, 2, 3, 4, 5, 6, 7].map(fighter) })).match(/ KOs/g)?.length, 8);
});
