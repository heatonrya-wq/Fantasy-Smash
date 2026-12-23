import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSettings, setting, withSettings } from '../src/services/settings.js';
import { linesOn } from '../src/services/storylines.js';

test('an admin chooses what the show has on screen', () => {
  const config = { fighterCount: 26 }, code = (change: Record<string, unknown>) => { try { checkSettings(config, change, 26); return 'ok'; } catch (e: any) { return e.code; } };
  assert.deepEqual(['pregame', 'game 2', 'wrapup'].map(p => linesOn(config, p)), [3, 1, 1]);
  const quiet = withSettings(config, { 'show.storiesPregame': 0, 'show.storiesGame': 2, 'show.message': 'Grand Finals on Friday' });
  assert.deepEqual(['pregame', 'game 2', 'wrapup'].map(p => linesOn(quiet, p)), [0, 2, 1]);
  assert.equal(setting(quiet, 'show.message'), 'Grand Finals on Friday');
  assert.equal(setting(config, 'show.message'), null);
  assert.equal(code({ 'show.message': 'Grand Finals on Friday', 'show.cards': false }), 'ok');
  assert.equal(code({ 'show.message': null }), 'ok');
  for (const wrong of ['', '  ', 'x'.repeat(121), 5]) assert.equal(code({ 'show.message': wrong }), 'bad_setting');
  assert.equal(code({ 'show.storiesPregame': 4 }), 'bad_setting');
});
