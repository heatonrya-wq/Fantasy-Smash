// An owner's plan for a week: what each of their teams has (docs/manager-mode.md, A week). Only rules here, no database.

import { carried, drawSpirits, harmless, pickProblem, POINTS, withoutOff, type OwnedSpirits, type Pick } from './spirits.js';

export const THINGS = ['items', 'pokemon', 'assists'] as const;
export type Thing = (typeof THINGS)[number];
export interface TeamPlan { fighters: string[]; items: string[]; pokemon: string[]; assists: string[]; homesOut: string[] }
/** `leftOut`: things the owner keeps out of play on purpose, so they aren't dealt out. `traits` go with their fighter, whatever team that is on. */
export interface Plan { teams: Record<string, TeamPlan>; leftOut: string[]; traits?: Pick[] }
/** `spirits` only in a season that has them. */
export interface Owned { fighters: string[]; items: string[]; pokemon: string[]; assists: string[]; spirits?: OwnedSpirits }

export const emptyTeam = (): TeamPlan => ({ fighters: [], items: [], pokemon: [], assists: [], homesOut: [] });

const teamOf = (plan: Plan) => (fighter: string) => Object.keys(plan.teams).find(t => plan.teams[t]?.fighters?.includes?.(fighter));

/** A plan with only what is still owned and still theirs to place. A team with too many fighters keeps its first ones. */
export function stillOwned(plan: Plan | null, teams: string[], owned: Owned, size: number): Plan {
  const used = new Set<string>(), all = new Set([...owned.items, ...owned.pokemon, ...owned.assists]);
  const mine = (ids: string[] | undefined, have: string[]) => (ids ?? []).filter(id => have.includes(id) && !used.has(id) && !!used.add(id));
  const out: Plan = { teams: {}, leftOut: [] };
  for (const t of teams) {
    const p = plan?.teams[t], fighters = mine(p?.fighters.slice(0, size), owned.fighters);
    out.teams[t] = { fighters, items: mine(p?.items, owned.items), pokemon: mine(p?.pokemon, owned.pokemon), assists: mine(p?.assists, owned.assists), homesOut: (p?.homesOut ?? []).filter(f => fighters.includes(f)) };
  }
  out.leftOut = (plan?.leftOut ?? []).filter(id => all.has(id) && !used.has(id));
  if (owned.spirits) {
    const copies = new Set<string>(), team = teamOf(out), wrong = (p: Pick) => pickProblem(p, owned.spirits!, POINTS, team(p.fighter));
    const hurting = (p: Pick): Pick => { const idle = harmless(p, owned.spirits!, team(p.fighter)); return idle.length ? { ...p, extras: p.extras!.filter(x => !idle.includes(x)) } : p; };
    // Extra traits and payments that no longer fit, because a price, a limit or the fighter's level changed, are drawn again. The main one stays.
    out.traits = (plan?.traits ?? []).map(p => hurting(withoutOff(carried(p)))).map(p => ((p.extras || p.pay) && wrong(p) && p.main ? { fighter: p.fighter, main: p.main } : p)).filter(p => owned.fighters.includes(p.fighter) && !wrong(p) && (typeof p.main !== 'string' || (!copies.has(p.main) && !!copies.add(p.main))));
  }
  return out;
}

/** What nobody placed: fighters without a team, and things that are neither on a team nor left out. */
export function unplaced(plan: Plan, owned: Owned): Owned {
  const used = new Set([...Object.values(plan.teams).flatMap(t => [...t.fighters, ...t.items, ...t.pokemon, ...t.assists]), ...plan.leftOut]);
  return Object.fromEntries((['fighters', ...THINGS] as const).map(k => [k, owned[k].filter(id => !used.has(id))])) as unknown as Owned;
}

/** Draws whatever is unset (R): empty places get free fighters, and unplaced things go to the teams with the fewest of that kind. */
export function fillPlan(plan: Plan, owned: Owned, size: number, rand: () => number): Plan {
  const free = unplaced(plan, owned), mixed = (ids: string[]) => ids.map(id => ({ id, at: rand() })).sort((a, b) => a.at - b.at).map(x => x.id);
  const teams = Object.fromEntries(Object.entries(plan.teams).map(([id, t]) => [id, { ...t, fighters: [...t.fighters], items: [...t.items], pokemon: [...t.pokemon], assists: [...t.assists] }]));
  const fighters = mixed(free.fighters);
  for (const t of Object.values(teams)) while (t.fighters.length < size && fighters.length) t.fighters.push(fighters.pop()!);
  for (const k of THINGS) for (const id of mixed(free[k])) {
    const least = Math.min(...Object.values(teams).map(t => t[k].length)), few = Object.values(teams).filter(t => t[k].length === least);
    few[Math.floor(rand() * few.length)]![k].push(id);
  }
  for (const t of Object.values(teams)) if (t.homesOut.length >= t.fighters.length) t.homesOut = []; // somewhere to play is left
  // A spirit planned for a fighter who doesn't play this week is free for the others.
  const playing = Object.values(teams).flatMap(t => t.fighters);
  return { teams, leftOut: [...plan.leftOut], ...(owned.spirits ? { traits: drawSpirits((plan.traits ?? []).filter(p => playing.includes(p.fighter)), playing, owned.spirits, rand) } : {}) };
}

export interface Problem { at: string; code: string; value?: string }

/** Everything wrong with a plan someone wants to save. Unfilled places are fine: they are drawn. */
export function planProblems(input: unknown, teams: string[], owned: Owned, size: number): Problem[] {
  const p = input as Plan, list = (v: unknown): v is string[] => Array.isArray(v) && v.every(x => typeof x === 'string'), out: Problem[] = [];
  if (!p || typeof p !== 'object' || !p.teams || typeof p.teams !== 'object' || Array.isArray(p.teams) || !list(p.leftOut)) return [{ at: 'plan', code: 'bad_plan' }];
  const used = new Set<string>(), take = (at: string, value: string) => { if (used.has(value)) out.push({ at, code: 'used_twice', value }); used.add(value); };
  for (const [id, t] of Object.entries(p.teams)) {
    if (!teams.includes(id)) { out.push({ at: 'teams', code: 'not_your_team', value: id }); continue; }
    if (!t || typeof t !== 'object' || Object.keys(t).some(k => !['fighters', 'homesOut', ...THINGS].includes(k)) || !(['fighters', 'homesOut', ...THINGS] as const).every(k => list(t[k]))) { out.push({ at: `teams ${id}`, code: 'bad_plan' }); continue; }
    for (const k of ['fighters', ...THINGS] as const) for (const x of t[k]) {
      if (!owned[k].includes(x)) out.push({ at: `teams ${id} ${k}`, code: 'not_yours', value: x }); else take(`teams ${id} ${k}`, x);
    }
    if (t.fighters.length > size) out.push({ at: `teams ${id} fighters`, code: 'team_too_big' });
    if (t.homesOut.some(f => !t.fighters.includes(f)) || (t.homesOut.length > 0 && t.homesOut.length >= t.fighters.length)) out.push({ at: `teams ${id} homesOut`, code: 'needs_a_home' });
  }
  const things = [...owned.items, ...owned.pokemon, ...owned.assists];
  for (const x of p.leftOut) { if (!things.includes(x)) out.push({ at: 'leftOut', code: 'not_yours', value: x }); else take('leftOut', x); }
  if (p.traits !== undefined) {
    if (!Array.isArray(p.traits) || p.traits.some(x => !x || typeof x !== 'object' || typeof x.fighter !== 'string' || Object.keys(x).some(k => !['fighter', 'main', 'extras', 'pay'].includes(k)))) return [...out, { at: 'traits', code: 'bad_plan' }];
    if (p.traits.length && !owned.spirits) return [...out, { at: 'traits', code: 'no_traits' }];
    for (const x of p.traits) {
      const at = `traits ${x.fighter}`, code = owned.fighters.includes(x.fighter) ? pickProblem(x, owned.spirits!, POINTS, teamOf(p)(x.fighter)) : 'not_yours';
      if (code) out.push({ at, code });
      take('traits', `holder ${x.fighter}`);
      if (typeof x.main === 'string') take(at, x.main);
    }
  }
  return out;
}
