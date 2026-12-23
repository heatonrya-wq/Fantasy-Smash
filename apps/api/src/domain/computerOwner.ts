// The plain rules of a computer owner (docs/manager-mode.md, Computer owners). It decides from its own week view and nothing else, so it
// can't use a choice someone else has hidden. With a character (docs/ai-owners.md) the same decisions follow its numbers, with a little chance.

import { teamSwaps, type Sides } from './managerRules.js';
import { NEUTRAL, tooUneven, wants, type Character, type Feeling } from './aiCharacters.js';

interface Fighter { id: string; level: number; averagePoints: number | null; home: { id: string } | null }
type Things = { fighters: Fighter[]; items: Array<{ id: string }>; pokemon: Array<{ id: string }>; assists: Array<{ id: string }>; /** An owner's main traits, in a season that has them. */ traits?: Array<{ id: string; level: number }> };
export interface OwnView {
  now: Date; season: { week: number; teamSize: number; fightersLockAt: Date | null };
  you: { owner: string; teams: string[] };
  plan: { version: number; teams: Array<{ team: string; fighters: string[] }>; /** Swaps between its own teams this week, and the teams they count from. */ swaps?: { most: number; before: Sides } } | null;
  yours: Things;
  owners: Array<{ owner: string; /** No team left in the playoffs, so no more trades. */ out?: boolean; teams?: Array<{ team: string }>; owns: Things; stages: Array<{ stage: string; won: number; lost: number }> }>;
  matches: Array<{ id: string; version: number; locked: boolean; can: string[]; team: string; against: { owner: string } }>;
  trades: Array<{ id: string; to: string; from: string; status: string; gives: string[]; gets: string[] }>;
}

/** What a character brings to a decision. `never` is what it won't part with, whatever the offer. */
export interface Mind { character: Character; feelings: Map<string, Feeling>; rand: () => number; never?: Set<string>; /** What this week's trades have given and brought so far. */ traded?: { gives: number; gets: number } }

/** What a thing is worth in a trade. The guide says the same, so everyone knows what a computer takes. */
export const WORTH = { level: 10, thing: 5, /** For each level of a main trait it gives away. One it gets is worth nothing: anyone can make any number of new ones, so nobody can buy with them. */ trait: 0.5 };
const thing = (all: Things, id: string, got: boolean) => { const s = all.traits?.find(x => x.id === id); return s ? (got ? 0 : s.level * WORTH.trait) : WORTH.thing; };
/** `got`: the things would come to the computer. */
const worth = (all: Things, ids: string[], points: boolean, got = false) => ids.reduce((n, id) => { const f = all.fighters.find(x => x.id === id); return n + (f ? f.level * WORTH.level + (points ? f.averagePoints! : 0) : thing(all, id, got)); }, 0);

/** The way from last week's teams to the ones it wants, as far as its swaps go. The best fighters move first. */
function within(swaps: { most: number; before: Sides }, sides: Array<{ team: string; fighters: string[] }>, ranked: string[], size: number): Sides {
  const goal = new Map(sides.flatMap(s => s.fighters.map(f => [f, s.team] as const))), mine = ranked.filter(f => goal.has(f));
  const now: Sides = Object.fromEntries(sides.map(s => [s.team, (swaps.before[s.team] ?? []).filter(f => mine.includes(f))])), at = (f: string) => Object.keys(now).find(t => now[t]!.includes(f));
  const free = mine.filter(f => !at(f)), room = (t: string) => now[t]!.length < size;
  for (const f of free.filter(f => !(room(goal.get(f)!) && now[goal.get(f)!]!.push(f)))) now[Object.keys(now).find(room)!]!.push(f);
  for (const f of mine) {
    const to = goal.get(f)!, from = at(f)!;
    if (from === to) continue;
    const others = now[to]!.filter(x => goal.get(x) !== to), other = others.find(x => goal.get(x) === from) ?? others[0]!;
    const next = { ...now, [from]: now[from]!.map(x => (x === f ? other : x)), [to]: now[to]!.map(x => (x === other ? f : x)) };
    if (teamSwaps(swaps.before, next) <= swaps.most) Object.assign(now, next);
  }
  return now;
}

/** The same every week until something changes: teams as even as they get by level, and things dealt around. */
export function decideWeek(v: OwnView, mind?: Mind) {
  const { teamSize: size } = v.season, { teams } = v.you, fixed = !!v.season.fightersLockAt && v.now > v.season.fightersLockAt;
  const sides = teams.map(team => ({ team, fighters: fixed ? v.plan!.teams.find(t => t.team === team)!.fighters : [] as string[], level: 0, items: [] as string[], pokemon: [] as string[], assists: [] as string[] }));
  const c = mind?.character, strength = (f: Fighter) => (c ? taste(c, f) + mind.rand() : f.level), together = c ? Math.round(c.stars * (sides.length - 1)) : 0;
  const ranked = v.yours.fighters.map(f => ({ f, s: strength(f) })).sort((a, b) => b.s - a.s || a.f.id.localeCompare(b.f.id)).map(x => x.f);
  if (!fixed) for (const f of ranked) {
    // A character that likes stars fills its first teams with the best, one after the other.
    const open = sides.slice(0, together).find(s => s.fighters.length < size) ?? sides.filter(s => s.fighters.length < size).sort((a, b) => a.level - b.level)[0];
    if (open) { open.fighters.push(f.id); open.level += f.level; }
  }
  const swaps = v.plan?.swaps;
  if (!fixed && swaps) {
    const placed = within(swaps, sides, ranked.map(f => f.id), size), level = new Map(ranked.map(f => [f.id, f.level]));
    for (const s of sides) { s.fighters = placed[s.team]!; s.level = s.fighters.reduce((n, f) => n + level.get(f)!, 0); }
  }
  for (const k of ['items', 'pokemon', 'assists'] as const) [...v.yours[k]].sort((a, b) => a.id.localeCompare(b.id)).forEach((x, i, all) => {
    const piled = c ? Math.round(c.pile * all.length) : 0;
    (i < piled ? best(sides) : sides[(i - piled) % sides.length]!)[k].push(x.id);
  });
  const record = (owner: string) => new Map(v.owners.find(o => o.owner === owner)?.stages.map(s => [s.stage, s]) ?? []), mine = record(v.you.owner);
  const by = (score: (stage: string) => number) => (a: string, b: string) => score(b) - score(a) || a.localeCompare(b);
  const matches = v.matches.filter(m => !m.locked).map(m => {
    const out: Record<string, unknown> = { id: m.id, team: m.team, version: m.version }, theirs = record(m.against.owner);
    const homes = (list: Fighter[]) => [...new Set(list.flatMap(f => f.home?.id ?? []))];
    // Their homes, the one they have won most on first; and of the team's own, the one with the best record.
    if (m.can.includes('ban')) out.ban = homes(v.owners.find(o => o.owner === m.against.owner)?.owns.fighters ?? []).sort(by(s => theirs.get(s)?.won ?? 0));
    if (m.can.includes('protect')) { const team = sides.find(s => s.team === m.team)!, best = homes(v.yours.fighters.filter(f => team.fighters.includes(f.id))).sort(by(s => (mine.get(s)?.won ?? 0) - (mine.get(s)?.lost ?? 0)))[0]; if (best) out.protect = best; }
    if (c) {
      const wild = c.risk + (mind.rand() - 0.5) * 0.3, foe = [...mind.feelings].sort((a, b) => b[1].grudge - a[1].grudge || a[0].localeCompare(b[0]))[0];
      if (m.can.includes('itemFrequency')) out.itemFrequency = wild < 0.35 ? 'low' : wild < 0.65 ? 'medium' : 'high';
      if (m.can.includes('smashBalls')) out.smashBalls = wild >= 0.35;
      const rival = foe && foe[1].grudge >= 10 ? v.owners.find(o => o.owner === foe[0])?.teams?.[0]?.team : undefined;
      if (rival && m.can.includes('rival')) out.rival = rival;
    }
    return out;
  });
  return { week: v.season.week, version: v.plan!.version, teams: sides.map(({ level: _l, ...t }) => (fixed ? { team: t.team, items: t.items, pokemon: t.pokemon, assists: t.assists } : { ...t, homesOut: [] })), leftOut: [], matches };
}

/** A character's own idea of a fighter: the more it goes by form, the more points count. */
const taste = (c: Character, f: Fighter) => f.level * WORTH.level + 2 * c.form * (f.averagePoints ?? 0);
/** Everyone has favourites: a fighter is worth up to a level more or less to them, the same all season. Without this nearly nobody finds a trade
 *  both sides want. Only trades go by it, and the public limit on uneven trades still holds. */
const fancies = (c: Character, f: Fighter) => {
  let h = 2166136261;
  for (const x of c.slug + f.id) h = Math.imul(h ^ x.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return taste(c, f) + (((h ^ (h >>> 13)) >>> 0) / 2 ** 32 * 2 - 1) * WORTH.level;
};
const best = <T extends { level: number; team: string }>(sides: T[]) => [...sides].sort((a, b) => b.level - a.level || a.team.localeCompare(b.team))[0]!;
const liking = (c: Character, all: Things, ids: string[], got = false) => ids.reduce((n, id) => { const f = all.fighters.find(x => x.id === id); return n + (f ? fancies(c, f) : thing(all, id, got)); }, 0);
/** What it won't trade: the best part of what it has, more the more it clings. */
function kept(v: OwnView, m: Mind): Set<string> {
  const top = (ids: string[]) => ids.slice(0, Math.floor(m.character.keep * 0.9 * ids.length));
  return new Set([...m.never ?? [], ...top([...v.yours.fighters].sort((a, b) => taste(m.character, b) - taste(m.character, a) || a.id.localeCompare(b.id)).map(f => f.id)),
    ...(['items', 'pokemon', 'assists'] as const).flatMap(k => top(v.yours[k].map(x => x.id).sort()))]);
}
const played = (...fighters: Fighter[]) => fighters.every(f => f.averagePoints !== null);

/** Takes what is worth at least what it gives. Fighters' average points count when all of them have played. A character asks for its margin,
 *  keeps what it clings to, and never gives away much more than it gets. */
export function decideTrades(v: OwnView, mind?: Mind): Array<{ trade: string; accept: boolean }> {
  const holds = mind && kept(v, mind), week = { ...(mind?.traded ?? { gives: 0, gets: 0 }) };
  return v.trades.filter(t => t.status === 'offered' && t.to === v.you.owner).map(t => {
    const theirs = v.owners.find(o => o.owner === t.from)!.owns, points = played(...theirs.fighters.filter(f => t.gives.includes(f.id)), ...v.yours.fighters.filter(f => t.gets.includes(f.id)));
    const in_ = worth(theirs, t.gives, points, true), out = worth(v.yours, t.gets, points);
    if (!mind) return { trade: t.id, accept: in_ >= out };
    const c = mind.character, accept = !t.gets.some(id => holds!.has(id)) && !tooUneven(out, in_, week) && liking(c, theirs, t.gives, true) >= liking(c, v.yours, t.gets) * (1 + wants(c, mind.feelings.get(t.from) ?? NEUTRAL));
    if (accept) { week.gives += out; week.gets += in_; }
    return { trade: t.id, accept };
  });
}

/** The offers a character makes: one fighter for one, best for itself first, and never one the other side would laugh at. None to or from an owner who is out of the playoffs. `left` is how many it may still make this week. */
export function decideOffers(v: OwnView, mind: Mind, left = Math.round(mind.character.offers * 3)): Array<{ to: string; gives: string[]; gets: string[] }> {
  const c = mind.character, holds = kept(v, mind), open = v.trades.filter(t => t.status === 'offered' && t.from === v.you.owner);
  if (left <= 0 || v.owners.find(o => o.owner === v.you.owner)?.out || (v.season.fightersLockAt && v.now > v.season.fightersLockAt)) return [];
  const busy = new Set(open.flatMap(t => [...t.gives, ...t.gets])), ideas: Array<{ to: string; give: string; get: string; score: number }> = [];
  for (const o of v.owners) if (o.owner !== v.you.owner && !o.out) {
    const feeling = mind.feelings.get(o.owner) ?? NEUTRAL, want = wants(c, feeling);
    for (const a of v.yours.fighters) if (!holds.has(a.id) && !busy.has(a.id)) for (const b of o.owns.fighters) if (!busy.has(b.id)) {
      const points = played(a, b), out = worth(v.yours, [a.id], points), in_ = worth(o.owns, [b.id], points), gain = fancies(c, b) - fancies(c, a) * (1 + want / 2);
      // What it asks for is at most its margin over what it gives, by the values everyone knows.
      if (gain <= 0 || in_ > out * (1 + want) || tooUneven(out, in_, mind.traded)) continue;
      ideas.push({ to: o.owner, give: a.id, get: b.id, score: gain - 2 * Math.max(0, in_ - out) + feeling.trust / 20 - feeling.grudge / 10 + mind.rand() * 5 });
    }
  }
  const out: Array<{ to: string; gives: string[]; gets: string[] }> = [], used = new Set<string>();
  for (const i of ideas.sort((a, b) => b.score - a.score)) {
    if (out.length === left) break;
    if (used.has(i.give) || used.has(i.get)) continue;
    used.add(i.give); used.add(i.get); out.push({ to: i.to, gives: [i.give], gets: [i.get] });
  }
  return out;
}
