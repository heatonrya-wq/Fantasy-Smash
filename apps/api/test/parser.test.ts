import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SlippiGame } from '@slippi/slippi-js/node';
import { parseReplay, resolveDeath } from '../src/parser/slp.js';

const fx = (n: string) => fileURLToPath(new URL(`./fixtures/${n}.slp`, import.meta.url));
const has = (n: string) => existsSync(fx(n));
const skip = !has('doubles') ? 'run scripts/fetch-fixtures.sh first' : undefined;

test('doubles replay: every death is accounted for exactly once', { skip }, () => {
  const g = parseReplay(fx('doubles'));
  assert.equal(g.isTeams, true);
  assert.equal(g.lines.length, 4);
  const lost = g.lines.reduce((a, l) => a + l.stocks_lost, 0);
  const credited = g.lines.reduce((a, l) => a + l.kos + l.team_kills + l.sds, 0);
  assert.equal(lost, credited);
  assert.equal(lost, g.events.length);
  assert.ok(g.winnerTeam !== null);
  for (const l of g.lines) assert.equal(l.game_win, l.teamId === g.winnerTeam);
  const winners = g.lines.filter(l => l.game_win);
  assert.ok(winners.some(l => l.stocks_remaining > 0));
  assert.ok(g.lines.filter(l => !l.game_win).every(l => l.stocks_remaining === 0));
  // team-kills are credited to a partner, never an opponent
  for (const e of g.events.filter(e => e.teamKill)) {
    const v = g.lines.find(l => l.playerIndex === e.victim)!, k = g.lines.find(l => l.playerIndex === e.killer)!;
    assert.equal(v.teamId, k.teamId);
  }
  assert.ok(g.lines.reduce((a, l) => a + l.team_kills, 0) > 0, 'this fixture has team-kills');
  assert.equal(g.lines.filter(l => l.last_standing).length, 1);
});

for (const name of ['test', 'sheik_vs_ics_yoshis']) {
  test(`1v1 replay ${name}: KO credit matches slippi-js`, { skip }, () => {
    const g = parseReplay(fx(name));
    const s = new SlippiGame(fx(name)).getStats()!;
    for (const o of s.overall) {
      const l = g.lines.find(x => x.playerIndex === o.playerIndex)!;
      assert.equal(l.kos + 0, o.killCount - g.lines.filter(x => x.playerIndex !== o.playerIndex).reduce((a, x) => a + x.sds, 0));
      assert.ok(Math.abs(l.damage_dealt - o.totalDamage) <= o.totalDamage * 0.03 + 6, `damage ${l.damage_dealt} vs ${o.totalDamage}`);
    }
    assert.equal(g.lines.find(l => l.game_win)!.stocks_remaining > 0, true);
  });
}

test('Ice Climbers: Nana does not create extra lines or deaths', { skip }, () => {
  const g = parseReplay(fx('sheik_vs_ics_yoshis'));
  assert.equal(g.lines.length, 2);
  const ics = g.lines.find(l => l.characterId === 14)!;
  assert.equal(ics.stocks_lost, 4);
});

test('no-contest replays have no winner', { skip }, () => {
  const g = parseReplay(fx('unranked_game1'));
  assert.equal(g.endReason, 'no_contest');
  assert.equal(g.winnerTeam, null);
});

// CPU doubles recorded by tools/runner. These stay local, like the other fixtures. The expected deaths were reviewed by hand.
const runnerGame = (n: string) => ({ skip: !has(n) ? `${n}.slp is only on the runner PC` : undefined });

test('cloaked fighters launched without damage are KOs, not self-destructs', runnerGame('runner_cloaking'), () => {
  const g = parseReplay(fx('runner_cloaking'));
  const launched = g.events.find(e => e.frame === 10104)!;
  assert.deepEqual(g.events.filter(e => e.spike).map(e => e.frame), [12764]);
  assert.equal(launched.blastZone, 'star');
  assert.equal(launched.sd, false);
  assert.deepEqual(g.events.filter(e => e.sd).map(e => e.frame), [2114]);
});

test('item KOs are counted, and character projectiles are not items', runnerGame('runner_cloaking'), () => {
  const g = parseReplay(fx('runner_cloaking'));
  const items = g.events.filter(e => e.itemKo);
  assert.ok(items.length >= 2);
  assert.equal(g.lines.reduce((a, l) => a + l.item_kos, 0), items.length);
  assert.equal(g.events.find(e => e.frame === 8297)!.itemKo, false);
});

test('off-screen damage does not extend KO credit', runnerGame('runner_pokemon'), () => {
  const g = parseReplay(fx('runner_pokemon'));
  // P4 hit P1 at 7017, but Melee cleared the owner at 7100, before the fall.
  assert.deepEqual(g.events.filter(e => e.sd).map(e => e.frame), [3848, 3861, 7315, 8461]);
  assert.equal(g.lines.reduce((a, l) => a + l.kos + l.team_kills + l.sds, 0), g.lines.reduce((a, l) => a + l.stocks_lost, 0));
  assert.ok(g.lines.every(l => l.damage_to_partner === 0), 'team attack was off');
});

const teams = new Map([[0, 0], [1, 0], [2, 1], [3, 1]]);
const blow = { by: 2, frame: 100, move: 12, downward: true, item: false, held: false };

test('the recorded KO owner overrides the timer and stale hit metadata', () => {
  assert.equal(resolveDeath(0, 2, blow, 701, 'bottom', teams).killer, 2);
  for (const owner of [6, 0]) {
    assert.deepEqual(resolveDeath(0, owner, blow, 130, 'bottom', teams),
      { killer: null, sd: true, spike: false, itemKo: false, teamKill: false, killMove: null });
  }
  assert.deepEqual(resolveDeath(0, 3, { ...blow, item: true }, 130, 'bottom', teams),
    { killer: 3, sd: false, spike: false, itemKo: false, teamKill: false, killMove: null });
});

test('instance-only throws and missing owner data have bounded fallback credit', () => {
  const grab = { ...blow, held: true };
  assert.equal(resolveDeath(0, 6, grab, 700, 'side', teams).killer, 2);
  assert.equal(resolveDeath(0, 6, grab, 701, 'side', teams).sd, true);
  assert.equal(resolveDeath(0, undefined, blow, 130, 'bottom', teams).killer, 2);
  assert.equal(resolveDeath(0, 6, null, 130, 'bottom', teams).sd, true);
});

test('spike bonus requires a recent downward opponent hit and a bottom exit', () => {
  assert.equal(resolveDeath(0, 2, blow, 160, 'bottom', teams).spike, true);
  assert.equal(resolveDeath(0, 2, blow, 161, 'bottom', teams).spike, false);
  assert.equal(resolveDeath(0, 2, blow, 130, 'side', teams).spike, false);
  assert.equal(resolveDeath(0, 2, { ...blow, downward: false }, 140, 'bottom', teams).spike, false);
  const friendly = resolveDeath(0, 1, { ...blow, by: 1, item: true }, 130, 'bottom', teams);
  assert.ok(friendly.teamKill && !friendly.spike && !friendly.itemKo);
});
