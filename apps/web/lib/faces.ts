// Every fighter picture on the site comes from a game: public/faces/<game>/<fighter>.png, made by tools/runner/*_faces.py.
// test/faces.test.tsx checks these lists against the folders.
const names = (list: string) => new Set(list.trim().split(/\s+/));
export const FACES: Record<string, Set<string>> = {
  'melee': names(`
    bowser captain-falcon donkey-kong dr-mario falco fox ganondorf ice-climbers jigglypuff kirby link luigi mario marth mewtwo
    mr-game-and-watch ness peach pichu pikachu roy samus sheik yoshi young-link zelda
  `),
  'smash-remix': names(`
    banjo-and-kazooie conker crash dark-samus dedede dr-luigi dragon-king ebisumaru goemon lanky-kong lucas marina peppy slippy sonic wario
    wolf
  `),
  'brawl': names(`
    bowser captain-falcon charizard diddy-kong donkey-kong falco fox ganondorf ice-climbers ike ivysaur jigglypuff king-dedede kirby link
    lucario lucas luigi mario marth meta-knight mr-game-and-watch ness olimar peach pikachu pit rob samus sheik snake sonic squirtle
    toon-link wario wolf yoshi zelda zero-suit-samus
  `),
  'smash4': names(`
    bowser bowser-jr captain-falcon charizard diddy-kong donkey-kong fox ganondorf greninja ike jigglypuff king-dedede kirby link little-mac
    lucario luigi mario marth meta-knight ness olimar pac-man palutena peach pikachu pit robin rosalina-and-luma samus sheik shulk sonic
    toon-link villager wii-fit-trainer yoshi zelda zero-suit-samus
  `),
  'ultimate': names(`
    banjo-and-kazooie bayonetta bomberman-mii-brawler bowser bowser-jr byleth captain-falcon charizard chrom cloud corrin daisy
    dante-mii-swordfighter dark-pit dark-samus diddy-kong donkey-kong dr-mario dragonborn-mii-swordfighter duck-hunt falco fox ganondorf
    greninja hero ice-climbers ike incineroar inkling isabelle ivysaur jigglypuff joker kazuya ken king-dedede king-k-rool kirby link
    little-mac lucario lucas lucina luigi mario marth mega-man meta-knight mewtwo mii-brawler mii-gunner mii-swordfighter min-min
    mr-game-and-watch mythra ness olimar pac-man palutena peach pichu pikachu piranha-plant pit pyra richter ridley rob robin
    rosalina-and-luma roy ryu samus sans-mii-gunner sephiroth shantae-mii-brawler sheik shulk simon snake sonic sora squirtle steve terry
    toon-link villager wario wii-fit-trainer wolf yoshi young-link zelda zero-suit-samus
  `),
};
// Smash 4 for 3DS has the same fighters as the Wii U game. Project M is Brawl with Melee's Roy and Mewtwo. Until Smash 64's and the rest of Remix's icons are read from those games,
// their fighters borrow each other's, then Melee's.
const ALSO: Record<string, string[]> = { 'smash4-3ds': ['smash4'], 'project-m': ['brawl', 'melee'], ssb64: ['smash-remix', 'melee'], 'smash-remix': ['melee'] };

/** The picture of a fighter in the game they play in, or null: then only their name shows. */
export function facePath(slug: string, game?: string) {
  const from = (game ? [game, ...(ALSO[game] ?? [])] : Object.keys(FACES)).find(g => FACES[g]?.has(slug));
  return from ? `/faces/${from}/${slug}.png` : null;
}
