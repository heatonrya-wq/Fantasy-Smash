import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime.js';
import { effectText, SPIRITS } from '../../api/src/domain/spiritCatalog';
import { BUNDLES, isOff, NEGATIVES, NOW, nowOf, priceOf, waits } from '../../api/src/domain/traitPoints';
import { Menu } from '../components/menu';
import { MobileNav } from '../components/mobile-nav';
import { TraitTabs } from '../components/spirit-table';
import { TypesPlayed } from '../components/types-played';
import { TraitCard, TraitText } from '../components/trait-card';
import { spiritRows } from '../lib/spirits';
import { traitTip } from '../lib/trait-tip';

const listed = spiritRows(SPIRITS.values()), all = listed.map(r => ({ ...r, old: undefined })), rows = all.filter(r => !r.negative), bad = all.filter(r => r.negative);

test('the page has every spirit on offer as a trait, with what each does in plain words', () => {
  assert.deepEqual(rows.length, [...SPIRITS.values()].filter(s => s.offered || waits(s)).length + BUNDLES.size);
  for (const s of SPIRITS.values()) if (s.offered && s.effect) assert.doesNotMatch(effectText(s) ?? '', /[↑↓]|Equipped/, `${s.name}: ${s.effect}`);
  assert.deepEqual([1105, 1106].map(id => [effectText(SPIRITS.get(id)!), rows.find(r => r.id === id)!.effect]), [[null, null], [null, null]], 'an effect that can’t happen here is not promised');
  assert.equal(effectText({ effect: 'Ore Club Equipped' }), 'Begins with an Ore Club');
  assert.equal(effectText({ effect: 'Unira Equipped' }), 'Begins with a Unira');
  const html = renderToStaticMarkup(<TraitTabs all={all} tab="positive" />);
  assert.match(html, />Lone Lamplighter<\/button><\/span><\/span><span[^>]*>.*?<\/span><\/td><td><span class="type-sign neutral"><svg.*?<\/svg>Neutral<\/span><\/td><td class="n"><span class="good">Costs [\d.]+<\/span><\/td><td class="n col-wide">2,480–6,200<\/td>/);
  assert.match(html, />Spare Jump<\/button><\/span><\/span><\/td><td><span class="type-sign extra"><svg.*?<\/svg>Extra<\/span><\/td><td class="n"><span class="good">Costs [\d.]+<\/span><\/td><td class="n col-wide">–<\/td>/);
  assert.doesNotMatch(html, /Glass Jaw/);
  assert.equal(new Set(all.map(r => r.name.toLowerCase())).size, all.length);
  // People see our own names only: never a spirit character's, nor the game's words for spirits.
  // Our Hothead is the word: it is no reference to Kirby's.
  const names = new Set([...SPIRITS.values()].map(s => s.name.toLowerCase()));
  for (const r of all) if (r.id !== 10402) assert.ok(r.name && !names.has(r.name.toLowerCase()), r.name);
  assert.doesNotMatch(html, /spirit|primar|support|Galeem|Ho-Oh/i);
});

test('negative traits have their own tab with what each gives, and each one not in matches yet says so', () => {
  const html = (list: typeof all, find = '') => renderToStaticMarkup(<TraitTabs all={list} tab="negative" find={find} />), marks = (text: string) => text.match(/Not in matches yet/g)?.length ?? 0;
  assert.deepEqual([...NEGATIVES.keys()].filter(id => !bad.some(r => r.id === id)), [10004, 10005, 10006], 'only those that went into another');
  for (const r of bad) assert.ok(r.effect && html(all).includes(`>${r.name.replace(/'/g, '&#x27;')}<`), r.name);
  assert.match(html(all), /Glass Jaw.*?<td class="n"><span class="bad">Gives [\d.]+<\/span><\/td><td>Takes 30% more damage/);
  assert.match(html(all), /<a aria-current="page" href="\/traits\?tab=negative">Negative \(\d+\)<\/a>/);
  assert.ok(html(all).includes(`>Positive (${rows.length})<`) && html(all).includes(`>Negative (${bad.length})<`));
  assert.doesNotMatch(html(all), /Spare Jump/);
  assert.equal(marks(html(all.map(r => ({ ...r, off: r.negative && bad.indexOf(r) < 3 ? true as const : undefined })))), 3);
  assert.equal(marks(html(all.map(r => ({ ...r, off: undefined })))), 0);
  assert.doesNotMatch(html(all), /spirit|primar|support/i);
});

test('the points are those of the trait tests, with the word for their sign', () => {
  for (const r of all) assert.ok(nowOf(r.id) !== undefined || [10502, 10504, 10505, 10506].includes(r.id), `${r.name} has no points: run tools/control/site_points.py`);
  assert.deepEqual(rows.filter(r => r.off).map(r => r.id).sort((a, b) => a - b), [342, 573, 1360], 'they need the Final Smash Meter');
  assert.ok(all.every(r => r.price === (nowOf(r.id) ?? priceOf(r.id))) && Object.values(NOW.pay).every(n => n >= 0));
  const cell = (price: number, tab: 'positive' | 'negative') => renderToStaticMarkup(<TraitTabs all={[{ ...all.find(r => r.negative === (tab === 'negative'))!, price }]} tab={tab} />).match(/<td class="n">(.*?)<\/td>/)![1];
  for (const tab of ['positive', 'negative'] as const) assert.deepEqual([13.5, -0.4, 0].map(n => cell(n, tab)), ['<span class="good">Costs 13.5</span>', '<span class="bad">Gives 0.4</span>', '<span>0.0</span>']);
});

test('a card has what the trait does with its numbers', () => {
  assert.deepEqual(traitTip(10101)!.facts!.slice(0, 1), ['Every hit counts, whoever does it.']);
  assert.match(renderToStaticMarkup(<TraitCard d={traitTip(1460)!} />), /Better at everything when badly hurt<\/p><p>Once badly hurt it does 10% more damage.*80% damage or more.*level 99/);
});

test('a search looks at names and effects, and says what the other tab has when its own has nothing', () => {
  const text = (tab: 'positive' | 'negative', find: string) => renderToStaticMarkup(<TraitTabs all={all} tab={tab} find={find} />);
  assert.match(text('negative', 'takes 30% more'), /Glass Jaw/);
  assert.match(text('positive', 'glass jaw'), /No positive traits found\. <a href="\/traits\?tab=negative&amp;find=glass%20jaw">1 negative<\/a>/);
  assert.match(text('negative', 'spare jump'), /No negative traits found\. <a href="\/traits\?tab=positive&amp;find=spare%20jump">1 positive<\/a>/);
  assert.match(text('positive', 'zzz'), /No positive traits found\.<\/p>/);
});

test('a trait has one card: its type and what it means, or that it is extra or negative, and points only once they are final', () => {
  const by = (name: string) => rows.find(r => r.name === name)!.id, card = (name: string, final: boolean, level?: number, price?: number) => renderToStaticMarkup(<TraitCard d={{ ...traitTip(by(name), final)!, facts: undefined }} level={level} price={price} />).replace(/<svg.*?<\/svg>/g, '').replace(/<br\/>/g, ' ').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  assert.match(card('Savage Purist', false, 12), /^\|Savage Purist\|Attack\| · level 12\|Hits \|Grab\| 30% harder Hits \|Shield\| 15% weaker\|$/);
  assert.doesNotMatch(card('Lone Lamplighter', false), /Hits \|/, 'neutral has no part in it');
  assert.match(card('Spare Jump', false), /\|Extra\|One more jump in the air\|$/);
  assert.match(card('Spare Jump', false, undefined, 2), /Costs 2 points\|$/, 'an owner sees test prices');
  for (const r of rows) assert.ok(traitTip(r.id), r.name);
  assert.deepEqual(traitTip(10001, true), { name: 'Lead Shoes', kind: 'negative', effect: isOff(10001) ? 'Jumps less high. Not in matches yet' : 'Jumps less high', facts: ['Jumps 10% less high.'], price: priceOf(10001) });
  assert.match(traitTip(573)!.effect!, /partners’ too\. Not in matches yet$/);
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

test('the page lists what new seasons have, and the others when asked for or searched', () => {
  const html = (tab: 'positive' | 'negative', find?: string) => renderToStaticMarkup(<TraitTabs all={listed} tab={tab} find={find} />), old = (negative: boolean) => listed.filter(r => r.old && r.negative === negative);
  for (const [tab, negative] of [['positive', false], ['negative', true]] as const) {
    assert.ok(old(negative).length > 0 && html(tab).includes(`Show the others (${old(negative).length})</button>`));
    assert.ok(old(negative).every(r => !html(tab).includes(`>${r.name.replace(/'/g, '&#x27;')}<`)));
  }
  const gone = old(false)[0]!;
  assert.match(html('positive', gone.name), /Only in older seasons/);
  assert.doesNotMatch(html('positive', gone.name), /Show the others/);
  assert.ok(old(false).concat(old(true)).every(r => traitTip(r.id)), 'its card still opens');
  assert.ok(['Getting Old', 'Contagious', 'Slow Learner', 'Injury Prone'].every(name => html('negative').includes(`>${name}<`)));
});
