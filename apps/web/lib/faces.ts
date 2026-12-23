// Every fighter picture on the site comes from a game: public/faces/<game>/<fighter>.png, made by tools/runner/*_faces.py.
// docs/fighter-icon-sources.md says where the ones not read from the games came from.
// test/faces.test.tsx checks these lists against the folders.
const names = (list: string) => new Set(list.trim().split(/\s+/));
export const FACES: Record<string, Set<string>> = {
  'melee': names(`
    bowser captain-falcon donkey-kong dr-mario falco fox ganondorf ice-climbers jigglypuff kirby link luigi mario marth mewtwo
    mr-game-and-watch ness peach pichu pikachu roy samus sheik yoshi young-link zelda
  `),
  'ssb64': names(`captain-falcon donkey-kong fox jigglypuff kirby link luigi mario ness pikachu samus yoshi`),
  'smash-remix': names(`
    banjo-and-kazooie bowser conker crash dark-samus dedede dr-luigi dr-mario dragon-king ebisumaru falco ganondorf goemon lanky-kong lucas
    marina marth mewtwo peach peppy roy sheik slippy sonic wario wolf young-link
  `),
  'brawl': names(`
    bowser captain-falcon charizard diddy-kong donkey-kong falco fox ganondorf ice-climbers ike ivysaur jigglypuff king-dedede kirby link
    lucario lucas luigi mario marth meta-knight mr-game-and-watch ness olimar peach pikachu pit rob samus sheik snake sonic squirtle
    toon-link wario wolf yoshi zelda zero-suit-samus
  `),
  'project-m': names(`mewtwo roy wario`),
  'smash4': names(`
    bowser bowser-jr captain-falcon charizard diddy-kong donkey-kong fox ganondorf greninja ike jigglypuff king-dedede kirby link little-mac
    lucario luigi mario marth meta-knight ness olimar pac-man palutena peach pikachu pit robin rosalina-and-luma samus sheik shulk sonic
    toon-link villager wii-fit-trainer yoshi zelda zero-suit-samus
  `),
  'ultimate': names(`
    banjo-and-kazooie bayonetta bomberman-mii-brawler bowser bowser-jr byleth captain-falcon charizard chrom cloud corrin cuphead-mii-gunner daisy
    dante-mii-swordfighter dark-pit dark-samus diddy-kong donkey-kong doom-slayer-mii-gunner dr-mario dragonborn-mii-swordfighter duck-hunt
    falco fox ganondorf greninja hero ice-climbers ike incineroar inkling isabelle ivysaur jigglypuff joker kazuya ken king-dedede king-k-rool kirby link
    little-mac lucario lucas lucina luigi mario marth mega-man meta-knight mewtwo mii-brawler mii-gunner mii-swordfighter min-min
    mr-game-and-watch mythra ness olimar pac-man palutena peach pichu pikachu piranha-plant pit pyra richter ridley rob robin
    rosalina-and-luma roy ryu samus sans-mii-gunner sephiroth shantae-mii-brawler sheik shulk simon snake sonic sora squirtle steve terry
    toon-link villager wario wii-fit-trainer wolf yoshi young-link zelda zero-suit-samus
  `),
};
// Smash 4 for 3DS has the same fighters as the Wii U game. Project M shows Brawl's portraits except for the three it draws itself, and Remix shows Smash 64's icons for its fighters.
const ALSO: Record<string, string[]> = { 'smash4-3ds': ['smash4'], 'project-m': ['brawl'], 'smash-remix': ['ssb64'] };

/** The picture of a fighter in the game they play in, or null: then only their name shows. */
export function facePath(slug: string, game?: string) {
  const from = (game ? [game, ...(ALSO[game] ?? [])] : Object.keys(FACES)).find(g => FACES[g]?.has(slug));
  return from ? `/faces/${from}/${slug}.png` : null;
}
