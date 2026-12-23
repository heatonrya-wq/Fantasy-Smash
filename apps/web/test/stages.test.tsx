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

const teams = new Map([['a', { id: 'a', name: 'Team A', colors: {} }], ['b', { id: 'b', name: 'Team B', colors: {} }]]) as any;
const song = (id: string, chance: number | null = null) => ({ id, name: `Song ${id}`, chance, played: 0 }), fox = { id: 'f', name: 'Fox', slug: 'fox', game: 'ultimate', level: 5, picture_url: null };
const game = { id: 'g', set_id: 'm', game_number: 2, winner_team_id: 'a', song_id: '2', week: 1, kind: 'regular', playoff_round: null, playoff_rounds: null, scheduled_at: '2027-01-05T01:00:00Z', home_team_id: 'a', away_team_id: 'b', home: [{ ...fox, stocks: 1 }], away: [] };
const stage = (manager: boolean, songs: any[] = []) => ({ id: 's', slug: 'venom', name: 'Venom', game_id: 'ultimate', manager, songs: [song('1'), song('2')], homes: [{ team_id: 'a', fighter: fox, songs }], games: [game] }) as any;
const pick = (locked: boolean) => ({ week: 2, fighters: [{ id: 'f', name: 'Fox' }], song: '1', locked, matches: [{ id: 'n', team: 'a', version: 1, songs: { s: '1' }, at: '2027-01-06T01:00:00Z', against: 'Team B', locksAt: '2027-01-06T00:45:00Z', locked }] });

test('a manager season never says vote: the owner picks, and others read the songs and where they played', async () => {
  const { StageView } = await import('../components/stage-view'), show = (mine: any) => renderToStaticMarkup(<StageView stage={stage(true)} teams={teams} mine={mine} />);
  const owner = show({ owner: 'o', picks: [pick(false)], idle: [] }), other = show({}), late = show({ owner: 'o', picks: [pick(true)], idle: [] });
  for (const html of [owner, other, late]) assert.doesNotMatch(html, /vote/i);
  assert.match(owner, /aria-pressed="true">✓ Song 1/); assert.match(owner, /The game picks/); assert.match(owner, /against Team B · locks 7:45/);
  assert.match(late, /locked/); assert.equal(late.match(/disabled=""/g)?.length, 3);
  assert.doesNotMatch(other, /<button|✓/); assert.match(other, /Song 2.*href="\/sets\/m">Week 1, game 2</);
});

test('in a fantasy season a shareholder votes on the page, with the shares of the votes beside the songs', async () => {
  const { StageView } = await import('../components/stage-view'), s = stage(false, [song('1', 0.25), song('2', 0.75)]);
  const html = renderToStaticMarkup(<StageView stage={s} teams={teams} mine={{ votes: [{ id: 'q', team_id: 'a', closes_at: '2027-01-10T20:00:00Z', myOptionId: 'y', options: [{ id: 'x', song: '1' }, { id: 'y', song: '2' }] }] }} />);
  assert.match(html, /Your vote/); assert.match(html, /✓ Song 2.*75%.*Song 1.*25%/); assert.doesNotMatch(html, /<details/);
  assert.match(renderToStaticMarkup(<StageView stage={s} teams={teams} />), /<details[^>]*><summary>2 songs.*75%/);
});
