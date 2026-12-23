import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { ULTIMATE_STAGES } from '../../api/src/seed/ultimateCatalog';
import { Songs } from '../components/songs';
import { StageList, StageName, StageNames } from '../components/stages';
import { STAGE_LINES, STAGE_SERIES, stageLine, stagePath, stageSeries, stageSlug } from '../lib/stages';

const file = (path: string) => new URL(`../public${path}`, import.meta.url);
const all = ULTIMATE_STAGES.map(([, slug, name]) => ({ slug, name })), slugs = all.map(s => s.slug);

test('every Ultimate stage has a large and a small picture, a series and a sentence', () => {
  const has = (slug: string, small: boolean) => { const p = stagePath(slug, 'ultimate', small); return !!p && existsSync(file(p)); };
  assert.deepEqual(slugs.filter(s => !has(s, false) || !has(s, true) || !stageSeries(s, 'ultimate') || !stageLine(s, 'ultimate')), []);
  // Nothing is left over, and no stage is in two series.
  assert.equal(readdirSync(file('/art/ultimate/stages')).length, slugs.length * 2);
  assert.deepEqual(Object.values(STAGE_SERIES.ultimate!).flat().sort(), [...slugs].sort());
  assert.deepEqual(Object.keys(STAGE_LINES.ultimate!).sort(), [...slugs].sort());
});

test('each sentence is one short sentence', () => {
  assert.deepEqual(Object.entries(STAGE_LINES.ultimate!).filter(([, line]) => line.length > 125 || !/^[A-Z].*[^.]\.$/.test(line)), []);
});

test('a stage’s name alone finds its page', () => {
  assert.deepEqual(all.filter(s => stageSlug(s.name) !== s.slug), []);
  assert.match(renderToStaticMarkup(<StageName name="Yoshi's Island (Melee)" game="ultimate" />), /href="\/stages\/yoshis-island-melee".*yoshis-island-melee-s\.webp/);
});

test('a game without stage pictures shows plain names, and a card has no links', () => {
  assert.equal(renderToStaticMarkup(<StageName name="Battlefield" game="melee" />), 'Battlefield');
  assert.match(renderToStaticMarkup(<StageNames names={['Battlefield', 'Venom']} game="melee" />).replace(/<[^>]+>/g, ''), /^Battlefield · Venom$/);
  assert.doesNotMatch(renderToStaticMarkup(<StageNames names={['Battlefield']} game="ultimate" link={false} />), /<a /);
});

test('the list has every stage once, under its series', () => {
  const html = renderToStaticMarkup(<StageList game="ultimate" stages={all.map(s => ({ ...s, id: s.slug }))} />);
  assert.equal(html.match(/href="\/stages\//g)?.length, slugs.length);
  assert.equal(html.match(/<h2>/g)?.length, Object.keys(STAGE_SERIES.ultimate!).length);
});

test('songs: a count only once one has played, and folded songs stay folded', () => {
  const songs = [{ id: 'a', name: 'One', chance: null, played: 0 }, { id: 'b', name: 'Two', chance: null, played: 1 }];
  const html = renderToStaticMarkup(<Songs songs={songs} folded />);
  assert.match(html, /^<details[^>]*><summary>2 songs/);
  assert.deepEqual([html.match(/played/g)?.length, /played 1 time</.test(html), /votes/.test(html)], [1, true, false]);
});
