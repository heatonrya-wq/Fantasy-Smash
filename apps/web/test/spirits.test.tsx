import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { effectText, SPIRITS } from '../../api/src/domain/spiritCatalog';
import { isOff, NEGATIVES, priceOf } from '../../api/src/domain/traitPoints';
import { Menu } from '../components/menu';
import { MobileNav } from '../components/mobile-nav';
import { shown, SpiritTable } from '../components/spirit-table';
import { TypesPlayed } from '../components/types-played';
import { TraitCard, TraitText } from '../components/trait-card';
import { spiritRows } from '../lib/spirits';
import { traitTip } from '../lib/trait-tip';

const all = spiritRows(SPIRITS.values()), rows = all.filter(r => !r.negative), bad = all.filter(r => r.negative);

test('the page has every spirit on offer as a trait, with what each does in plain words', () => {
  assert.deepEqual(rows.length, [...SPIRITS.values()].filter(s => s.offered).length);
  for (const s of SPIRITS.values()) if (s.offered && s.effect) assert.doesNotMatch(effectText(s) ?? '', /[↑↓]|Equipped/, `${s.name}: ${s.effect}`);
  assert.deepEqual([1105, 1106].map(id => [effectText(SPIRITS.get(id)!), rows.find(r => r.id === id)!.effect]), [[null, null], [null, null]], 'an effect that can’t happen here is not promised');
  assert.equal(effectText({ effect: 'Ore Club Equipped' }), 'Begins with an Ore Club');
  assert.equal(effectText({ effect: 'Unira Equipped' }), 'Begins with a Unira');
  const html = renderToStaticMarkup(<SpiritTable rows={rows} />);
  assert.match(html, />Lone Lamplighter<\/button><\/span><\/span><span[^>]*>.*?<\/span><\/td><td><span class="type-sign neutral"><svg.*?<\/svg>Neutral<\/span><\/td><td class="n">[^<]+<\/td><td class="n col-wide">2,480–6,200<\/td>/);
  assert.match(html, />Spare Jump<\/button><\/span><\/span><\/td><td><span class="type-sign extra"><svg.*?<\/svg>Extra<\/span><\/td><td class="n">[^<]+<\/td><td class="n col-wide">–<\/td>/);
  assert.equal(new Set(all.map(r => r.name.toLowerCase())).size, all.length);
  // People see our own names only: never a spirit character's, nor the game's words for spirits.
  // Our Hothead is the word: it is no reference to Kirby's.
  const names = new Set([...SPIRITS.values()].map(s => s.name.toLowerCase()));
  for (const r of all) if (r.id !== 10402) assert.ok(r.name && !names.has(r.name.toLowerCase()), r.name);
  assert.doesNotMatch(html, /spirit|primar|support|Galeem|Ho-Oh/i);
});

test('good and negative traits are in one table, which says what each costs or gives and can show either', () => {
  const html = (list: typeof all) => renderToStaticMarkup(<SpiritTable rows={list} />), text = (list: typeof all) => html(list).replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  assert.equal(bad.length, NEGATIVES.size);
  for (const r of bad) assert.ok(r.price <= 0 && r.effect && html(all).includes(`>${r.name.replace(/'/g, '&#x27;')}<`), r.name);
  assert.ok(text(all).includes(`|All |${all.length}|Good |${rows.length}|Negative |${bad.length}|`));
  assert.match(text(all.map(r => ({ ...r, off: undefined }))), /\|Glass Jaw\|Negative\|Gives 8\|–\|–\|Takes 30% more damage\|/);
  assert.match(text(all), /\|Spare Jump\|Extra\|Costs \d+\|/);
  assert.deepEqual(['', 'good', 'negative'].map(k => shown(all, k).length), [all.length, rows.length, bad.length]);
  assert.ok(['main', 'extra', 'Attack'].every(k => shown(all, k).length && shown(all, k).every(r => !r.negative)));
  assert.ok(['glass jaw', '30% more damage'].every(q => shown(all, '', q).some(r => r.name === 'Glass Jaw')));
  assert.deepEqual(shown(all, 'good', 'glass jaw'), []);
  assert.equal(text(all.map((r, i) => ({ ...r, off: i < 3 ? true as const : undefined }))).match(/Not in matches yet/g)?.length, 3);
  assert.doesNotMatch(html(bad), /spirit|primar|support/i);
});

test('a trait has one card: its type and what it means, or that it is extra or negative, and points only once they are final', () => {
  const by = (name: string) => rows.find(r => r.name === name)!.id, card = (name: string, final: boolean, level?: number, price?: number) => renderToStaticMarkup(<TraitCard d={traitTip(by(name), final)!} level={level} price={price} />).replace(/<svg.*?<\/svg>/g, '').replace(/<br\/>/g, ' ').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  assert.match(card('Savage Purist', false, 12), /^\|Savage Purist\|Attack\| · level 12\|Hits \|Grab\| 30% harder Hits \|Shield\| 15% weaker\|$/);
  assert.doesNotMatch(card('Lone Lamplighter', false), /Hits \|/, 'neutral has no part in it');
  assert.match(card('Spare Jump', false), /\|Extra\|One more jump in the air\|$/);
  assert.match(card('Spare Jump', false, undefined, 2), /Costs 2 points\|$/, 'an owner sees test prices');
  for (const r of rows) assert.ok(traitTip(r.id), r.name);
  assert.deepEqual(traitTip(10001, true), { name: 'Lead Shoes', kind: 'negative', effect: isOff(10001) ? 'Jumps less high. Not in matches yet' : 'Jumps less high', price: priceOf(10001) });
  assert.deepEqual([traitTip(NaN), traitTip(-99999)], [null, null]);
});

test('the types an owner has played are listed by week, and nothing shows before the first match', () => {
  const text = (weeks: any) => renderToStaticMarkup(<TypesPlayed weeks={weeks} />).replace(/<svg.*?<\/svg>/g, '').replace(/<\/li>/g, '|').replace(/<[^>]+>/g, '');
  assert.equal(text([{ week: 3, types: { grab: 2, attack: 1 } }, { week: 2, types: { neutral: 1 } }]), 'Played in week 3: 1 Attack, 2 Grab|Played in week 2: 1 Neutral|');
  assert.equal(text([]) + text(undefined), '');
});

test('main traits in what an AI owner says are marked, and nothing else is', () => {
  const said = renderToStaticMarkup(<TraitText text="Your Savage Purist for my Crafty Scrapper? Savage Purists!" traits={[{ id: 1, name: 'Savage Purist', type: 'attack' }, { id: 2, name: 'Crafty Scrapper', type: 'grab' }]} />);
  assert.equal(said.match(/tip-btn/g)!.length, 2);
  assert.equal(said.replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ''), 'Your Savage Purist for my Crafty Scrapper? Savage Purists!');
  assert.match(said, /role="img" aria-label="grab"/);
});

test('the menus have Stages and Traits only when the season’s game does', () => {
  const both = (spirits: boolean) => renderToStaticMarkup(<PathnameContext.Provider value="/"><Menu spirits={spirits} /><MobileNav teamHref={null} live={false} showVotes={false} pending={0} unread={0} spirits={spirits} /></PathnameContext.Provider>);
  assert.equal(both(true).match(/href="\/(traits|stages)"/g)?.length, 4);
  assert.doesNotMatch(both(false), /\/(traits|stages)/);
});
