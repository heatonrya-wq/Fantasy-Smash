import { FACES } from './faces';
import type { SummonKind } from './types';

// Large pictures: a fighter's whole body, and items, Pokémon and Assist Trophy characters. Ultimate only so far.
// public/art/<game>/<kind>/<name>.webp and a small <name>-s.webp, made by tools/runner/ultimate_pictures.py.
// docs/ultimate-pictures.md says where each came from. test/art.test.tsx checks them against the game's lists.

export interface Pictured { slug: string; game?: string; picture_url?: string | null }
/** A fighter's large picture: the admin's own, else their whole body in the game they play in. Null where there is only the head icon. */
export const renderPath = (f: Pictured, small = false) => f.picture_url
  || (f.game === 'ultimate' && FACES.ultimate!.has(f.slug) ? `/art/ultimate/fighters/${f.slug}${small ? '-s' : ''}.webp` : null);

export type ThingKind = 'item' | SummonKind;
const names = (list: string) => new Set(list.trim().split(/\s+/));
const THINGS: Record<ThingKind, Set<string>> = {
  item: names(`
    assist-trophy back-shield banana-gun banana-peel beam-sword beehive beetle black-hole bob-omb bombchu bomber boomerang boss-galaga bullet-bill bumper
    bunny-hood cucco daybreak deaths-scythe deku-nut dragoon drill fairy-bottle fire-bar fire-flower food franklin-badge freezie golden-hammer gooey-bomb
    green-shell gust-bellows hammer heart-container home-run-bat hothead killer-eye killing-edge lightning lips-stick master-ball maxim-tomato metal-box
    motion-sensor-bomb mr-saturn ore-club pitfall poison-mushroom poke-ball pow-block rage-blaster ramblin-evil-mushroom ray-gun rocket-belt sandbag
    screw-attack smart-bomb smash-ball smoke-ball soccer-ball special-flag spiny-shell staff star-rod steel-diver super-launch-star super-leaf
    super-mushroom super-scope super-star superspicy-curry team-healer timer unira warp-star x-bomb
  `),
  pokemon: names(`
    abomasnow abra alolan-exeggutor alolan-raichu alolan-vulpix arceus bellossom bewear chespin darkrai dedenne deoxys ditto eevee electrode entei
    fennekin fletchling gardevoir genesect giratina gogoat goldeen inkay keldeo kyogre kyurem latias-latios lugia lunala marshadow meloetta meowth
    metagross mew mimikyu moltres oshawott palkia pyukumuku scizor snivy snorlax solgaleo spewpa staryu suicune swirlix tapu-koko togedemaru togepi
    victini vulpix xerneas zoroark
  `),
  assist: names(`
    akira alucard andross arcade-bunny ashley black-knight bomberman burrowing-snagret chain-chomp chef-kawasaki color-tv-game-15 devil dillon
    dr-kawashima dr-wright flies-hand ghirahim ghosts gray-fox guile hammer-bro isaac jeff kappn klaptrap knuckle-joe knuckles krystal lyn metroid midna
    moon mother-brain nightmare nikki nintendog phosphora prince-of-sable rathalos riki rodin samurai-goroh shadow sheriff shovel-knight skull-kid
    spring-man squid-sisters starfy starman sukapon takamaru thwomp tiki vince waluigi wily-capsule yuri-kozukata zero
  `),
};
const FOLDERS: Record<ThingKind, string> = { item: 'items', pokemon: 'pokemon', assist: 'assist' };
/** "Flies & Hand" and "Kapp'n (Riptide)" -> "flies-hand" and "kappn": pages often have only the name, and admin lists put the owner behind it. */
const fileName = (name: string) => name.replace(/ \(.*$/, '').normalize('NFKD').replace(/[\u0300-\u036f.'’]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The picture of an item, a Pokémon or an Assist Trophy character, by its name. Null when that game has none here. */
export function thingPath(kind: ThingKind, name: string, game?: string, small = false) {
  const file = fileName(name);
  return game === 'ultimate' && THINGS[kind].has(file) ? `/art/ultimate/${FOLDERS[kind]}/${file}${small ? '-s' : ''}.webp` : null;
}
