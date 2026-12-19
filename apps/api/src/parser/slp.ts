// Frame-based Slippi replay parser with doubles attribution.
// slippi-js's built-in getStats() only covers 1v1, so KO credit, assists, team-kills and SDs are computed here.

import { SlippiGame } from '@slippi/slippi-js/node';

/** A death counts as an SD if the victim wasn't hit this stock, or the last hit was longer ago than this. */
export const SD_WINDOW_FRAMES = 600; // 10 seconds
/** A bottom blast-zone KO within this many frames (1 s) of the hit counts as a spike/meteor. Heuristic; tune on real CPU replays. */
export const SPIKE_WINDOW_FRAMES = 60;

export interface ParsedLine {
  playerIndex: number;
  port: number;
  characterId: number;
  teamId: number;
  cpuLevel: number | null;
  kos: number;
  ko_assists: number;
  stocks_lost: number;
  sds: number;
  team_kills: number;
  stocks_remaining: number;
  damage_dealt: number;
  damage_to_partner: number;
  damage_taken: number;
  spike_kos: number;
  item_kos: number;
  last_standing: boolean;
  game_win: boolean;
  shutout: boolean;
  comeback: boolean;
}

export interface ParsedEvent {
  victim: number;
  stockNumber: number;
  frame: number;
  percent: number;
  blastZone: 'top' | 'side' | 'bottom' | 'star' | 'other';
  killer: number | null;
  sd: boolean;
  teamKill: boolean;
  spike: boolean;
  killMove: number | null;
}

export interface ParsedGame {
  stageId: number | null;
  isTeams: boolean;
  durationFrames: number;
  endReason: 'stocks' | 'time' | 'no_contest' | 'unknown';
  winnerTeam: number | null;
  lines: ParsedLine[];
  events: ParsedEvent[];
  slpVersion: string | null;
}

function blastZone(actionStateId: number | null | undefined): ParsedEvent['blastZone'] {
  switch (actionStateId) {
    case 0: return 'bottom';
    case 1: case 2: return 'side';
    case 3: return 'top';
    case 4: case 5: case 6: case 7: case 8: case 9: case 10: return 'star';
    default: return 'other';
  }
}

export function parseReplay(source: string | Buffer): ParsedGame {
  const game = new SlippiGame(source as any);
  const settings = game.getSettings();
  if (!settings) throw new Error('replay has no game settings');
  const players = settings.players.filter(p => p.type !== 3);
  const isTeams = !!settings.isTeams;
  const teamOf = new Map<number, number>(players.map(p => [p.playerIndex, isTeams ? (p.teamId ?? p.playerIndex) : p.playerIndex]));
  const frames = game.getFrames();
  const order = Object.keys(frames).map(Number).sort((a, b) => a - b);

  type Track = {
    stocks: number | null; percent: number; maxPercent: number; stockNumber: number;
    lastHit: { by: number; frame: number; move: number | null } | null; damageBy: Map<number, number>;
  };
  const track = new Map<number, Track>();
  const lines = new Map<number, ParsedLine>();
  for (const p of players) {
    track.set(p.playerIndex, { stocks: null, percent: 0, maxPercent: 0, stockNumber: 1, lastHit: null, damageBy: new Map() });
    lines.set(p.playerIndex, {
      playerIndex: p.playerIndex, port: p.port, characterId: p.characterId ?? -1, teamId: teamOf.get(p.playerIndex)!,
      cpuLevel: p.type === 1 ? (p.cpuLevel ?? null) : null, kos: 0, ko_assists: 0, stocks_lost: 0, sds: 0, team_kills: 0,
      stocks_remaining: 0, damage_dealt: 0, damage_to_partner: 0, damage_taken: 0, spike_kos: 0, item_kos: 0,
      last_standing: false, game_win: false, shutout: false, comeback: false,
    });
  }
  const teams = [...new Set(teamOf.values())];
  const brink = new Map<number, boolean>(teams.map(t => [t, false]));
  const events: ParsedEvent[] = [];

  for (const f of order) {
    const fr = frames[f];
    for (const p of players) {
      const post = fr.players?.[p.playerIndex]?.post;
      if (!post) continue;
      const t = track.get(p.playerIndex)!;
      const line = lines.get(p.playerIndex)!;
      const stocks = post.stocksRemaining ?? null;
      const pct = post.percent ?? 0;

      if (pct > t.percent + 0.001) {
        const delta = pct - t.percent;
        line.damage_taken += delta;
        const by = post.lastHitBy;
        if (by !== null && by !== undefined && by !== p.playerIndex && lines.has(by)) {
          const attacker = lines.get(by)!;
          if (teamOf.get(by) === teamOf.get(p.playerIndex)) attacker.damage_to_partner += delta;
          else attacker.damage_dealt += delta;
          t.damageBy.set(by, (t.damageBy.get(by) ?? 0) + delta);
          const attackerPost = fr.players?.[by]?.post;
          t.lastHit = { by, frame: f, move: attackerPost?.lastAttackLanded ?? null };
        }
      }

      if (t.stocks !== null && stocks !== null && stocks < t.stocks) {
        const hit = t.lastHit && f - t.lastHit.frame <= SD_WINDOW_FRAMES ? t.lastHit : null;
        const zone = blastZone(post.actionStateId);
        const killer = hit ? hit.by : null;
        const teamKill = killer !== null && teamOf.get(killer) === teamOf.get(p.playerIndex);
        const spike = killer !== null && !teamKill && zone === 'bottom' && f - hit!.frame <= SPIKE_WINDOW_FRAMES;
        events.push({
          victim: p.playerIndex, stockNumber: t.stockNumber, frame: f, percent: Math.round(t.maxPercent * 10) / 10,
          blastZone: zone, killer, sd: killer === null, teamKill, spike, killMove: hit?.move ?? null,
        });
        line.stocks_lost++;
        if (killer === null) line.sds++;
        else if (teamKill) lines.get(killer)!.team_kills++;
        else {
          const k = lines.get(killer)!;
          k.kos++;
          if (spike) k.spike_kos++;
          for (const [by, dmg] of t.damageBy) {
            if (by !== killer && dmg > 0 && teamOf.get(by) !== teamOf.get(p.playerIndex)) lines.get(by)!.ko_assists++;
          }
        }
        t.stockNumber++;
        t.lastHit = null;
        t.damageBy = new Map();
        t.maxPercent = 0;
      }
      t.stocks = stocks;
      t.percent = pct;
      t.maxPercent = Math.max(t.maxPercent, pct);
    }
    // comeback tracking: a team down to its last stock while every opponent team still has 2+
    const teamStocks = new Map<number, number>();
    for (const p of players) {
      const s = track.get(p.playerIndex)!.stocks;
      if (s !== null) teamStocks.set(teamOf.get(p.playerIndex)!, (teamStocks.get(teamOf.get(p.playerIndex)!) ?? 0) + s);
    }
    for (const [team, s] of teamStocks) {
      const others = [...teamStocks].filter(([o]) => o !== team).map(([, v]) => v);
      if (s === 1 && others.length && others.every(v => v >= 2)) brink.set(team, true);
    }
  }

  for (const p of players) lines.get(p.playerIndex)!.stocks_remaining = track.get(p.playerIndex)!.stocks ?? 0;

  const end = game.getGameEnd();
  const method = end?.gameEndMethod;
  const endReason: ParsedGame['endReason'] = method === 1 ? 'time' : method === 2 || method === 3 ? 'stocks' : method === 7 ? 'no_contest' : 'unknown';
  const teamTotals = new Map<number, { stocks: number; percent: number }>();
  for (const p of players) {
    const team = teamOf.get(p.playerIndex)!;
    const cur = teamTotals.get(team) ?? { stocks: 0, percent: 0 };
    const tr = track.get(p.playerIndex)!;
    cur.stocks += tr.stocks ?? 0;
    if ((tr.stocks ?? 0) > 0) cur.percent += tr.percent;
    teamTotals.set(team, cur);
  }
  let winnerTeam: number | null = null;
  if (endReason !== 'no_contest') {
    const ranked = [...teamTotals].sort((a, b) => b[1].stocks - a[1].stocks || a[1].percent - b[1].percent);
    const [first, second] = ranked;
    if (first && (!second || first[1].stocks > second[1].stocks || first[1].percent < second[1].percent)) winnerTeam = first[0];
  }
  const survivors = players.filter(p => (track.get(p.playerIndex)!.stocks ?? 0) > 0);
  const winnerLost = players.filter(p => teamOf.get(p.playerIndex) === winnerTeam).reduce((a, p) => a + lines.get(p.playerIndex)!.stocks_lost, 0);
  for (const p of players) {
    const l = lines.get(p.playerIndex)!;
    l.damage_dealt = Math.round(l.damage_dealt * 10) / 10;
    l.damage_to_partner = Math.round(l.damage_to_partner * 10) / 10;
    l.damage_taken = Math.round(l.damage_taken * 10) / 10;
    l.game_win = winnerTeam !== null && l.teamId === winnerTeam;
    l.last_standing = survivors.length === 1 && survivors[0].playerIndex === p.playerIndex && players.length > 2;
    l.shutout = l.game_win && winnerLost === 0;
    l.comeback = l.game_win && !!brink.get(l.teamId);
  }

  return {
    stageId: settings.stageId ?? null,
    isTeams,
    durationFrames: order.length ? order[order.length - 1] : 0,
    endReason,
    winnerTeam,
    lines: [...lines.values()],
    events,
    slpVersion: settings.slpVersion ?? null,
  };
}
