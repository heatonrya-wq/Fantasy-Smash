# Where the fighter icons came from

The website's fighter icons are in `apps/web/public/faces/<game>`. The site, the stream graphics and the match PC's screens all pick them through `apps/web/lib/faces.ts`. A picture an admin uploads for a fighter is kept on the fighter and still shows instead.

Most icons are read from the games by `tools/runner/*_faces.py`. These, added December 22, 2026, are the ones that were missing or borrowed from another game. They are Nintendo's artwork, or that of the characters' owners, like the rest.

| Game | Fighter | From |
| --- | --- | --- |
| Smash 64 | Mario | [MarioHeadSSB.png](https://ssb.wiki.gallery/images/a/aa/MarioHeadSSB.png) |
| Smash 64 | Fox | [FoxHeadSSB.png](https://ssb.wiki.gallery/images/8/80/FoxHeadSSB.png) |
| Smash 64 | Donkey Kong | [DonkeyKongHeadSSB.png](https://ssb.wiki.gallery/images/a/af/DonkeyKongHeadSSB.png) |
| Smash 64 | Samus | [SamusHeadSSB.png](https://ssb.wiki.gallery/images/1/14/SamusHeadSSB.png) |
| Smash 64 | Luigi | [LuigiHeadSSB.png](https://ssb.wiki.gallery/images/6/69/LuigiHeadSSB.png) |
| Smash 64 | Link | [LinkHeadSSB.png](https://ssb.wiki.gallery/images/3/3b/LinkHeadSSB.png) |
| Smash 64 | Yoshi | [YoshiHeadSSB.png](https://ssb.wiki.gallery/images/4/44/YoshiHeadSSB.png) |
| Smash 64 | Captain Falcon | [CaptainFalconHeadSSB.png](https://ssb.wiki.gallery/images/7/75/CaptainFalconHeadSSB.png) |
| Smash 64 | Kirby | [KirbyHeadSSB.png](https://ssb.wiki.gallery/images/e/e0/KirbyHeadSSB.png) |
| Smash 64 | Pikachu | [PikachuHeadSSB.png](https://ssb.wiki.gallery/images/8/80/PikachuHeadSSB.png) |
| Smash 64 | Jigglypuff | [JigglypuffHeadSSB.png](https://ssb.wiki.gallery/images/8/84/JigglypuffHeadSSB.png) |
| Smash 64 | Ness | [NessHeadSSB.png](https://ssb.wiki.gallery/images/c/cd/NessHeadSSB.png) |
| Smash Remix | Bowser | [BowserHeadSR.png](https://ssb.wiki.gallery/images/2/28/BowserHeadSR.png) |
| Smash Remix | Dr. Mario | [DrMarioHeadSR.png](https://ssb.wiki.gallery/images/d/d0/DrMarioHeadSR.png) |
| Smash Remix | Falco | [FalcoHeadSR.png](https://ssb.wiki.gallery/images/a/a5/FalcoHeadSR.png) |
| Smash Remix | Ganondorf | [GanondorfHeadSR.png](https://ssb.wiki.gallery/images/9/9a/GanondorfHeadSR.png) |
| Smash Remix | Marth | [MarthHeadSR.png](https://ssb.wiki.gallery/images/a/a8/MarthHeadSR.png) |
| Smash Remix | Mewtwo | [MewtwoHeadSR.png](https://ssb.wiki.gallery/images/6/6e/MewtwoHeadSR.png) |
| Smash Remix | Peach | [PeachHeadSR.png](https://ssb.wiki.gallery/images/2/21/PeachHeadSR.png) |
| Smash Remix | Roy | [RoyHeadSR.png](https://ssb.wiki.gallery/images/7/79/RoyHeadSR.png) |
| Smash Remix | Sheik | [SheikHeadSR.png](https://ssb.wiki.gallery/images/e/ee/SheikHeadSR.png) |
| Smash Remix | Young Link | [YoungLinkHeadSR.png](https://ssb.wiki.gallery/images/2/20/YoungLinkHeadSR.png) |
| Project M | Mewtwo | Project M 3.6's own damage-display portrait, read from its release files by `brawl_faces.py --project-m` |
| Project M | Roy | Project M 3.6's own damage-display portrait, read from its release files by `brawl_faces.py --project-m` |
| Project M | Wario | Project M 3.6's own damage-display portrait, read from its release files by `brawl_faces.py --project-m` |
| Ultimate | Cuphead | Ultimate's costume menu: [SSBU Cuphead Hat.jpg](https://ssb.wiki.gallery/images/0/00/SSBU_Cuphead_Hat.jpg) and [SSBU Cuphead Outfit.jpg](https://ssb.wiki.gallery/images/d/d0/SSBU_Cuphead_Outfit.jpg), put together by `mii_costume_faces.py` |
| Ultimate | Doom Slayer | Ultimate's costume menu: [SSBU Doom Slayer Helmet.jpg](https://ssb.wiki.gallery/images/0/06/SSBU_Doom_Slayer_Helmet.jpg) and [SSBU Doom Slayer Armor.jpg](https://ssb.wiki.gallery/images/2/26/SSBU_Doom_Slayer_Armor.jpg), put together by `mii_costume_faces.py` |

- `stock_icon_faces.py` makes the Smash 64 and Remix ones. Six Remix icons read from the running game have the same pixels as SmashWiki's copies.
- Remix shows Smash 64's icons for the 12 fighters it shares with it.
- Project M shows Brawl's portraits for everyone else: the other default portraits it ships are the same art. Its Wario wears overalls, Brawl's the biker outfit.
- Smash 4 for 3DS shows the Wii U game's portraits.
