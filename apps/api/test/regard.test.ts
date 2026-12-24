// How a person talks to an AI owner lasts, each character in its own way (docs/ai-owners.md, "How they take you").

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { soundsWritten } from '../src/domain/plainTalk.js';
import { regardFor, TEMPER, toneOf, type Remark } from '../src/domain/regard.js';
import { ATTITUDE } from './draft-samples.js';

const r = (tone: Remark['tone'], ago: number): Remark => ({ tone, ago });

test('an insult is felt, a grudge is earned, and one nice line does not wipe it out', () => {
  for (const c of Object.keys(TEMPER)) {
    assert.equal(regardFor(c, []), 'even');
    assert.equal(regardFor(c, [r('rude', 0)]), 'annoyed', c);
    assert.equal(regardFor(c, [r('rude', 0), r('rude', 0)]), 'grudge', c);
    assert.notEqual(regardFor(c, [r('rude', 0), r('nice', 0)]), 'even', c);
    assert.equal(regardFor(c, [r('nice', 0), r('nice', 0)]), 'warm', c);
  }
});

test('each forgives in its own way', () => {
  const held = [r('rude', 3), r('rude', 2)];
  assert.equal(regardFor('gambler', [r('rude', 4), r('rude', 4)]), 'even', 'Jinx has forgotten');
  assert.equal(regardFor('detective', [r('rude', 200), r('rude', 199)]), 'annoyed', 'Moth has not, weeks later');
  assert.equal(regardFor('grandmother', [...held, r('sorry', 0)]), 'annoyed');
  assert.equal(regardFor('loyalist', [...held, r('sorry', 0)]), 'even', 'Reef lets it go');
  assert.equal(regardFor('detective', [...held, r('sorry', 0)]), 'grudge', 'Moth does not');
  assert.equal(regardFor('hoarder', [r('rude', 1), r('sorry', 1), r('rude', 0), r('rude', 0), r('sorry', 0)]), 'annoyed', 'a second apology is worth less');
});

test('tone by rule', () => {
  for (const t of ['hey fuck you for taking fox', 'hey f*ck u for taking fox', 'shut up quill', 'sorry not sorry', 'you’re an idiot', 'Jinx, Roy is a terrible pick and you have no idea what you’re doing', 'moth your team is awful', 'you don’t know what you’re doing']) assert.equal(toneOf(t), 'rude', t);
  for (const t of ['my bad moth', 'I’m sorry nana']) assert.equal(toneOf(t), 'sorry', t);
  for (const t of ['thanks dottie', 'nice pick']) assert.equal(toneOf(t), 'nice', t);
  for (const t of ['fuck I wanted fox', 'who is next', 'that fighter sucks', 'I made a terrible pick', 'my team is awful', 'I have no idea what to pick', 'is Roy a good fighter']) assert.equal(toneOf(t), 'plain', t);
});

test('the attitude samples are written by the same rules', () => {
  for (const [who, text] of ATTITUDE.flatMap(m => m.lines)) if (!['Ryan', 'Theo'].includes(who)) assert.equal(soundsWritten(text), null, `${who}: ${text}`);
});
