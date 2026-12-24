// Lines that sound written must not get through (docs/not-like-ai.md). The bad ones are all our own.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { againSoSoon, likeBefore, soundsWritten } from '../src/domain/plainTalk.js';
import { MOMENTS, STRETCH } from './draft-samples.js';

const BAD = [
  'The clock ran out at Ryan’s desk. No note. No struggle. Just an empty chair and a Jigglypuff.',
  'Your loss was not unlucky. It was arithmetic.',
  'One result is not a trend.* (*It is becoming one.)',
  'You have Fox, friend. I have Falco. We should talk.',
  'Darlings. Hold your applause. No, don’t. ZELDA! The curtain rises, and Ryan, sweetheart, you have a wonderful seat. In the back.',
  'Ryan. Fox was the first row of my table. I had laminated the table.* (*I am now printing a new one.)',
  'ok so the coin said no. asked the coin again. coin said GAME AND WATCH. Ryan are you seeing this?? nobody else is seeing this',
  'Jinx laughed too quickly. I wrote that down. I wrote you down too, Ryan.',
  'There’s two of them! Two! In one! Nobody look. Ryan, you’re looking. I’m putting them in the good drawer.',
  'It counts as one fighter, Dottie. We have been over this. There was a chart. I made it.',
  'HERO. what does he do? NOBODY KNOWS. he doesn’t know',
  'TOLD you. told you told you. nobody listens. again. AGAIN',
  'Falcon — my favorite kind of trouble.',
  'It isn’t a reach, it’s a statement.',
  'A testament to patience.',
];

test('our own bad lines are all caught', () => {
  assert.deepEqual(BAD.filter(t => soundsWritten(t) === null), []);
});

test('the sample lines pass, and nobody repeats a shape', () => {
  for (const draft of [MOMENTS, STRETCH]) {
    const said = new Map<string, string[]>();
    for (const [who, text] of draft.flatMap(m => m.lines)) {
      if (['Ryan', 'Theo'].includes(who)) continue; // people type what they like
      assert.equal(soundsWritten(text), null, `${who}: ${text}`);
      assert.ok(!likeBefore(text, (said.get(who) ?? []).slice(-3)), `${who} again: ${text}`);
      assert.ok(!againSoSoon(who, text, said.get(who) ?? []), `${who}, the catchphrase again: ${text}`);
      said.set(who, [...said.get(who) ?? [], text]);
    }
  }
});

test('a catchphrase is welcome, but not in every line', () => {
  assert.equal(soundsWritten('Zelda AND Peach. The rest of you can go home, darlings'), null);
  assert.deepEqual([againSoSoon('star', 'Cloud, darling.', ['Hello, darlings']), againSoSoon('star', 'Cloud, darling.', ['Hello, darlings', 'ugh'])], [true, false]);
});

test('ordinary talk gets through', () => {
  for (const t of ['oh come on', 'No, I had Olimar next.', 'I don’t know who that is', 'not again', 'are you sure? he’s only a 6', 'Lucas, Ness and Kirby. I’m happy with that.']) assert.equal(soundsWritten(t), null, t);
  assert.ok(likeBefore('I had Olimar next.', ['I had Shulk there.']) && likeBefore('why Falco?', ['Why Falco']) === false);
});
