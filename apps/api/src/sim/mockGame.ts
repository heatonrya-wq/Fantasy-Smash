// Mock CPU game generator, used for dev seeds and end-to-end tests until the real runner exists.
// Strength follows effective level; produces stat lines and stock events in the same shape the parser emits.

import type { IngestEvent, IngestLine } from '../services/matches.js';

export interface MockFighter { id: string; level: number }

export function mockGame(home: MockFighter[], away: MockFighter[], rand: () => number, opts: { stocks?: number; hazards?: boolean; homeEdge?: number } = {}) {
  const stocksEach = opts.stocks ?? 4;
  const strength = (t: MockFighter[]) => t.reduce((a, f) => a + f.level, 0) / t.length;
  const sh = strength(home) + (opts.homeEdge ?? 0.35), sa = strength(away);
  const all = [...home, ...away];
  const side = new Map(all.map(f => [f.id, home.includes(f) ? 'home' : 'away']));
  const stocks = new Map(all.map(f => [f.id, stocksEach]));
  const L = new Map<string, IngestLine>(all.map(f => [f.id, {
    fighterId: f.id, kos: 0, ko_assists: 0, stocks_lost: 0, sds: 0, team_kills: 0, stocks_remaining: 0, damage_dealt: 0,
    damage_to_partner: 0, damage_taken: 0, spike_kos: 0, item_kos: 0, last_standing: false, game_win: false, shutout: false, comeback: false,
  }]));
  const events: IngestEvent[] = [];
  const stockNo = new Map(all.map(f => [f.id, 1]));
  const brink = { home: false, away: false };
  let frame = 0;
  const pSd = 0.1 + (opts.hazards ? 0.08 : 0);
  for (;;) {
    const aliveH = home.filter(f => stocks.get(f.id)! > 0), aliveA = away.filter(f => stocks.get(f.id)! > 0);
    if (!aliveH.length || !aliveA.length) break;
    const th = home.reduce((a, f) => a + stocks.get(f.id)!, 0), ta = away.reduce((a, f) => a + stocks.get(f.id)!, 0);
    if (th === 1 && ta >= 2) brink.home = true;
    if (ta === 1 && th >= 2) brink.away = true;
    const homeDies = rand() < sa ** 3 / (sa ** 3 + sh ** 3);
    const mine = homeDies ? aliveH : aliveA, opp = homeDies ? aliveA : aliveH;
    const victim = mine[Math.floor(rand() * mine.length)];
    const partner = mine.find(f => f.id !== victim.id);
    frame += 1500 + Math.floor(rand() * 2700);
    const pct = Math.round((55 + rand() * 110) * 10) / 10;
    const r = rand();
    let killer: MockFighter | null = null, teamKill = false, spike = false;
    if (r < pSd) L.get(victim.id)!.sds++;
    else if (r < pSd + 0.06 && partner) { killer = partner; teamKill = true; L.get(partner.id)!.team_kills++; L.get(partner.id)!.damage_to_partner += Math.round(pct * 4) / 10; }
    else {
      killer = [...opp].sort((a, b) => b.level + rand() * 4 - (a.level + rand() * 4))[0];
      const k = L.get(killer.id)!;
      k.kos++;
      if (rand() < 0.12) { spike = true; k.spike_kos++; }
      if (rand() < 0.08) k.item_kos++;
      const other = opp.find(f => f.id !== killer!.id);
      if (other && rand() < 0.5) L.get(other.id)!.ko_assists++;
    }
    const attackers = teamKill ? [...opp, partner!] : opp;
    for (const a of attackers) L.get(a.id)!.damage_dealt += Math.round((pct / attackers.length) * 10) / 10;
    L.get(victim.id)!.damage_taken! += pct;
    stocks.set(victim.id, stocks.get(victim.id)! - 1);
    L.get(victim.id)!.stocks_lost++;
    events.push({ victimFighterId: victim.id, killerFighterId: killer?.id ?? null, stockNumber: stockNo.get(victim.id)!, frame, percent: pct,
      blastZone: spike ? 'bottom' : rand() < 0.6 ? 'side' : 'top', sd: !killer, teamKill, spike, killMove: null });
    stockNo.set(victim.id, stockNo.get(victim.id)! + 1);
  }
  const winner = home.some(f => stocks.get(f.id)! > 0) ? 'home' : 'away';
  const survivors = all.filter(f => stocks.get(f.id)! > 0);
  const winnerLost = all.filter(f => side.get(f.id) === winner).reduce((a, f) => a + L.get(f.id)!.stocks_lost, 0);
  for (const f of all) {
    const l = L.get(f.id)!;
    l.stocks_remaining = stocks.get(f.id)!;
    l.game_win = side.get(f.id) === winner;
    l.last_standing = all.length > 2 && survivors.length === 1 && survivors[0].id === f.id;
    l.shutout = l.game_win && winnerLost === 0;
    l.comeback = l.game_win && brink[winner];
    l.damage_dealt = Math.round(l.damage_dealt * 10) / 10;
  }
  return { winner, lines: [...L.values()], events, durationFrames: frame + 600 };
}
