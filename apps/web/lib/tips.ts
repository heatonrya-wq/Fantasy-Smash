// What the hover cards for teams, fantasy teams and fighters show, built from what the API already sends.
// Pure, so the cards can be tested without a server. app/tips/[kind]/[id]/route.ts loads the data.
import { CHEMISTRY } from './format';
import type { FantasyTeam, Fighter, FighterCard, FighterRow, SummonKind, League, Standing, Team } from './types';

export type TipKind = 'team' | 'fantasy' | 'fighter' | 'trait';
export const TIP_KINDS: TipKind[] = ['team', 'fantasy', 'fighter', 'trait'];

export interface TeamTipData {
  name: string; color: string | null; division: string; record: string; rank: number | null;
  fighters: Array<{ name: string; slug: string; game?: string; level: number; playsAt: number | null; points: number }>;
  chemistry: string | null; stages: string[]; items: string[]; rivals: string[];
}
export interface FantasyTipData {
  name: string; owner: string; record: string; pointsFor: number; week: number;
  starters: Array<{ name: string; slug: string; game?: string; level: number; team: string | null }>;
  bench: FantasyTipData['starters'];
}
export interface FighterTipData {
  name: string; character: string; slug?: string; game?: string; picture_url?: string | null; level: number; team: { name: string; color: string | null; place?: string | null } | null;
  seasonPoints: number; last: { week: number; points: number } | null; record: string;
  /** From the shared fighter card; an older API leaves these out. */
  perGame?: number | null; partners?: Array<{ name: string; slug: string; game?: string; level: number }>; stages?: string[]; items?: string[]; summons?: Array<{ kind: SummonKind; name: string }>;
}

const winLoss = (w: number, l: number, t = 0) => `${w}–${l}${t ? `–${t}` : ''}`;

export function teamTip(t: Team, standings: Standing[], fighters: FighterRow[]): TeamTipData {
  const row = standings.find(s => s.id === t.id), points = new Map(fighters.map(f => [f.id, f.season_points]));
  const chem = t.fighters[0]?.chemistry;
  return {
    name: t.name, color: t.colors.primary ?? null, division: t.division, record: row ? winLoss(row.wins, row.losses) : '0–0', rank: row?.divisionRank ?? null,
    fighters: t.fighters.map(f => ({ name: f.name, slug: f.slug, game: f.game, level: f.level, playsAt: f.chemistry && f.chemistry.effectiveLevel !== f.level ? f.chemistry.effectiveLevel : null, points: points.get(f.id) ?? 0 })),
    chemistry: chem ? CHEMISTRY[chem.state] : null, stages: t.homePool.map(s => s.name), items: t.items.map(i => i.name), rivals: t.rivals.map(r => r.name),
  };
}

export function fantasyTip(t: FantasyTeam, league: League, fighters: FighterRow[], standings: Standing[]): FantasyTipData {
  const byId = new Map(fighters.map(f => [f.id, f])), teams = new Map(standings.map(s => [s.id, s.name]));
  const row = league.standings.find(s => s.id === t.id);
  const one = (r: FantasyTeam['roster'][number]) => {
    const f = byId.get(r.fighter_id);
    return { name: r.name, slug: f?.slug ?? '', game: f?.game, level: r.level, team: (f?.cpu_team_id && teams.get(f.cpu_team_id)) || null };
  };
  return {
    name: t.name, owner: t.handle, record: row ? winLoss(row.wins, row.losses, row.ties) : '0–0', pointsFor: row?.pointsFor ?? 0, week: t.week,
    starters: t.roster.filter(r => r.starter).map(one), bench: t.roster.filter(r => !r.starter).map(one),
  };
}

export function fighterTip(f: Fighter, standings: Standing[]): FighterTipData {
  const team = standings.find(s => s.id === f.cpu_team_id), last = f.log.at(-1);
  const won = f.log.filter(x => x.set_win_bonus > 0).length;
  return {
    name: f.name, character: f.character, slug: f.slug, game: f.game, picture_url: f.picture_url, level: f.level, team: team ? { name: team.name, color: team.colors.primary ?? null } : null,
    seasonPoints: f.seasonPoints, last: last ? { week: last.week, points: last.points } : null, record: winLoss(won, f.log.length - won),
  };
}

/** The hover card from the shared fighter card (one query): team, partners, stages, items, Pokémon and Assist Trophies. */
export function fighterCardTip(c: FighterCard): FighterTipData {
  const games = c.games ?? 0;
  return {
    name: c.name, character: c.character, slug: c.slug, game: c.game, picture_url: c.picture_url, level: c.level,
    team: c.team ? { name: c.team.name, color: c.team.color, place: [c.team.conference, c.team.division].filter(Boolean).join(' · ') || null } : null,
    seasonPoints: c.season_points, last: null, record: games ? `${c.games_won ?? 0} of ${games} games` : 'No games yet',
    perGame: games ? c.season_points / games : null, partners: c.partners.map(({ name, slug, game, level }) => ({ name, slug, game, level })),
    stages: [...new Set(c.home_stages.map(s => s.name))], items: c.items.map(i => i.name), summons: c.summons.map(({ kind, name }) => ({ kind, name })),
  };
}
