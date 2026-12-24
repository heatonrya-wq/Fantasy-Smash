// What each AI owner's character likes to draft (docs/ai-owners.md, Taste). It goes only by what every owner can see: fighters, levels and
// the picks made so far. The reason for a pick comes with it, so what a character says and what it does always agree.

export interface Free { id: string; slug: string; level: number }
/** A pick, in the order they were made. */
export interface Made { slug: string; owner: string }
export interface Taste {
  loves: string[]; refuses: string[];
  /** How many levels a fighter it loves is worth to it. */ love: number;
  /** The same for one whose crew it already has. Below 0 it wants one of everything. */ crew: number;
  /** For one whose crewmate somebody else has just taken: within the last round. */ snatch: number;
  /** For the crew of whoever last took a fighter it loves. */ spite: number;
  /** How many levels of pure chance. */ chance: number;
  /** How far below the best fighter left it ever goes. */ reach: number;
}
export type Why = { kind: 'love' | 'crew' | 'snatch' | 'spite' | 'best' | 'whim'; /** The fighter it goes with, or the one that was taken. */ because?: string; /** Whose. */ owner?: string };

/** Nobody goes further below the best fighter left than this. */
export const MOST_REACH = 2;

/** Fighters who belong together. One without a crew isn't here. */
export const CREWS: string[][] = [['mario', 'luigi', 'peach', 'daisy'], ['bowser', 'bowser-jr'], ['donkey-kong', 'diddy-kong', 'king-k-rool'], ['link', 'zelda', 'sheik', 'ganondorf'], ['young-link', 'toon-link'],
  ['samus', 'zero-suit-samus', 'dark-samus', 'ridley'], ['kirby', 'meta-knight', 'king-dedede'], ['fox', 'falco', 'wolf'], ['pikachu', 'pichu', 'jigglypuff'], ['squirtle', 'ivysaur', 'charizard'], ['ness', 'lucas'],
  ['marth', 'roy'], ['lucina', 'chrom', 'robin'], ['pit', 'dark-pit', 'palutena'], ['villager', 'isabelle'], ['shulk', 'pyra', 'mythra'], ['cloud', 'sephiroth'], ['ryu', 'ken'], ['simon', 'richter']];
const crewOf = new Map(CREWS.flatMap(c => c.map(s => [s, c] as const)));

const make = (loves: string, refuses: string, [love, crew, snatch, spite, chance, reach]: [number, number, number, number, number, number]): Taste =>
  ({ loves: loves.split(' '), refuses: refuses.split(' '), love, crew, snatch, spite, chance, reach });
export const TASTES: Record<string, Taste> = {
  shark: make('captain-falcon wario king-k-rool bowser wolf ridley', 'kirby pichu isabelle villager wii-fit-trainer', [1.4, 0, 1.6, 0, 0.6, 2]),
  hoarder: make('ice-climbers rosalina-and-luma banjo-and-kazooie duck-hunt olimar villager steve king-dedede', 'ganondorf ridley sephiroth incineroar little-mac', [1.8, -1, 0, 0, 0.6, 2]),
  professor: make('rob robin byleth olimar mewtwo shulk', 'mr-game-and-watch hero wario luigi jigglypuff', [1.6, 0, 0, 0, 0.4, 2]),
  gambler: make('mr-game-and-watch hero luigi jigglypuff little-mac joker peach', 'mario marth rob dr-mario byleth', [1.8, 0, 0, 0, 2, 2]),
  loyalist: make('toon-link inkling squirtle king-k-rool greninja', 'dark-samus dark-pit wolf bayonetta', [1.2, 1.8, 0, 0, 0.6, 2]),
  grandmother: make('kirby yoshi ness lucas pichu jigglypuff young-link toon-link isabelle villager', 'bayonetta snake ridley incineroar kazuya sephiroth', [1.8, 0, 0, 0, 0.6, 2]),
  detective: make('snake sheik joker greninja dark-samus duck-hunt zero-suit-samus lucario', 'kirby sonic sora pac-man villager', [1.6, 0, 0, 1.6, 0.6, 2]),
  star: make('zelda peach daisy bayonetta palutena captain-falcon cloud rosalina-and-luma', 'piranha-plant rob olimar duck-hunt wario dr-mario', [1.9, 0, 0, 0, 0.8, 2]),
};

/** The fighter it takes, and why. */
export function choose(t: Taste, me: string, free: Free[], made: Made[], rand: () => number): { id: string; why: Why } {
  const top = Math.max(...free.map(f => f.level)), reach = Math.min(t.reach, MOST_REACH), near = free.filter(f => f.level >= top - reach);
  const open = near.some(f => !t.refuses.includes(f.slug)) ? near.filter(f => !t.refuses.includes(f.slug)) : near; // it takes one it can't stand before it throws a pick away
  const round = made.slice(-new Set(made.map(m => m.owner)).size);
  const lost = [...made].reverse().find(m => m.owner !== me && t.loves.includes(m.slug));
  const scored = open.map(f => {
    const crew = (crewOf.get(f.slug) ?? []).filter(s => s !== f.slug), partner = made.find(m => m.owner === me && crew.includes(m.slug)), theirs = [...round].reverse().find(m => m.owner !== me && crew.includes(m.slug)), hurt = lost && made.find(m => m.owner === lost.owner && crew.includes(m.slug));
    const parts: Array<[number, Why]> = [];
    if (t.loves.includes(f.slug)) parts.push([t.love, { kind: 'love' }]);
    if (partner && t.crew) parts.push([t.crew, { kind: 'crew', because: partner.slug, owner: me }]);
    if (theirs && t.snatch) parts.push([t.snatch, { kind: 'snatch', because: theirs.slug, owner: theirs.owner }]);
    if (hurt && t.spite) parts.push([t.spite, { kind: 'spite', because: lost.slug, owner: lost.owner }]);
    const luck = rand() * t.chance;
    return { f, score: f.level + luck + parts.reduce((n, [x]) => n + x, 0), why: parts.filter(([x]) => x > 0).sort((a, b) => b[0] - a[0])[0]?.[1] ?? { kind: f.level === top ? 'best' as const : 'whim' as const } };
  }).sort((a, b) => b.score - a.score || a.f.id.localeCompare(b.f.id));
  return { id: scored[0]!.f.id, why: scored[0]!.why };
}
