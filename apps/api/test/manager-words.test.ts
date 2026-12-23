import test from 'node:test';
import assert from 'node:assert/strict';
import { settingsIssues } from '../src/domain/seasonRules.js';
import { allSettings, managerSetting, SETTINGS } from '../src/services/settings.js';

test('a manager season has no settings about votes, and keeps when matches lock', () => {
  const shown = Object.entries(SETTINGS).flatMap(([k, s]) => { const m = managerSetting(k, s); return m ? [[k, m] as const] : []; });
  for (const [k, s] of shown) assert.doesNotMatch(`${s.label} ${s.group} ${s.note ?? ''}`, /\bvot(e|es|ing|ers?)\b/i, k);
  assert.equal(shown.find(([k]) => k === 'gameDayVote.closesMinutesBefore')![1].label, 'Matches lock (minutes before)');
});

test('when votes open doesn’t limit when a manager season’s matches lock', () => {
  const v = { ...allSettings({}), 'gameDayVote.closesMinutesBefore': 30 }, rules = { baseHandicap: 1, homeHandicap: 0 };
  assert.deepEqual(settingsIssues(v, 96, rules).map(i => i.code), ['bad_vote_times']);
  assert.deepEqual(settingsIssues(v, 96, { ...rules, manager: { owners: 8 } }), []);
});
