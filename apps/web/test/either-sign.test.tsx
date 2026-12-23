import { afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { SPIRITS } from '../../api/src/domain/spiritCatalog';
import { POINTS } from '../../api/src/domain/traitPoints';
import { TraitTabs } from '../components/spirit-table';
import { spiritRows } from '../lib/spirits';
import { costText, givesPoints, losses, type TraitList } from '../lib/traits';
import { traitTip } from '../lib/trait-tip';

const real = { ...POINTS.prices }, HOARDER = 10404, by = (name: string) => [...SPIRITS.values()].find(s => s.offered && s.trait === name)!.id, jump = by('Spare Jump'), main = by('Lone Lamplighter');
afterEach(() => { Object.assign(POINTS.prices, real); });
const tab = (t: 'positive' | 'negative') => renderToStaticMarkup(<TraitTabs all={spiritRows(SPIRITS.values())} tab={t} />).replace(/<svg.*?<\/svg>/g, '');

test('a new price moves a trait to the other tab, main traits too', () => {
  Object.assign(POINTS.prices, { [HOARDER]: -2, [jump]: 4 });
  assert.match(tab('negative'), />Hoarder</); assert.match(tab('positive'), />Spare Jump</);
  Object.assign(POINTS.prices, { [HOARDER]: 3, [jump]: -4, [main]: -2 });
  const good = tab('positive'), bad = tab('negative');
  assert.match(good, />Hoarder<.*?Costs 3</); assert.doesNotMatch(good, />(Spare Jump|Lone Lamplighter)</);
  assert.match(bad, />Spare Jump<.*?Gives 4</); assert.doesNotMatch(bad, />Hoarder</);
  assert.match(bad, />Neutral<\/span> .*?Lone Lamplighter<.*?Atk 2,480–6,200.*?Gives 2</);
  assert.deepEqual([HOARDER, jump, main].map(id => traitTip(id)!.kind), ['extra', 'negative', 'neutral']);
});

test('the form puts each on the side its price says', () => {
  const x = (id: number, name: string, price: number, effect: string) => ({ id, name, price, item: false, effect });
  const list = { extra: [x(HOARDER, 'Hoarder', 3, 'Goes for items before anything else'), x(jump, 'Spare Jump', -4, 'One more jump in the air'), x(10002, 'Slowpoke', -3, 'Moves slower')] } as unknown as TraitList;
  assert.deepEqual(list.extra.map(givesPoints), [false, true, true]);
  assert.deepEqual(losses({ fighter: 'a', main: 1, extras: [HOARDER, jump, 10002] }, list), ['has Spare Jump', 'moves slower']);
  assert.deepEqual([costText(1), costText(-2)], ['costs 1 point', 'gives 2 points']);
});
