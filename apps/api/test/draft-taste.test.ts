// AI owners draft by their characters (docs/ai-owners.md, Taste): each builds a team of its own kind, and none falls far behind for it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/domain/aiCharacters.js';
import { choose, CREWS, MOST_REACH, TASTES, type Free, type Made, type Why } from '../src/domain/draftTaste.js';
import { rng } from '../src/domain/odds.js';
import { ULTIMATE_CHARACTERS } from '../src/seed/ultimateCatalog.js';

const slugs = ULTIMATE_CHARACTERS.map(c => c[1]), free = (over: Record<string, number>): Free[] => Object.entries(over).map(([slug, level]) => ({ id: slug, slug, level }));
const pick = (who: string, left: Record<string, number>, made: Made[] = []) => choose({ ...TASTES[who]!, chance: 0 }, 'me', free(left), made, () => 0);

test('every character has a taste, and every fighter in it exists', () => {
  assert.deepEqual(Object.keys(TASTES).sort(), CHARACTERS.map(c => c.slug).sort());
  for (const [who, t] of Object.entries(TASTES)) {
    for (const s of [...t.loves, ...t.refuses]) assert.ok(slugs.includes(s), `${who}: ${s}`);
    assert.ok(!t.loves.some(s => t.refuses.includes(s)) && t.reach <= MOST_REACH, who);
  }
  const all = CREWS.flat();
  assert.ok(all.every(s => slugs.includes(s)) && new Set(all).size === all.length);
});

test('a favourite is worth a somewhat lower level, never a thrown away pick, and the reason comes with it', () => {
  assert.deepEqual(pick('star', { mario: 9, zelda: 8 }), { id: 'zelda', why: { kind: 'love' } });
  assert.deepEqual(pick('star', { mario: 9, zelda: 6 }), { id: 'mario', why: { kind: 'best' } });
  assert.equal(pick('grandmother', { snake: 9, mario: 7 }).id, 'mario', 'not Snake');
  assert.equal(pick('grandmother', { snake: 9, mario: 6 }).id, 'snake', 'before throwing the pick away');
  assert.deepEqual(pick('loyalist', { mario: 9, falco: 8 }, [{ slug: 'fox', owner: 'me' }]), { id: 'falco', why: { kind: 'crew', because: 'fox', owner: 'me' } });
  assert.deepEqual(pick('shark', { mario: 9, falco: 8 }, [{ slug: 'fox', owner: 'you' }]), { id: 'falco', why: { kind: 'snatch', because: 'fox', owner: 'you' } });
  assert.deepEqual(pick('detective', { mario: 9, falco: 8 }, [{ slug: 'fox', owner: 'you' }, { slug: 'snake', owner: 'you' }]), { id: 'falco', why: { kind: 'spite', because: 'snake', owner: 'you' } });
  assert.equal(pick('hoarder', { falco: 9, mario: 9 }, [{ slug: 'fox', owner: 'me' }]).id, 'mario', 'one of everything');
});

test('over 1,000 drafts of eight characters each builds its own kind of team, and none ends far behind', () => {
  const N = 1000, SIZE = 12, sum = new Map(CHARACTERS.map(c => [c.slug, { level: 0, worst: 0, loved: 0, others: 0, refused: 0, crew: 0, why: {} as Record<string, number> }]));
  for (let n = 0; n < N; n++) {
    const rand = rng(7000 + n), left: Free[] = slugs.map(slug => ({ id: slug, slug, level: 1 + Math.floor(rand() * 9) })), made: Array<Made & { level: number; why: Why }> = [];
    const order = CHARACTERS.map(c => ({ s: c.slug, at: rand() })).sort((a, b) => a.at - b.at).map(x => x.s);
    for (let r = 0; r < SIZE; r++) for (const who of r % 2 ? [...order].reverse() : order) {
      const best = Math.max(...left.map(f => f.level)), { id, why } = choose(TASTES[who]!, who, left, made, rand), i = left.findIndex(f => f.id === id), f = left.splice(i, 1)[0]!;
      assert.ok(best - f.level <= MOST_REACH);
      made.push({ slug: f.slug, owner: who, level: f.level, why });
    }
    const mean = made.reduce((s, m) => s + m.level, 0) / order.length;
    for (const who of order) {
      const s = sum.get(who)!, team = made.filter(m => m.owner === who), level = team.reduce((x, m) => x + m.level, 0), t = TASTES[who]!;
      s.level += level / mean; s.worst = Math.min(s.worst, level / mean - 1);
      s.loved += team.filter(m => t.loves.includes(m.slug)).length / t.loves.length; s.refused += team.filter(m => t.refuses.includes(m.slug)).length / t.refuses.length;
      s.crew += team.filter(m => team.some(o => o !== m && CREWS.some(c => c.includes(m.slug) && c.includes(o.slug)))).length;
      for (const m of team) s.why[m.why.kind] = (s.why[m.why.kind] ?? 0) + 1;
    }
  }
  const pct = (n: number) => Math.round(n * 1000) / 10;
  console.log([...sum].map(([who, s]) => `${who}: strength ${pct(s.level / N)}% of average, worst ${pct(1 + s.worst)}%, gets a favourite ${pct(s.loved / N)}%, a refused one ${pct(s.refused / N)}%, ${(s.crew / N).toFixed(1)} of 12 with crew, ${JSON.stringify(Object.fromEntries(Object.entries(s.why).map(([k, v]) => [k, pct(v / N / SIZE)])))}`).join('\n'));
  for (const [who, s] of sum) {
    assert.ok(Math.abs(s.level / N - 1) < 0.04, `${who} is too far from the others: ${s.level / N}`);
    assert.ok(s.loved / N > 0.2 && s.refused / N < 0.06, `${who} doesn't draft by its taste: ${s.loved / N}, ${s.refused / N}`); // 12.5% would be no taste at all
  }
  assert.ok(sum.get('loyalist')!.crew > 1.5 * sum.get('hoarder')!.crew);
});
