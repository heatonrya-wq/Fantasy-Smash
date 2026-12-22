// What the draft room shows about a fighter beyond its list, put together from the season's fighter cards and team sheets.
// Loaded once per visit (app/draft-facts/[season]/route.ts), so the page's refreshes every few seconds stay small. Pure, for tests.
import { byKind } from './summons';
import { perGame, show, type StatKey } from './stats';
import type { FighterCard, TeamSheet } from './types';

export interface TeamFacts { conference: string | null; division: string | null; stages: string[]; items: string[]; summons: Array<{ label: string; names: string[] }>; sheet: Omit<TeamSheet, 'id' | 'fighters'> | null }
export interface FighterFacts { games: number; stats: Array<[string, string]>; playsAt: number | null; plays: 'all' | 'turns' | 'out' | null; last: { season: string; games: number; points: number } | null }
export interface DraftFacts { teams: Record<string, TeamFacts>; fighters: Record<string, FighterFacts> }

const SHOWN: Array<[StatKey, string]> = [['win_rate', 'Games won'], ['kos', 'KOs'], ['stocks_left', 'Stocks left'], ['damage_dealt', 'Damage']];

/** `sheets` is empty while the API is older than the website. */
export function draftFacts(cards: FighterCard[], sheets: TeamSheet[]): DraftFacts {
  const facts: DraftFacts = { teams: {}, fighters: {} }, bySheet = new Map(sheets.flatMap(s => s.fighters.map(f => [f.id, f] as const)));
  for (const c of cards) {
    const f = bySheet.get(c.id);
    facts.fighters[c.id] = { games: c.games ?? 0, stats: c.games ? SHOWN.map(([k, label]) => [label, show(k, perGame(c, k))]) : [], playsAt: f?.playsAt ?? null, plays: f?.plays ?? null, last: f?.last ?? null };
    if (!c.team) continue;
    const t = facts.teams[c.team.id] ??= { conference: c.team.conference, division: c.team.division, stages: [], items: c.items.map(i => i.name), summons: byKind(c.summons).map(({ label, names }) => ({ label, names })), sheet: null };
    // A card has the fighter's own stages. Home games use the whole team's.
    t.stages = [...new Set([...t.stages, ...c.home_stages.map(s => s.name)])].sort();
  }
  for (const { id, fighters: _, ...sheet } of sheets) if (facts.teams[id]) facts.teams[id].sheet = sheet;
  return facts;
}
