// An owner's plan for a week: what each of their teams has (docs/manager-mode.md, A week). Only rules here, no database.

import { MIN_STAGES, type Sides } from './managerRules.js';
import { carried, CONTAGIOUS, harmless, idleContagion, keeping, pickProblem, settled, withoutOff, type Caught, type OwnedSpirits, type Pick } from './spirits.js';

export const THINGS = ['items', 'pokemon', 'assists'] as const;
export type Thing = (typeof THINGS)[number];
export interface TeamPlan { fighters: string[]; items: string[]; pokemon: string[]; assists: string[]; homesOut: string[] }
/** `leftOut`: things the owner keeps out of play on purpose, so they aren't dealt out. `traits` go with their fighter, whatever team that is on. */
export interface Plan { teams: Record<string, TeamPlan>; leftOut: string[]; traits?: Pick[]; /** Only in a week that has locked. */ caught?: Caught[] }
/** `spirits` only in a season that has them. */
export interface Owned { fighters: string[]; items: string[]; pokemon: string[]; assists: string[]; spirits?: OwnedSpirits }

export const emptyTeam = (): TeamPlan => ({ fighters: [], items: [], pokemon: [], assists: [], homesOut: [] });

/** Each fighter's home stage. */
export type Homes = Record<string, string | null | undefined>;
const stagesOf = (fighters: string[], homes: Homes) => new Set(fighters.flatMap(f => homes[f] ?? [])).size;
type Placed = { fighters: string[]; homesOut: string[] };
const enoughHomes = (t: Placed, homes: Homes) => !t.homesOut.length || stagesOf(t.fighters.filter(f => !t.homesOut.includes(f)), homes) >= Math.min(MIN_STAGES, stagesOf(t.fighters, homes));
/** Puts homes back in play, the last one left out first, until the team has enough stages. */
export function keepHomes<T extends Placed>(t: T, homes: Homes): T {
  const homesOut = [...t.homesOut];
  while (!enoughHomes({ ...t, homesOut }, homes)) homesOut.pop();
  return { ...t, homesOut };
}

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
    const copies = new Set<string>(), wrong = (p: Pick) => pickProblem(p, owned.spirits!);
    const hurting = (p: Pick): Pick => { const idle = harmless(p, owned.spirits!); return idle.length ? { ...p, extras: p.extras!.filter(x => !idle.includes(x)) } : p; };
    const refit = (p: Pick): Pick => { if (!p.main || !wrong(p)) return p; const { extras: _, pay, ...main } = p, kept = keeping(main, owned.spirits!); return wrong(kept) && pay ? { ...kept, pay } : kept; };
    // Extra traits that no longer fit, because a price, a limit or the fighter's level changed, go. The main one stays while the fighter can pay for it, with what its owner already gave up if it takes that.
    out.traits = (plan?.traits ?? []).map(p => keeping(hurting(withoutOff(carried(p))), owned.spirits!)).map(refit).filter(p => owned.fighters.includes(p.fighter) && !wrong(p) && (typeof p.main !== 'string' || (!copies.has(p.main) && !!copies.add(p.main))));
    const idle = idleContagion(Object.values(out.teams).map(t => t.fighters), out.traits, owned.spirits, size);
    if (idle.length) out.traits = out.traits.map(p => (idle.includes(p.fighter) ? refit({ ...p, extras: p.extras!.filter(x => x !== CONTAGIOUS) }) : p));
  }
  return out;
}

/** The plan with last week's teams, for one that swaps more fighters between them than is allowed. New fighters stay where they are if there is room. */
export function withTeams(plan: Plan, before: Sides, owned: string[], size: number): Plan {
  const old = new Set(Object.values(before).flat());
  return { ...plan, teams: Object.fromEntries(Object.entries(plan.teams).map(([t, p]) => {
    const back = (before[t] ?? []).filter(f => owned.includes(f)), fighters = [...back, ...p.fighters.filter(f => !old.has(f))].slice(0, size);
    return [t, { ...p, fighters, homesOut: p.homesOut.filter(f => fighters.includes(f)) }];
  })) };
}

/** What nobody placed: fighters without a team, and things that are neither on a team nor left out. */
export function unplaced(plan: Plan, owned: Owned): Owned {
  const used = new Set([...Object.values(plan.teams).flatMap(t => [...t.fighters, ...t.items, ...t.pokemon, ...t.assists]), ...plan.leftOut]);
  return Object.fromEntries((['fighters', ...THINGS] as const).map(k => [k, owned[k].filter(id => !used.has(id))])) as unknown as Owned;
}

/** Draws whatever is unset (R), except traits: empty places get free fighters, and unplaced things go to the teams with the fewest of that kind.
 *  `before`: last week's teams. Whoever was on one goes back to it, or takes the place that opened when somebody took theirs, so chance makes no extra swap. */
export function fillPlan(plan: Plan, owned: Owned, size: number, rand: () => number, homes: Homes = {}, before: Sides = {}): Plan {
  const free = unplaced(plan, owned), mixed = (ids: string[]) => ids.map(id => ({ id, at: rand() })).sort((a, b) => a.at - b.at).map(x => x.id);
  const teams = Object.fromEntries(Object.entries(plan.teams).map(([id, t]) => [id, { ...t, fighters: [...t.fighters], items: [...t.items], pokemon: [...t.pokemon], assists: [...t.assists] }]));
  const was = new Map(Object.entries(before).flatMap(([t, ids]) => ids.map(f => [f, t] as const))), fighters: string[] = [];
  for (const f of mixed(free.fighters)) {
    const seen = new Set<string>(was.has(f) ? [was.get(f)!] : []);
    let open: string | undefined;
    for (const t of seen) { if (!teams[t]) continue; if (teams[t]!.fighters.length < size) { open = t; break; } for (const x of teams[t]!.fighters) if (was.has(x)) seen.add(was.get(x)!); }
    if (open) teams[open]!.fighters.push(f); else fighters.push(f);
  }
  for (const t of Object.values(teams)) while (t.fighters.length < size && fighters.length) t.fighters.push(fighters.pop()!);
  for (const k of THINGS) for (const id of mixed(free[k])) {
    const least = Math.min(...Object.values(teams).map(t => t[k].length)), few = Object.values(teams).filter(t => t[k].length === least);
    few[Math.floor(rand() * few.length)]![k].push(id);
  }
  for (const [id, t] of Object.entries(teams)) teams[id] = keepHomes(t, homes);
  const playing = Object.values(teams).flatMap(t => t.fighters);
  return { teams, leftOut: [...plan.leftOut], ...(owned.spirits ? { traits: settled(plan.traits ?? [], playing, owned.spirits) } : {}) };
}

export interface Problem { at: string; code: string; value?: string }

/** Everything wrong with a plan someone wants to save. Unfilled places are fine: they are drawn. */
export function planProblems(input: unknown, teams: string[], owned: Owned, size: number, homes: Homes = {}): Problem[] {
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
    if (t.homesOut.some(f => !t.fighters.includes(f)) || !enoughHomes(t, homes)) out.push({ at: `teams ${id} homesOut`, code: 'needs_a_home' });
  }
  const things = [...owned.items, ...owned.pokemon, ...owned.assists];
  for (const x of p.leftOut) { if (!things.includes(x)) out.push({ at: 'leftOut', code: 'not_yours', value: x }); else take('leftOut', x); }
  if (p.traits !== undefined) {
    if (!Array.isArray(p.traits) || p.traits.some(x => !x || typeof x !== 'object' || typeof x.fighter !== 'string' || Object.keys(x).some(k => !['fighter', 'main', 'extras', 'pay'].includes(k)))) return [...out, { at: 'traits', code: 'bad_plan' }];
    if (p.traits.length && !owned.spirits) return [...out, { at: 'traits', code: 'no_traits' }];
    for (const x of p.traits) {
      const at = `traits ${x.fighter}`, code = owned.fighters.includes(x.fighter) ? pickProblem(x, owned.spirits!) : 'not_yours';
      if (code) out.push({ at, code });
      take('traits', `holder ${x.fighter}`);
      if (typeof x.main === 'string') take(at, x.main);
    }
    if (!out.length) for (const f of idleContagion(Object.values(p.teams).map(t => t.fighters), p.traits, owned.spirits!, size)) out.push({ at: `traits ${f}`, code: 'nothing_to_catch' });
  }
  return out;
}
