import test from 'node:test';
import assert from 'node:assert/strict';
import { league } from './league.js';

test('more claims and trade offers at once than there are database connections all get an answer', { timeout: 60_000 }, async () => {
  const L = await league(), nobody = '00000000-0000-4000-8000-000000000000';
  const l = await L.ok('POST', '/v1/leagues', 'ann', { seasonId: L.season.id, name: 'Rush', visibility: 'private', maxTeams: 4, teamName: 'A' });
  const all = Array.from({ length: 40 }, (_, i) => (i % 2 ? L.call('POST', `/v1/leagues/${l.id}/waiver-claims`, 'ann', { add: nobody }) : L.call('POST', `/v1/leagues/${l.id}/trades`, 'ann', { toTeamId: nobody, give: [nobody], get: [nobody] })));
  const late = new Promise<null>(r => setTimeout(() => r(null), 20_000).unref());
  const answers = await Promise.race([Promise.all(all), late]);
  assert.ok(answers, 'the server locked up');
  assert.ok(answers.every(a => a.s >= 400 && a.s < 500), JSON.stringify(answers.find(a => a.s >= 500)));
  await L.close();
});
