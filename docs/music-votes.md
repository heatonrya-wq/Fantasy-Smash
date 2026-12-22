# Music votes

Fans vote on which song plays on their team's home stages. Approved by Ryan on December 22, 2026.

## Rules

- One weekly question for each of a team's home stages that has two or more songs of its own. Every song the stage has is on the ballot.
- A stage never gets another stage's songs ("Don't steal tracks").
- Votes are weighted by shares. The vote shares are the odds: a song with 60% of the votes plays about 60% of the time.
- Results count from the next week. With no votes, the game picks as it always has.
- An owner's vote carries over every week until they change it, at the shares they hold that week.
- Playoff sets use the latest closed vote.
- The team page shows each song's odds and how often it has really played.
- Smash 64 has one song a stage, so it has no music vote.
- A commissioner can switch music votes off with the other vote settings (`votes.music`).

## How it works

- `stage_songs` holds each stage's songs, seeded from `apps/api/src/seed/songs.ts`. A game is listed in `STAGE_SONGS` only once its runner plays the song it is told to, so a game without an entry has no ballots.
- `apps/api/src/services/music.ts` has the odds, the draw, the carry-over and the play history.
- When a set locks, a song is drawn for every stage each game could land on (`set_locked_settings.songs`). The runner gets them in its job as `songsByGame`.
- The runner adapter's `played_song` says which song the game really used. Only a match with the drawn song is saved to `match_games.song_id`. A match whose song can't be confirmed still counts; it only stays out of the history.

## Each game

| Game | Stages with a choice | How the song is set | Checked |
| --- | --- | --- | --- |
| Melee | 11 of 29 | Gecko code at `Ground_801C24F8`: always the main or always the other song | Unit test. Live check still to do |
| Smash Remix | 47 of 47 (161 songs) | The stage's rows in Remix's two song tables, with Random Music and Salty Runback Preserves Song off. The pick is read back from `BGM.current_track` (0x8048984C) | December 22, 2026: 353 on Ganon's Tower, 122 on Mute City DL, 25 on Final Destination DL and 9 on Hyrule Castle DL, each asked for and read back in a full match |
| Brawl | 40 of 41 (Hanenbow has one) | The song word beside the battle settings (gmMeleeInitData + 0x54): the stage's My Music group in the top byte, then the song. Read back from the sound system | Unit tests. Live check running |
| Ultimate, Smash 4 Wii U, Smash 4 3DS | Not listed yet | | |

Song lists come from each game's own data. Melee's titles are from general knowledge; its IDs are from the disc. Remix's titles are from its source, Brawl's from the disc's title file.

Brawl used to play one of Battlefield's songs on every stage: the game draws the song before the runner sets the stage. The runner now draws one of the stage's own, by the game's own odds, when there is no vote.
