// What GET /v1/manager/week answers (apps/api/src/services/managerView.ts), and the small decisions of the owner's page.

import type { TraitType } from '../../api/src/domain/traitTypes';
import { MIN_STAGES } from '../../api/src/domain/managerRules';
import { picksOf, type TraitCopy, type TraitPick } from './traits';

export const KINDS = ['fighters', 'items', 'pokemon', 'assists'] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_NAMES: Record<Kind, string> = { fighters: 'Fighters', items: 'Items', pokemon: 'Pokémon', assists: 'Assist Trophies' };
export interface Thing { id: string; name: string; slug?: string; level?: number; averagePoints?: number | null; home?: { id: string; name: string; songs: Array<{ id: string; title?: string; name?: string }> } | null }
/** `traits`: copies, in a season that has them. */
export type Things = Record<Kind, Thing[]> & { traits?: TraitCopy[] };
export interface PlanTeam { team: string; name: string; fighters: string[]; items: string[]; pokemon: string[]; assists: string[]; homesOut: string[] }
export interface Choices { ban?: string[]; protect?: string; itemFrequency?: string; smashBalls?: boolean; songs?: Record<string, string>; rival?: string }
export type Choice = keyof Choices;
export interface OwnerMatch { id: string; at: string; locksAt: string; locked: boolean; status: string; team: string; home: boolean; against: { team: string; name: string; owner: string }; version: number; choices: Choices; can: Choice[] }
export interface OwnerTrade { id: string; from: string; to: string; gives: string[]; gets: string[]; status: string; until: string | null; fromWeek: number | null; /** The first week without it, when an admin undid it. */ undoneFromWeek?: number | null; /** What the AI in it said. */ said?: Array<{ by: string; text: string }> }
export interface OwnerWeek {
  season: { id: string; name: string; game?: string; status: string; week: number; openWeek: number | null; weeks: number; playoffRounds: number; teamSize: number; fightersLockAt: string | null };
  now: string; you: { owner: string; name: string; wins: number; losses: number; place: number | null; teams: string[] };
  todo: Array<{ do: 'week' | 'match' | 'trade'; by: string | null; match?: string; trade?: string; ifNothing: string }>;
  plan: { version: number; locked: boolean; locksAt: string | null; teams: PlanTeam[]; leftOut: string[]; traits?: TraitPick[]; unplaced: Record<Kind, string[]> } | null;
  matches: OwnerMatch[]; yours: Things; free: Things; trades: OwnerTrade[]; claims: Array<{ id: string; get: string; drop: string; status: string; week: number | null }>;
  owners: Array<{ owner: string; name: string; computer: boolean; /** No team left in the playoffs, so no more trades. */ out?: boolean; place: number; wins: number; losses: number; points: number; owns: Things; /** Main traits of each type in its locked matches, the newest week first. */ typesPlayed?: Array<{ week: number; types: Partial<Record<TraitType, number>> }>; teams: Array<{ team: string; name: string }> }>;
}
/** A row of the owner table. */
export interface OwnerRecord { id: string; name: string; computer: boolean; wins: number; losses: number; points: number; teams: string[] }
export interface OwnerKey { id: string; name: string; lastFour: string; createdAt: string; lastUsedAt: string | null }

/** Where each fighter and thing is: a team's id, 'out' for left out on purpose, or '' for not placed. */
export type Placed = Record<string, string>;
export const OUT = 'out';
export function placedIn(w: OwnerWeek): Placed {
  const at: Placed = Object.fromEntries(KINDS.flatMap(k => w.yours[k].map(x => [x.id, ''])));
  for (const t of w.plan?.teams ?? []) for (const k of KINDS) for (const id of t[k]) at[id] = t.team;
  for (const id of w.plan?.leftOut ?? []) at[id] = OUT;
  return at;
}
/** Why a plan can't be saved. Teams with an empty place are fine: it is filled at random. */
export function planStops(w: OwnerWeek, at: Placed, homesOut: string[]): string[] {
  return (w.plan?.teams ?? []).flatMap(t => {
    const fighters = w.yours.fighters.filter(f => at[f.id] === t.team), size = w.season.teamSize, stages = (from: Thing[]) => new Set(from.flatMap(f => f.home?.id ?? [])).size, least = Math.min(MIN_STAGES, stages(fighters));
    return [...(fighters.length > size ? [`${t.name} has ${fighters.length} fighters. The most is ${size}.`] : []),
      ...(fighters.some(f => homesOut.includes(f.id)) && stages(fighters.filter(f => !homesOut.includes(f.id))) < least ? [`${t.name} needs at least ${least === 1 ? 'one home stage' : 'two home stages'}.`] : [])];
  });
}
/** What PUT /v1/manager/week takes for a plan. */
export const planOf = (w: OwnerWeek, at: Placed, homesOut: string[], traits?: TraitPick[]) => ({
  ...(w.plan!.traits && traits ? { traits: picksOf(w.yours.fighters, traits) } : {}),
  week: w.season.week, version: w.plan!.version, leftOut: Object.keys(at).filter(id => at[id] === OUT),
  teams: w.plan!.teams.map(({ team }) => ({ team, ...Object.fromEntries(KINDS.map(k => [k, w.yours[k].filter(x => at[x.id] === team).map(x => x.id)])), homesOut: homesOut.filter(f => at[f] === team) })),
});
