# Stage pages

Asked for on December 23, 2026: a page for every stage, in one layout, with the same kind of picture everywhere, for a friend who has never played Smash. Ultimate's 115 stages are the first. `/stages` lists them by series and `/stages/<slug>` is a stage's page. The slug comes from the name (`stageSlug`), because many pages know only a stage's name; the ID works too.

## What a page shows

- The picture, the game series, the name and one plain sentence.
- Whose home stage it is: the fighter and the team. Only the team when that fighter has left it, and nothing when it is nobody's.
- Every game played there in the season, newest first: week, day, teams, fighters, stocks left and the winner, linked to the match. Only games of finished matches, because a stage stays secret until its game loads and an unfinished match could give one away. Exhibitions are left out. No wins or strengths per stage.
- Its songs, folded, each with links to the games it was played in, and the votes' shares once there are votes.

## Choosing a song

- **Manager season:** nothing is called a vote. The owner of a fighter whose home this is picks the song on the page, for the next match that fighter's team hosts. It is the same `songs` choice as in the team's week (`match_choices`), saved through the same `PUT /v1/manager/week`, so Manage teams shows it too, it locks with the match, and it carries on to later matches. A fighter not yet on a team can be drawn onto any of the owner's teams, so its song is saved for each one's next home match. Several fighters with the same home each have their own list, unless they are on one team.
- **Fantasy season:** a shareholder of the team votes on the page, on the same ballot as in My Votes.
- Only the person themselves gets their pick or vote: `GET /v1/seasons/:id/stages/:stage/mine` (`stageMine`). The public page never has an owner's pick. The song of a finished game is public, as on match pages.

Every league of a season follows the same teams and matches, so no league name is shown.

The server's part is `stagePage` in `apps/api/src/services/queries.ts` (`GET /v1/seasons/:id/stages/:stage`), tested in `apps/api/test/stage-page.e2e.test.ts` and `music.e2e.test.ts`. The page is `apps/web/components/stage-view.tsx`, and choosing is `stage-songs.tsx`.

A small picture with a link stands beside a stage's name on team, fighter and match pages, and in votes, hover cards, the draft and an owner's choices (`StageName` in `apps/web/components/stages.tsx`). Inside a button or a hover card it has no link. In a game without stage pictures only the name shows. The TV scoreboard and the show between games have names only.

## Pictures

The game's own stage pictures, `ui/replace/stage/stage_2` in data.arc (`ui/replace_patch` for the downloaded ones), read from the player's own game by `tools/runner/ultimate_pictures.py`. No game file is copied and nothing is drawn. Each is 2:1, WebP, in a large and a small (`-s`) size: 4.7 MB for all 230.

They are stored too dark, like the fighters' (docs/ultimate-pictures.md, Brightness), and corrected the same way. Compared with screenshots on SmashWiki, Port Town Aero Dive averages 117, 88, 63 against 119, 89, 66. Rainbow Cruise, Dream Land GB, Moray Towers and Skyloft match too. Final Destination can't be compared, because its sky changes.

## Series and sentences

Both are in `apps/web/lib/stages.ts`, in our own words. The facts are from each stage's page on [SmashWiki](https://www.ssbwiki.com/Stage), read December 23, 2026.

The sentences mention moving parts and bosses, because hazards are on in our matches. The proof is the recording of our match on Find Mii of December 22, 2026: the Dark Emperor is on the stage, and SmashWiki says he doesn't appear with hazards off. The rules we send the game (`RULES` in `tools/runner/ultimate_rules.py`) haven't changed since. Which byte is the switch is not proven; +0x21 is likely. If hazards are ever turned off, the sentences must be read again.

## Adding a game

Put its series in `STAGE_SERIES` and its sentences in `STAGE_LINES`, its pictures in `public/art/<game>/stages`, and its stage list in `apps/web/test/stages.test.tsx`, which fails when a stage has no picture, series or sentence. The menu shows Stages only for Ultimate so far (`components/menu.tsx`, `components/mobile-nav.tsx`).
