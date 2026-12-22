import type { Season, SummonKind } from './types';

/** What the site calls each kind, one and several, and what it comes out of. */
export const SUMMONS: Record<SummonKind, { one: string; a: string; many: string; from: string }> = {
  pokemon: { one: 'Pokémon', a: 'a Pokémon', many: 'Pokémon', from: 'a Poké Ball' },
  assist: { one: 'Assist Trophy', a: 'an Assist Trophy', many: 'Assist Trophies', from: 'an Assist Trophy' },
};
export const SUMMON_KINDS: SummonKind[] = ['pokemon', 'assist'];
/** The kinds teams have of their own this season, with how many each. */
export const summonsOf = (season: Season | null) => SUMMON_KINDS.flatMap(kind => { const rule = season?.config.summons?.[kind]; return rule?.on ? [{ kind, each: rule.each ?? 1 }] : []; });
/** A list's names by kind, without the kinds it has none of. */
export const byKind = (list: Array<{ kind: SummonKind; name: string }> = []) =>
  SUMMON_KINDS.map(kind => ({ kind, label: SUMMONS[kind].many, names: list.filter(s => s.kind === kind).map(s => s.name) })).filter(k => k.names.length > 0);
