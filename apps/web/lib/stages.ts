// Stage pages: the game series each stage comes from, and one plain sentence on the place. Ultimate only so far.
// Pictures are public/art/<game>/stages/<slug>.webp and a small <slug>-s.webp, made by tools/runner/ultimate_pictures.py.
// Series and facts are from SmashWiki (docs/stage-pages.md). test/stages.test.tsx checks both against the game's stage list.

/** Series -> its stages, by slug, in the game's order. */
export const STAGE_SERIES: Record<string, Record<string, string[]>> = {
  ultimate: {
    "Super Smash Bros.": ["battlefield", "small-battlefield", "big-battlefield", "final-destination"],
    "Mario": ["peachs-castle", "mushroom-kingdom", "princess-peachs-castle", "rainbow-cruise", "mushroom-kingdom-ii", "delfino-plaza", "mushroomy-kingdom", "figure-8-circuit", "luigis-mansion", "mario-bros", "3d-land", "golden-plains", "paper-mario", "mushroom-kingdom-u", "mario-galaxy", "mario-circuit", "super-mario-maker", "new-donk-city-hall"],
    "Donkey Kong": ["kongo-jungle", "kongo-falls", "jungle-japes", "75-m"],
    "The Legend of Zelda": ["hyrule-castle", "great-bay", "temple", "bridge-of-eldin", "pirate-ship", "gerudo-valley", "spirit-train", "skyloft", "great-plateau-tower"],
    "Yoshi": ["super-happy-tree", "yoshis-island-melee", "yoshis-story", "yoshis-island"],
    "Kirby": ["dream-land", "fountain-of-dreams", "green-greens", "halberd", "dream-land-gb", "the-great-cave-offensive"],
    "Pokémon": ["saffron-city", "pokemon-stadium", "pokemon-stadium-2", "spear-pillar", "unova-pokemon-league", "prism-tower", "kalos-pokemon-league"],
    "Metroid": ["brinstar", "brinstar-depths", "norfair", "frigate-orpheon"],
    "Star Fox": ["corneria", "venom", "lylat-cruise"],
    "EarthBound": ["onett", "fourside", "new-pork-city", "magicant"],
    "F-Zero": ["big-blue", "port-town-aero-dive", "mute-city-snes"],
    "Wario": ["warioware-inc", "gamer"],
    "Fire Emblem": ["castle-siege", "arena-ferox", "coliseum", "garreg-mach-monastery"],
    "Pikmin": ["distant-planet", "garden-of-hope"],
    "Animal Crossing": ["smashville", "tortimer-island", "town-and-city"],
    "Ice Climber": ["summit"],
    "Kid Icarus": ["skyworld", "reset-bomb-forest", "palutenas-temple"],
    "Metal Gear": ["shadow-moses-island"],
    "Electroplankton": ["hanenbow"],
    "Sonic the Hedgehog": ["green-hill-zone", "windy-hill-zone"],
    "Balloon Fight": ["balloon-fight"],
    "Nintendogs": ["living-room"],
    "StreetPass Mii Plaza": ["find-mii"],
    "Tomodachi": ["tomodachi-life"],
    "Nintendo DS": ["pictochat-2"],
    "Game & Watch": ["flat-zone-x"],
    "Wii Fit": ["wii-fit-studio"],
    "Punch-Out!!": ["boxing-ring"],
    "Xenoblade Chronicles": ["gaur-plain", "cloud-sea-of-alrest"],
    "Duck Hunt": ["duck-hunt"],
    "Wrecking Crew": ["wrecking-crew"],
    "Pilotwings": ["pilotwings"],
    "Wii Sports": ["wuhu-island"],
    "Mega Man": ["wily-castle"],
    "Pac-Man": ["pac-land"],
    "Street Fighter": ["suzaku-castle"],
    "Final Fantasy": ["midgar", "northern-cave"],
    "Bayonetta": ["umbra-clock-tower"],
    "Splatoon": ["moray-towers"],
    "Castlevania": ["draculas-castle"],
    "Persona": ["mementos"],
    "Dragon Quest": ["yggdrasils-altar"],
    "Banjo-Kazooie": ["spiral-mountain"],
    "Fatal Fury": ["king-of-fighters-stadium"],
    "ARMS": ["spring-stadium"],
    "Minecraft": ["minecraft-world"],
    "Tekken": ["mishima-dojo"],
    "Kingdom Hearts": ["hollow-bastion"],
  },
};

/** What the place is and what happens there. */
export const STAGE_LINES: Record<string, Record<string, string>> = {
  ultimate: {
    'final-destination': "One flat floating platform with nothing in the way.",
    'rainbow-cruise': "A flying ship that soon crashes, leaving fighters to keep up along a moving course of flying carpets and falling blocks.",
    'port-town-aero-dive': "A platform that flies around a futuristic race track, setting fighters down on the road between passing race cars.",
    'dream-land-gb': "An old Game Boy playing Kirby’s first game, which keeps jumping to a new part of the game or scrolling sideways.",
  },
};

const SERIES = Object.fromEntries(Object.entries(STAGE_SERIES).map(([game, all]) => [game, new Map(Object.entries(all).flatMap(([series, slugs]) => slugs.map(s => [s, series] as const)))]));

export const stageSeries = (slug: string, game: string) => SERIES[game]?.get(slug) ?? null;
export const stageLine = (slug: string, game: string) => STAGE_LINES[game]?.[slug] ?? null;
/** The stage's picture, always 2:1. Null when that game has none here. */
export const stagePath = (slug: string, game: string, small = false) => (stageSeries(slug, game) ? `/art/${game}/stages/${slug}${small ? '-s' : ''}.webp` : null);
