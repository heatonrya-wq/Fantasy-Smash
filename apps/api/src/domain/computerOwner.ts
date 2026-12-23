// The plain rules of a computer owner (docs/manager-mode.md, Computer owners). It decides from its own week view and nothing else, so it
// can't use a choice someone else has hidden. The characters of docs/ai-owners.md build on this.

interface Fighter { id: string; level: number; averagePoints: number | null; home: { id: string } | null }
type Things = { fighters: Fighter[]; items: Array<{ id: string }>; pokemon: Array<{ id: string }>; assists: Array<{ id: string }> };
export interface OwnView {
  now: Date; season: { week: number; teamSize: number; fightersLockAt: Date | null };
  you: { owner: string; teams: string[] };
  plan: { version: number; teams: Array<{ team: string; fighters: string[] }> } | null;
  yours: Things;
  owners: Array<{ owner: string; owns: Things; stages: Array<{ stage: string; won: number; lost: number }> }>;
  matches: Array<{ id: string; version: number; locked: boolean; can: string[]; team: string; against: { owner: string } }>;
  trades: Array<{ id: string; to: string; from: string; status: string; gives: string[]; gets: string[] }>;
}

/** What a thing is worth in a trade. The guide says the same, so everyone knows what a computer takes. */
export const WORTH = { level: 10, thing: 5 };
const worth = (all: Things, ids: string[], points: boolean) => ids.reduce((n, id) => { const f = all.fighters.find(x => x.id === id); return n + (f ? f.level * WORTH.level + (points ? f.averagePoints! : 0) : WORTH.thing); }, 0);

/** The same every week until something changes: teams as even as they get by level, and things dealt around. */
export function decideWeek(v: OwnView) {
  const { teamSize: size } = v.season, { teams } = v.you, fixed = !!v.season.fightersLockAt && v.now > v.season.fightersLockAt;
  const sides = teams.map(team => ({ team, fighters: fixed ? v.plan!.teams.find(t => t.team === team)!.fighters : [] as string[], level: 0, items: [] as string[], pokemon: [] as string[], assists: [] as string[] }));
  if (!fixed) for (const f of [...v.yours.fighters].sort((a, b) => b.level - a.level || a.id.localeCompare(b.id))) {
    const open = sides.filter(s => s.fighters.length < size).sort((a, b) => a.level - b.level)[0];
    if (open) { open.fighters.push(f.id); open.level += f.level; }
  }
  for (const k of ['items', 'pokemon', 'assists'] as const) [...v.yours[k]].sort((a, b) => a.id.localeCompare(b.id)).forEach((x, i) => sides[i % sides.length]![k].push(x.id));
  const record = (owner: string) => new Map(v.owners.find(o => o.owner === owner)?.stages.map(s => [s.stage, s]) ?? []), mine = record(v.you.owner);
  const by = (score: (stage: string) => number) => (a: string, b: string) => score(b) - score(a) || a.localeCompare(b);
  const matches = v.matches.filter(m => !m.locked).map(m => {
    const out: Record<string, unknown> = { id: m.id, team: m.team, version: m.version }, theirs = record(m.against.owner);
    const homes = (list: Fighter[]) => [...new Set(list.flatMap(f => f.home?.id ?? []))];
    // Their homes, the one they have won most on first; and of the team's own, the one with the best record.
    if (m.can.includes('ban')) out.ban = homes(v.owners.find(o => o.owner === m.against.owner)?.owns.fighters ?? []).sort(by(s => theirs.get(s)?.won ?? 0));
    if (m.can.includes('protect')) { const team = sides.find(s => s.team === m.team)!, best = homes(v.yours.fighters.filter(f => team.fighters.includes(f.id))).sort(by(s => (mine.get(s)?.won ?? 0) - (mine.get(s)?.lost ?? 0)))[0]; if (best) out.protect = best; }
    return out;
  });
  return { week: v.season.week, version: v.plan!.version, teams: sides.map(({ level: _l, ...t }) => (fixed ? { team: t.team, items: t.items, pokemon: t.pokemon, assists: t.assists } : { ...t, homesOut: [] })), leftOut: [], matches };
}

/** Never offers. Takes what is worth at least what it gives. Fighters' average points count when all of them have played. */
export function decideTrades(v: OwnView): Array<{ trade: string; accept: boolean }> {
  return v.trades.filter(t => t.status === 'offered' && t.to === v.you.owner).map(t => {
    const theirs = v.owners.find(o => o.owner === t.from)!.owns, points = [...theirs.fighters.filter(f => t.gives.includes(f.id)), ...v.yours.fighters.filter(f => t.gets.includes(f.id))].every(f => f.averagePoints !== null);
    return { trade: t.id, accept: worth(theirs, t.gives, points) >= worth(v.yours, t.gets, points) };
  });
}
