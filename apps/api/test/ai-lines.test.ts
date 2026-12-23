// What AI owners say: every written line keeps to its character, none repeats too soon, and nothing false or secret gets through
// (docs/ai-owners.md, step M.11).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/domain/aiCharacters.js';
import { fill, lineProblem, linesFor, LONGEST, OCCASIONS, pickLine, SHOW_OCCASIONS, SLOTS, type Hidden } from '../src/domain/aiLines.js';
import { rng } from '../src/domain/odds.js';

/** Words a character never uses, from the voice guides. */
const NEVER: Record<string, RegExp> = {
  shark: /\b(sorry|please|fair)\b/i, hoarder: /\b(take it|spare|enough)\b/i, professor: /\b(luck|unlucky|feel|maybe)\b|!|n['’]t\b|['’](ll|re|ve|m)\b/i, gambler: /\b(careful|safe|sensible|plan)\b/i,
  loyalist: /\b(value|assets?|price)\b|\bI\b/, grandmother: /\b(damn|angry|hate)\b/i, detective: /\bI trust\b|!/i, star: /\bteam\b|my fault/i,
};
const longest = Object.fromEntries(SLOTS.map(s => [s, 'x'.repeat(s === 'opponent' || s === 'team' ? 40 : 24)]));

test('every written line is in its character’s voice, short, and without a number of its own', () => {
  const ids = new Set<string>(), wrong: string[] = [];
  for (const c of CHARACTERS) for (const on of [...OCCASIONS, ...SHOW_OCCASIONS]) {
    const lines = linesFor(c.slug, on);
    assert.ok(lines.length >= 8, `${c.name}, ${on}: ${lines.length}`);
    for (const { id, text } of lines) {
      const said = text.replace(/\{\w+\}/g, 'X');
      if (ids.has(id)) wrong.push(`twice: ${text}`);
      ids.add(id);
      if (NEVER[c.slug]!.test(said)) wrong.push(`${c.name} never says that: ${text}`);
      if ((SHOW_OCCASIONS as readonly string[]).includes(on) && (text.length > LONGEST.show || /\{(count|thing|week)\}/.test(text) || (['before', 'playoffs'].includes(on) && text.includes('{score}')))) wrong.push(`not for the show: ${text}`);
      if (/\d/.test(text) || fill(text, longest).length > LONGEST.offer) wrong.push(`number or too long: ${text}`);
      for (const [, k] of text.matchAll(/\{(\w+)\}/g)) if (!(SLOTS as readonly string[]).includes(k!) || (['named', 'unanswered'].includes(on) && k !== 'opponent') || (['won', 'lost'].includes(on) && k === 'thing')) wrong.push(`can’t be filled: ${text}`);
    }
  }
  assert.deepEqual(wrong, []);
});

test('no line comes again while another fits, and one is used only when it is true', () => {
  const rand = rng(3), slots = { opponent: 'Ann', team: 'Fire', score: '3–1' };
  for (const c of CHARACTERS) {
    const said: string[] = [], usual = linesFor(c.slug, 'won').filter(l => !l.again);
    for (let i = 0; i < usual.length * 3; i++) said.push(pickLine(c.slug, 'won', slots, said, rand)!.id);
    for (let i = 0; i < 3; i++) assert.equal(new Set(said.slice(i * usual.length, (i + 1) * usual.length)).size, usual.length, c.name);
    assert.ok(said.every((id, i) => id !== said[i - 1]));
    assert.ok(usual.length < linesFor(c.slug, 'won').length, 'a line about having met before waits until they have');
    for (let i = 0; i < 40; i++) assert.doesNotMatch(pickLine(c.slug, 'offering', { opponent: 'Ann' }, [], rand)!.text, /[{}]/);
  }
});

test('what a fighter gives up stays secret in words too, until a match has shown it', () => {
  const at = (paying: string[]): Hidden => ({ things: [], fighters: ['Fox', 'Zelda'], teams: ['Fire Cast'], paying }), why = (t: string, paying = ['Fox']) => lineProblem(t, 'chat', at(paying), { opponent: 'Ann', team: 'Fire Cast' });
  for (const t of ['Fox starts hurt this time.', 'My team is weaker than it looks.', 'We’re holding back, {opponent}.', 'Watch {team} play at a lower level.', 'I gave up a stock for this.', 'Fire Cast begins bruised.']) { assert.equal(why(t), 'gives_away', t); assert.equal(why(t, []), null, t); }
  for (const t of ['Your side looks weak, {opponent}.', 'Fox had a good night.', 'We will win this.']) assert.equal(why(t), null, t);
});

test('a planted secret, a wrong number, a link and a rude word are all refused', () => {
  const hidden: Hidden = { things: ['Home-Run Bat', 'Pokémon Stadium'], fighters: ['Fox', 'Zelda'], teams: ['Fire Cast'] }, slots = { opponent: 'Ann', team: 'Fire Cast', score: '3–1' };
  const why = (t: unknown, open: string[] = []) => lineProblem(t, 'chat', hidden, slots, open);
  assert.equal(why('{score}, {opponent}. I believe that is called a pattern.'), null);
  assert.equal(why('Fox had a good night.'), null);
  const bad: Array<[unknown, string]> = [['Bring the home run bat!', 'gives_away'], ['See you at Pokemon Stadium', 'gives_away'], ['Fox joins Fire Cast', 'gives_away'], ['Zelda is on {team} now', 'gives_away'],
    ['We won 3-0', 'has_number'], ['We have beaten you three times', 'has_number'], ['We won \uFF13 times', 'has_number'], ['Look at evil.com', 'has_link'], ['see https://x', 'has_link'], ['my key is fsk_abc', 'has_link'], ['what the fuck', 'not_allowed'],
    ['{week} weeks', 'bad_slot'], ['{constructor}', 'bad_slot'], ['a {b', 'bad_slot'], ['line\nline', 'not_plain'], ['<b>hi</b>', 'not_plain'], ['', 'not_plain'], [7, 'not_plain'], ['a'.repeat(281), 'too_long'], ['hi\u202Ethere', 'not_plain']];
  for (const [text, reason] of bad) assert.equal(why(text), reason, String(text));
  assert.equal(why('The Home-Run Bat is yours, {opponent}.', ['Home-Run Bat']), null, 'what the offer shows may be named');
});
