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
| Melee | 11 of 29 | Gecko code at `Ground_801C24F8`: always the main or always the other song | December 22, 2026, live: both songs on Battlefield (81, 38) and on Temple (75, 1), seen in the file name the game plays (`cur_hps_file`, 0x803BB380). Matches record the song that was set, not a read-back |
| Smash Remix | 47 of 47 (161 songs) | The stage's rows in Remix's two song tables, with Random Music and Salty Runback Preserves Song off. The pick is read back from `BGM.current_track` (0x8048984C) | December 22, 2026: 353 on Ganon's Tower, 122 on Mute City DL, 25 on Final Destination DL and 9 on Hyrule Castle DL, each asked for and read back in a full match |
| Brawl | 40 of 41 (Hanenbow has one) | The song word beside the battle settings (gmMeleeInitData + 0x54): the stage's My Music group in the top byte, then the song. Read back from the sound system | December 22, 2026, live: 10022 on Mario Circuit and 10075 on Halberd, asked for and read back. With no vote Mario Circuit played 10021, one of its own |
| Ultimate | 115 of 115 (967 songs) | The plugin's `song` command (`ultimate/plugin/src/music.rs`) puts the song in the battle's stage info (low 40 bits at +0x28). Read back from the sound file the battle opens: the plugin reports the path hash of each file the game looks up to stream, and `ultimate_songs.FILES` has every song's file | December 22, 2026, live: Main Theme of FINAL FANTASY VII on Midgar and Steam Gardens on New Donk City Hall, each asked for and its file opened. In a recording the game named the Midgar song on screen. With no vote, Midgar played its own Aerith's Theme where the menus had lined up Dragon Roost Island |
| Smash 4 Wii U | 40 of 40 (381 songs) | Before the stage select, the runner leaves odds only on the voted song in the stage's song list in memory (`sm4sh_music.py` has the layout). Read back from the name of the sound bank it plays (0x10E1115C) | December 22, 2026, live: 1808 (Brinstar Depths) on Norfair and 1829 (Mute City) on Port Town Aero Dive, each asked for and its bank loaded. In a recording the game named both on screen as the battle began |
| Smash 4 3DS | 28 of 28 (56 songs) | The same, with the 3DS game's layout. Read back from the music ID the game keeps beside the path of the sound bank it has open (0x083B4934) | December 22, 2026, live: 1383 and 1277 on Battlefield and 1270 on Gerudo Valley, each asked for and found playing. In a recording the game named 1383 and 1270 on screen as the battle began. In the menus the ID matches the menu's bank |

Song lists come from each game's own data. Melee's titles are from general knowledge; its IDs are from the disc. Remix's titles are from its source, Brawl's from the disc's title file.

Ultimate gives stages of one series a shared playlist. A song counts as a stage's own when the game itself gives it odds on that stage, so some mixed Nintendo stages have about 100. Songs with the same title are told apart by the game's own mark (original, remix, new remix) and then by arranger.

Ultimate has the same problem Brawl had: the menus draw a song for the random stage they pick, before the runner swaps the stage. The runner now always names one of the stage's own, by the game's odds when there is no vote.

Brawl used to play one of Battlefield's songs on every stage: the game draws the song before the runner sets the stage. The runner now draws one of the stage's own, by the game's own odds, when there is no vote.
