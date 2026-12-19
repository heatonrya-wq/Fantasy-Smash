// Points while a game is being played. The runner keeps sending where the game stands, and everyone watching is told.
// Nothing here is stored: the official result still comes from the finished recording.

import { HttpError, maybe, one, type Db } from '../db.js';
import { gamePoints, V1_WEIGHTS, type StatLine, type Weights } from '../domain/scoring.js';
import type { ParsedEvent, ParsedLine } from '../parser/slp.js';
import { portAssignment, rulesetFor } from './matches.js';
import type { SeasonConfig } from './season.js';

type Line = ParsedLine & { stocks?: number; percent?: number };
export type Gain = { fighterId: string; points: number; reasons: string[] };
export interface LiveKnockout {
  number: number; victimId: string; killerId: string | null;
  style: 'star' | 'screen' | 'side' | 'bottom' | 'top' | 'other'; edge: 'left' | 'right' | null; sd: boolean; teamKill: boolean; spike: boolean; item: boolean;
  gains: Gain[];
}
export interface LiveStats {
  setId: string; game: number; done: boolean;
  fighters: Array<{ id: string; points: number; stocks: number; percent: number; breakdown: Record<string, number> }>;
  knockouts: LiveKnockout[];
}

const MAX_FIGHTERS = 4, MAX_KNOCKOUTS = 400; // 99 stocks each
const COUNTS = ['kos', 'ko_assists', 'stocks_lost', 'sds', 'team_kills', 'stocks_remaining', 'damage_dealt', 'damage_to_partner', 'spike_kos', 'item_kos'] as const;
const FLAGS = ['last_standing', 'game_win', 'shutout', 'comeback'] as const;
const num = (v: unknown) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new HttpError(400, 'bad_stats'); return v; };

export function knockout(e: ParsedEvent, number: number, fighterOf: (player: number) => string, w: Weights): LiveKnockout {
  const gains = new Map<string, Gain>();
  const gain = (player: number, reason: string, points: number) => {
    if (!points) return;
    const id = fighterOf(player), g = gains.get(id) ?? { fighterId: id, points: 0, reasons: [] };
    gains.set(id, { ...g, points: Math.round((g.points + points) * 100) / 100, reasons: [...g.reasons, reason] });
  };
  if (e.killer !== null && e.teamKill) gain(e.killer, 'team_kill', w.team_kill);
  else if (e.killer !== null) {
    gain(e.killer, 'ko', w.ko);
    if (e.spike) gain(e.killer, 'spike', w.spike_ko);
    if (e.itemKo) gain(e.killer, 'item', w.item_ko);
    for (const by of e.assists) gain(by, 'assist', w.ko_assist);
  }
  gain(e.victim, 'stock_lost', w.stock_lost);
  if (e.sd) gain(e.victim, 'sd', w.sd);
  return {
    number, victimId: fighterOf(e.victim), killerId: e.killer === null ? null : fighterOf(e.killer), style: e.screenKo ? 'screen' : e.blastZone, edge: e.edge ?? null,
    sd: e.sd, teamKill: e.teamKill, spike: e.spike, item: e.itemKo, gains: [...gains.values()],
  };
}

/** One per server. Holds only the game being played, so a restart loses at most a moment: every update carries the whole game so far. */
export function liveStats() {
  let latest: LiveStats | null = null;
  let known: { jobId: string; ports: Record<number, string>; weights: Weights } | null = null;
  const watchers = new Set<(stats: LiveStats) => void>();
  return {
    of: (setId: string) => (latest?.setId === setId ? latest : null),
    latest: () => latest,
    watch(tell: (stats: LiveStats) => void) { watchers.add(tell); return () => { watchers.delete(tell); }; },

    async put(db: Db, runner: any, jobId: string, input: any) {
      const job = await maybe(db, 'select runner_id, set_id from runner_jobs where id = $1', [jobId]);
      if (!job?.set_id) throw new HttpError(404, 'not_found');
      if (job.runner_id !== runner.id) throw new HttpError(403, 'not_your_job');
      const lines: Line[] = input?.lines, events: ParsedEvent[] = input?.events;
      if (!Number.isInteger(input?.game) || !Array.isArray(lines) || lines.length > MAX_FIGHTERS || !Array.isArray(events) || events.length > MAX_KNOCKOUTS) throw new HttpError(400, 'bad_stats');
      if (known?.jobId !== jobId) {
        const { config, game_id } = await one(db, 'select se.config, se.game_id from sets s join seasons se on se.id = s.season_id where s.id = $1', [job.set_id]);
        const rules = await rulesetFor(db, config as SeasonConfig, game_id);
        known = { jobId, ports: await portAssignment(db, job.set_id), weights: { ...V1_WEIGHTS, ...rules.weights } };
      }
      const { ports, weights } = known!;
      const ids = new Map(lines.map(l => [l.playerIndex, ports[l.port]]));
      const fighterOf = (player: number) => { const id = ids.get(player); if (!id) throw new HttpError(400, 'unmapped_port'); return id; };
      latest = {
        setId: job.set_id, game: input.game, done: input.done === true,
        fighters: lines.map(l => {
          const line = { ...Object.fromEntries(COUNTS.map(k => [k, num(l[k])])), ...Object.fromEntries(FLAGS.map(k => [k, l[k] === true])) } as unknown as StatLine;
          const { total, breakdown } = gamePoints(line, weights);
          return { id: fighterOf(l.playerIndex), points: total, stocks: num(l.stocks ?? l.stocks_remaining), percent: Math.round(num(l.percent ?? 0)), breakdown };
        }),
        knockouts: events.map((e, i) => knockout(e, i + 1, fighterOf, weights)),
      };
      for (const tell of watchers) tell(latest);
      return { ok: true };
    },
  };
}
