# Ultimate's pictures

Ryan, December 23, 2026: "Everything should have a visual so my friend who doesnt know smash will get it". Every Ultimate fighter has a full-body picture, and every item, Pokémon and Assist Trophy character has a picture of its own. The head icons stay in lists (docs/fighter-icon-sources.md).

They are in `apps/web/public/art/ultimate`, as WebP with a transparent background, in a large and a small (`-s`) size. `apps/web/lib/art.ts` picks them by fighter slug or by name, and `apps/web/components/art.tsx` shows them. A picture an admin uploads for a fighter still shows instead. `apps/web/test/art.test.tsx` fails when something in the game's lists has no picture, or a picture belongs to nothing.

## Where they came from

They are Nintendo's artwork, or that of the characters' owners. Nothing is drawn or generated.

| Kind | Count | From |
| --- | --- | --- |
| Fighters | 86 | The game's own full-body menu art: `ui/replace/chara/chara_5` in data.arc, `ui/replace_patch` for the downloaded ones |
| Costumed Miis | 10 | Nintendo's screenshots on SmashWiki, below, with the background taken away |
| Items | 76 | The game's menu art, `ui/replace/item/item_0` |
| Pokémon | 55 | The same folder, `item_0_poke_*` |
| Assist Trophies | 59 | The same folder, `item_0_assist_*` |

`tools/runner/ultimate_pictures.py` reads them one file at a time from the player's own game and lists the game's name for each. File names are from [archive-hashes](https://github.com/ultimate-research/archive-hashes). No game file is copied.

## Brightness

The game's menu art holds linear brightness, and the game brightens it when it draws. The first pictures skipped that and were much too dark; corrected on December 23, 2026. The files don't say so: all of them, stages included, have the same plain BC7 label (0x2001, not sRGB). So each kind was compared with pictures of the game itself on SmashWiki. Average red, green and blue of the picture:

| Kind | Compared | As stored | Corrected | SmashWiki |
| --- | --- | --- | --- | --- |
| Fighters | Captain Falcon | 76, 59, 39 | 128, 113, 94 | 129, 114, 96 |
| Fighters | Ganondorf | 42, 29, 23 | 95, 69, 57 | 97, 73, 62 |
| Fighters | Mario | 94, 56, 61 | 145, 109, 115 | 146, 111, 117 |
| Items | Beetle | 154, 125, 41 | 189, 174, 86 | 194, 179, 88 |
| Items | Rage Blaster | 60, 19, 31 | 109, 56, 80 | 112, 62, 86 |

Bunny Hood and Bob-omb agree as well. SmashWiki has no copy of the same art for Pokémon and Assist Trophies, so Vulpix, Zoroark, Rodin and Black Knight were compared by eye with pictures of them in the game: the corrected ones match. All four kinds are corrected. The costumed Miis are not, because they come from finished screenshots.

Pyra and Mythra share one select-screen picture that shows both, so theirs are the `eflame_only` and `elight_only` ones.

## The costumed Miis

The game has a costume only as headgear and outfit on a grey dummy. These are Nintendo's shots of the whole character, cut out by `tools/runner/mii_shot_pictures.py`. The face is the Mii in Nintendo's shot, not the one in our matches.

| Fighter | Screenshot |
| --- | --- |
| Knuckles (Mii Brawler) | [SSBUKnucklesCostume.jpg](https://ssb.wiki.gallery/images/5/5c/SSBUKnucklesCostume.jpg) |
| Arthur (Mii Swordfighter) | [MiiCostumeArthurSSBU.jpg](https://ssb.wiki.gallery/images/e/e5/MiiCostumeArthurSSBU.jpg) |
| X (Mii Gunner) | [SSBU Mii Gunner X Costume.jpg](https://ssb.wiki.gallery/images/9/9a/SSBU_Mii_Gunner_X_Costume.jpg) |
| Bomberman (Mii Brawler) | [Bomberman Mii Costume SSBU.jpg](https://ssb.wiki.gallery/images/0/04/Bomberman_Mii_Costume_SSBU.jpg) |
| Shantae (Mii Brawler) | [MiiCostumeShantaeSSBU.jpg](https://ssb.wiki.gallery/images/3/32/MiiCostumeShantaeSSBU.jpg) |
| Dante (Mii Swordfighter) | [MiiCostumeDanteSSBU.jpg](https://ssb.wiki.gallery/images/4/42/MiiCostumeDanteSSBU.jpg) |
| Dragonborn (Mii Swordfighter) | [MiiCostumeDragonbornSSBU.jpg](https://ssb.wiki.gallery/images/8/8a/MiiCostumeDragonbornSSBU.jpg) |
| Sans (Mii Gunner) | [Sans Costume.jpg](https://ssb.wiki.gallery/images/a/a8/Sans_Costume.jpg) |
| Cuphead (Mii Gunner) | [SSBU Cuphead Costume.jpg](https://ssb.wiki.gallery/images/d/d9/SSBU_Cuphead_Costume.jpg) |
| Doom Slayer (Mii Gunner) | [MiiCostumeDoomSlayerSSBU.jpg](https://ssb.wiki.gallery/images/1/15/MiiCostumeDoomSlayerSSBU.jpg) |

## Assist Trophy 206

Our list called it "Infantry & Tanks". The game's name for item kind 206 is `ITEM_KIND_MONSTERS` (skyline-smash) and its menu picture is `item_0_assist_monsters`, the four ghosts from Pac-Man. The site now says "Ghosts". The slug is still `assist-infantry-tanks`, so seasons that use it keep it, and the API corrects the name when it starts.

## What each one does

`apps/web/lib/what-it-does.ts` has one plain sentence for every item, Pokémon and Assist Trophy character, in our own words. It shows in the site's hover card when a name or picture is pointed at, focused or tapped. The facts come from SmashWiki, read December 23, 2026: the Ultimate tables on [Item](https://www.ssbwiki.com/Item), [Poké Ball](https://www.ssbwiki.com/Pok%C3%A9_Ball) and [Assist Trophy](https://www.ssbwiki.com/Assist_Trophy), and the pages of those where the table was too short.

Not confirmed in our own matches:

- **Sandbag** drops other items on SmashWiki. Nobody has checked what falls out when only some items are on or items belong to teams.
- **Timer and Lightning:** the sentences say what happens to the other team. SmashWiki doesn't say whether teammates are spared in a team battle.
- **Chef Kawasaki, Rodin and Shovel Knight** can also drop food or an item. The sentences leave that out, because only listed items may appear in our matches.

Item kind 17 was called "Team Healer" on the site, the older games' name. It is now "Healing Field", Ultimate's own. Its slug is still `team-healer`, so seasons that use it keep it. Migration `045_healing_field.sql` renames it in existing databases. It ran without error on a fresh database on December 23, 2026, and a season was created after it.
