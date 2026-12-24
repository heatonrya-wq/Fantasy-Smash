import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { SPIRITS } from '../../api/src/domain/spiritCatalog';
import { NOW, POINTS } from '../../api/src/domain/traitPoints';
import { TraitTabs } from '../components/spirit-table';
import { TraitCard } from '../components/trait-card';
import { spiritRows } from '../lib/spirits';
import { givesPoints, losses, priceText, type TraitList } from '../lib/traits';
import { traitTip } from '../lib/trait-tip';

const real = { ...POINTS.prices }, now = { ...NOW.prices }, turn = (prices: Record<number, number>, ...ids: number[]) => { Object.assign(NOW.prices, prices); Object.assign(POINTS.prices, prices); NOW.turned.splice(0, Infinity, ...ids); }, HOARDER = 10404, by = (name: string) => [...SPIRITS.values()].find(s => s.offered && s.trait === name)!.id, jump = by('Spare Jump'), main = by('Lone Lamplighter');
afterEach(() => { Object.assign(POINTS.prices, real); Object.assign(NOW.prices, now); NOW.turned.length = 0; });
const tab = (t: 'positive' | 'negative') => renderToStaticMarkup(<TraitTabs all={spiritRows(SPIRITS.values()).map(r => ({ ...r, old: undefined }))} tab={t} />).replace(/<svg.*?<\/svg>/g, '');

test('a trait the tests are sure about moves to the other tab, main traits too', () => {
  turn({ [HOARDER]: 0.4, [jump]: -0.4 });
  assert.match(tab('negative'), />Hoarder</); assert.match(tab('positive'), />Spare Jump</);
  turn({ [HOARDER]: 3, [jump]: -4, [main]: -2 }, HOARDER, jump, main);
  const good = tab('positive'), bad = tab('negative');
  assert.match(good, />Hoarder<.*?Costs 3.0</); assert.doesNotMatch(good, />(Spare Jump|Lone Lamplighter)</);
  assert.match(bad, />Spare Jump<.*?Gives 4.0</); assert.doesNotMatch(bad, />Hoarder</);
  assert.match(bad, />Neutral<\/span> .*?Lone Lamplighter<.*?Atk 2,480–6,200.*?Gives 2.0</);
  assert.deepEqual([HOARDER, jump, main].map(id => traitTip(id)!.kind), ['extra', 'negative', 'neutral']);
});

test('what gives points stands in the colour for bad, what costs them in the one for good', () => {
  turn({ [HOARDER]: 3, [jump]: -4 }, HOARDER, jump);
  assert.match(tab('positive'), /<span class="good">Costs 3.0</); assert.match(tab('negative'), /<span class="bad">Gives 4.0</);
  const card = (id: number) => renderToStaticMarkup(<TraitCard d={traitTip(id, true)!} />);
  assert.match(card(HOARDER), /<span class="good">Costs 3 points</); assert.match(card(jump), /<span class="bad">Gives 4 points</);
});

test('the form puts each on the side its price says', () => {
  const x = (id: number, name: string, price: number, effect: string) => ({ id, name, price, item: false, effect });
  const list = { extra: [x(HOARDER, 'Hoarder', 3, 'Goes for items before anything else'), x(jump, 'Spare Jump', -4, 'One more jump in the air'), x(10002, 'Slowpoke', -3, 'Moves slower')] } as unknown as TraitList;
  assert.deepEqual(list.extra.map(givesPoints), [false, true, true]);
  assert.deepEqual(losses({ fighter: 'a', main: 1, extras: [HOARDER, jump, 10002] }, list), ['has Spare Jump', 'moves slower']);
  assert.deepEqual([priceText(1), priceText(-2), priceText(0)], ['costs 1 point', 'gives 2 points', '0 points']);
});
