import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { GUIDE, guideRules } from '../components/guide';
import { V1_WEIGHTS } from '../../api/src/domain/scoring';
import type { Season } from '../lib/types';

const season = (config = {}, phase = 'drafting') => ({ name: 'Season 2', phase, starts_on: '2027-01-06', config } as unknown as Season);
const html = (id: string, s: Season | null) => renderToStaticMarkup(<>{GUIDE.find(x => x.id === id)!.body(guideRules(s))}</>);
const text = (id: string, s: Season | null = season()) => html(id, s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('every guide section renders with and without a season, and links only to sections that exist', () => {
  const ids = new Set(GUIDE.map(s => s.id));
  assert.equal(ids.size, GUIDE.length);
  for (const { id } of GUIDE) for (const when of [null, season()]) {
    const page = html(id, when);
    assert.doesNotMatch(page, /undefined|NaN|\[object/, id);
    for (const [, to] of page.matchAll(/href="\/about\/([^"]+)"/g)) assert.ok(ids.has(to!), `${id} links to ${to}`);
  }
});

test('the guide lists every scoring rule and its example adds up', () => {
  const t = text('scoring');
  for (const n of Object.values(V1_WEIGHTS)) if (n) assert.ok(t.includes(n > 0 ? `+${n}` : `−${-n}`));
  // 3 + 6 + 1 + 2 + 2.4 − 0.2 + 1, then 3 + 2 + 2 − 2 + 1 + 1.8, averaged, plus 5.
  assert.match(t, /example: 16\.5 points.* 15\.2 points.* 7\.8 points.*average is 11\.5\./);
});

test('match rules follow the season, and leagues close on the Monday before opening night', () => {
  assert.match(text('overview'), /Wednesday, January 6.*Monday, January 4/);
  assert.doesNotMatch(text('overview', season({}, 'regular')), /January/);
  const t = text('fighter-league', season({ stocks: 3, bestOfRegular: 5, levelRange: [4, 8] }));
  assert.match(t, /from 4 to 8/);
  assert.match(t, /3 stocks, 8 minutes/);
  assert.match(t, /Regular matches Best of 5/);
});
