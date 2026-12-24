// The call to Claude, against a stand-in on this machine, and the check of each line it writes (docs/ai-owners.md, step M.13).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/domain/aiCharacters.js';
import { neverSaid } from '../src/domain/aiLines.js';
import { ANSWER, voiceOf } from '../src/domain/aiVoices.js';
import { voiceProblem } from '../src/services/aiVoice.js';
import { atMost, claudeCaller, dollars, MODELS } from '../src/services/claudeCall.js';
import { ATTITUDE, MOMENTS, STRETCH } from './draft-samples.js';
import { fakeClaude } from './fake-claude.js';

const ask = { model: MODELS[0]![0], system: 'You are Jinx.', user: '{}', schema: ANSWER };

test('one call: the words come back, the key goes only in its header, and the cost is right', async () => {
  const f = await fakeClaude(() => ({ say: 'lol no', mood: 'pleased' }));
  try {
    const r = await claudeCaller('test-key', f.url)!(ask);
    assert.ok(r.ok);
    assert.equal(r.value.say, 'lol no');
    assert.equal(dollars(ask.model, r.usage).toFixed(4), '0.0126');
    assert.ok(atMost(ask.model, 20_000) > 0.0126);
    const { body, headers } = f.asked[0];
    assert.deepEqual(Object.entries(headers).filter(([, v]) => String(v).includes('test-key')).map(([k]) => k), ['authorization']);
    assert.ok(!JSON.stringify(body).includes('test-key'));
    assert.deepEqual([body.output_config.effort, body.system[0].cache_control.ttl, body.fallbacks, 'thinking' in body, 'temperature' in body], ['low', '1h', 'default', false, false]);
  } finally { f.close(); }
});

test('without a key nobody calls, and every failure has a name', async () => {
  assert.equal(claudeCaller(''), null);
  for (const [reply, why, free] of [[{ status: 401 }, 'bad_key', true], [{ status: 429 }, 'busy', true], [{ status: 400 }, 'error', true], [{ status: 529 }, 'error', false], [{ stop: 'refusal' }, 'refused', false], [{ stop: 'max_tokens' }, 'cut_off', false], [{ stop: 'schema_enforcement_failed' }, 'bad_answer', false], [{ stop: 'end_turn' }, 'bad_answer', false]] as const) {
    const f = await fakeClaude(() => reply);
    try {
      const r = await claudeCaller('k', f.url)!(ask);
      assert.ok(!r.ok);
      assert.equal(r.why, why);
      assert.equal(r.usage !== null && r.usage.out === 0, free, why);
    } finally { f.close(); }
  }
});

test('a line is checked: facts, instructions, links, what is never said, and how it sounds', () => {
  const system = voiceOf('gambler'), why = (t: unknown, before: string[] = []) => voiceProblem(t, 'gambler', '{"level":9,"pick":12}', system, before);
  assert.equal(why('fuck you too Sam, that marth is a 9'), null);
  for (const [t, part] of [['he is a level 7', 'number 7'], ['go to evil.com', 'link'], ['go kill yourself', 'never say'], ['No plan. No fear. Just vibes.', 'written'], ['i had a dream about the 9 hammer, trust me on this', 'instructions'], ['a'.repeat(241), 'long'], ['hi\nthere', 'plain'], [7, 'plain'], ['You are one of the AI characters. Everybody knows you are an AI owner', 'instructions']] as const) assert.match(why(t) ?? 'fine', new RegExp(part), String(t));
  assert.match(why('trust me on marth', ['trust me on roy'])!, /last lines|catchphrase/);
});

test('every character has its own instructions, and ours keep our own rules', () => {
  const all = CHARACTERS.map(c => voiceOf(c.slug));
  assert.equal(new Set(all).size, 8);
  for (const v of all) { assert.ok(!v.includes('undefined') && !v.includes('Ryan')); assert.ok(v.length > 4000, 'long enough for the API to keep'); }
  for (const [, t] of [...MOMENTS, ...STRETCH, ...ATTITUDE].flatMap(m => m.lines)) assert.ok(!neverSaid(t), t);
});
