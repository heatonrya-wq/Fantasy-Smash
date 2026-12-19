// Frame-based Slippi replay parser with doubles attribution.
// slippi-js's built-in getStats() only covers 1v1, so KO credit, assists, team-kills and SDs are computed here.

import { SlippiGame } from '@slippi/slippi-js/node';

// Only use a time limit when the replay cannot identify the KO owner.
export const SD_WINDOW_FRAMES = 600;
// Fantasy bonus combines spikes and meteors. Require downward attack velocity,
// not the fighter's own fall speed. Older replays without velocity cannot prove it.
export const SPIKE_WINDOW_FRAMES = 60;

/** Item-switch items and what they fire (0-41), then Pokémon and their attacks (161-207). Types in between belong to characters. */
const isSwitchItem = (type: number) => type <= 41 || (type >= 161 && type <= 207);
/** Swinging a held beam sword, bat, parasol, fan, star rod or lip's stick. */
const isItemSwing = (action: number) => action >= 120 && action <= 143;
/** Reeling from a hit. */
const isLaunched = (action: number) => action >= 75 && action <= 91;
/** Grabbed, pummeled or thrown (223-232, 239-243), or held by a character's special grab (266-292, 302-305). */
const isHeld = (action: number) => (action >= 223 && action <= 232) || (action >= 239 && action <= 243) || (action >= 266 && action <= 292) || (action >= 302 && action <= 305);

type Hit = { by: number; frame: number; move: number | null; item: boolean; downward: boolean; held: boolean };

export function resolveDeath(
  victim: number, owner: number | null | undefined, last: Hit | null, frame: number,
  zone: ParsedEvent['blastZone'], teams: ReadonlyMap<number, number>,
) {
  // Melee clears lastHitBy to 6 after recovery. Throws can lack that field
  // throughout, so allow their instance owner until recovery or timeout.
  let killer: number | null = null;
  if (owner != null && teams.has(owner)) {
    if (owner !== victim) killer = owner;
  } else if (last && (owner == null || last.held) && frame - last.frame <= SD_WINDOW_FRAMES) {
    killer = last.by;
  }
  // Never borrow move details from a different attacker.
  const hit = last?.by === killer ? last : null;
  const teamKill = killer !== null && teams.get(killer) === teams.get(victim);
  const itemKo = !teamKill && !!hit?.item;
  const spike = !teamKill && zone === 'bottom' && !!hit?.downward && frame - hit.frame <= SPIKE_WINDOW_FRAMES;
  return { killer, teamKill, itemKo, spike, killMove: hit?.move ?? null, sd: killer === null };
}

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
  /** Hit the camera on the way out. The blast zone of these is 'star' too. */
  screenKo: boolean;
  /** Which side, for a knockout off the side. */
  edge: 'left' | 'right' | null;
  /** Opponents who damaged the victim this stock without getting the KO. */
  assists: number[];
  killer: number | null;
  sd: boolean;
  teamKill: boolean;
  spike: boolean;
  killMove: number | null;
  itemKo: boolean;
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

type Settings = NonNullable<ReturnType<SlippiGame['getSettings']>>;
type Frame = ReturnType<SlippiGame['getFrames']>[number];

/** Follows a game frame by frame. It works on a finished replay and on one that is still being recorded. */
export function trackGame(settings: Settings) {
  const players = settings.players.filter(p => p.type !== 3);
  const isTeams = !!settings.isTeams;
  const teamOf = new Map<number, number>(players.map(p => [p.playerIndex, isTeams ? (p.teamId ?? p.playerIndex) : p.playerIndex]));

  type Track = {
    stocks: number | null; percent: number; maxPercent: number; stockNumber: number;
    hitInstance: number;
    lastHit: Hit | null; damageBy: Map<number, number>;
  };
  const track = new Map<number, Track>();
  const lines = new Map<number, ParsedLine>();
  for (const p of players) {
    track.set(p.playerIndex, { stocks: null, percent: 0, maxPercent: 0, stockNumber: 1, hitInstance: 0, lastHit: null, damageBy: new Map() });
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
  // Slippi 3.16+ tags every move and item with an instance ID, and every victim with the instance that last hit them.
  const instances = new Map<number, { by: number; item: boolean }>();

  const add = (f: number, fr: Frame) => {
    for (const p of players) {
      for (const post of [fr.players?.[p.playerIndex]?.post, fr.followers?.[p.playerIndex]?.post]) {
        if (post?.instanceId) instances.set(post.instanceId, { by: p.playerIndex, item: isItemSwing(post.actionStateId ?? 0) });
      }
    }
    for (const item of fr.items ?? []) {
      if (item.instanceId) instances.set(item.instanceId, { by: item.owner ?? -1, item: isSwitchItem(item.typeId ?? 42) });
    }
    for (const p of players) {
      const post = fr.players?.[p.playerIndex]?.post;
      if (!post) continue;
      const t = track.get(p.playerIndex)!;
      const line = lines.get(p.playerIndex)!;
      const stocks = post.stocksRemaining ?? null;
      const pct = post.percent ?? 0;

      const action = post.actionStateId ?? 0;
      const hitInstance = post.instanceHitBy ?? 0;
      const newInstance = hitInstance !== 0 && hitInstance !== t.hitInstance;
      const delta = Math.max(0, pct - t.percent);
      const hurt = delta > 0.001;
      if (hurt) line.damage_taken += delta;
      // Off-screen fighters lose 1% a second. That has no new instance, hitlag or hold, and belongs to nobody.
      const offScreen = Math.abs(delta - 1) < 0.01 && instances.size > 0 && !newInstance && !isHeld(action) && !post.hitlagRemaining;
      // A fighter with a Cloaking Device can be launched without taking damage, so a launch counts as a hit too.
      const landed = hurt ? !offScreen : newInstance && isLaunched(action);
      // A successful recovery ends instance-only throw credit.
      if (t.lastHit?.held && post.isAirborne === false && action >= 14 && action <= 23) t.lastHit = null;
      if (landed) {
        // The game leaves lastHitBy empty for grabs, pummels and throws, so fall back to whoever owns the move or item.
        const source = instances.get(hitInstance);
        const by = lines.has(post.lastHitBy ?? -1) ? post.lastHitBy! : source?.by;
        if (by !== undefined && by !== p.playerIndex && lines.has(by)) {
          const attacker = lines.get(by)!;
          if (teamOf.get(by) === teamOf.get(p.playerIndex)) attacker.damage_to_partner += delta;
          else attacker.damage_dealt += delta;
          t.damageBy.set(by, (t.damageBy.get(by) ?? 0) + delta);
          const attackerPost = fr.players?.[by]?.post;
          t.lastHit = {
            by, frame: f, move: attackerPost?.lastAttackLanded ?? null, item: source?.item ?? false,
            downward: (post.selfInducedSpeeds?.attackY ?? 0) < 0,
            held: isHeld(action) && !lines.has(post.lastHitBy ?? -1),
          };
        }
      }

      if (t.stocks !== null && stocks !== null && stocks < t.stocks) {
        const zone = blastZone(post.actionStateId);
        const death = resolveDeath(p.playerIndex, post.lastHitBy, t.lastHit, f, zone, teamOf);
        const { killer, teamKill, spike, itemKo } = death;
        const assists = killer === null || teamKill ? [] : [...t.damageBy].filter(([by, dmg]) => by !== killer && dmg > 0 && teamOf.get(by) !== teamOf.get(p.playerIndex)).map(([by]) => by);
        events.push({
          victim: p.playerIndex, stockNumber: t.stockNumber, frame: f, percent: Math.round(t.maxPercent * 10) / 10,
          blastZone: zone, screenKo: action >= 6 && action <= 10, edge: action === 1 ? 'left' : action === 2 ? 'right' : null, assists, ...death,
        });
        line.stocks_lost++;
        if (killer === null) line.sds++;
        else if (teamKill) lines.get(killer)!.team_kills++;
        else {
          const k = lines.get(killer)!;
          k.kos++;
          if (spike) k.spike_kos++;
          if (itemKo) k.item_kos++;
          for (const by of assists) lines.get(by)!.ko_assists++;
        }
        t.stockNumber++;
        t.lastHit = null;
        t.damageBy = new Map();
        t.maxPercent = 0;
      }
      t.hitInstance = post.instanceHitBy ?? 0;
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
  };

  /** Where everyone stands now. The bonuses for the end of a game are left out. */
  const now = () => players.map(p => {
    const { stocks, percent } = track.get(p.playerIndex)!;
    return { ...lines.get(p.playerIndex)!, stocks: stocks ?? 0, percent };
  });

  const finish = (method: number | null | undefined): Pick<ParsedGame, 'isTeams' | 'endReason' | 'winnerTeam' | 'lines' | 'events'> => {
    for (const p of players) lines.get(p.playerIndex)!.stocks_remaining = track.get(p.playerIndex)!.stocks ?? 0;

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

    return { isTeams, endReason, winnerTeam, lines: [...lines.values()], events };
  };
  return { add, now, finish, events };
}

export function parseReplay(source: string | Buffer): ParsedGame {
  const game = new SlippiGame(source as any);
  const settings = game.getSettings();
  if (!settings) throw new Error('replay has no game settings');
  const frames = game.getFrames();
  const order = Object.keys(frames).map(Number).sort((a, b) => a - b);
  const tracked = trackGame(settings);
  for (const f of order) tracked.add(f, frames[f]!);
  return {
    stageId: settings.stageId ?? null,
    durationFrames: order.length ? order[order.length - 1]! : 0,
    slpVersion: settings.slpVersion ?? null,
    ...tracked.finish(game.getGameEnd()?.gameEndMethod),
  };
}
