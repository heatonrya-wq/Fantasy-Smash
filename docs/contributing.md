# Working on Fantasy Smash from another computer

For the agent of a new contributor who doesn't write code, on a computer other than the match PC. Written December 24, 2026. Read this, then [AGENTS.md](../AGENTS.md).

Steps marked **Person** are for the person only: accounts, passwords, payments, accepting terms, and copying their own games. The agent explains them, waits, and never asks for a password or key in chat. Steps marked **Agent** are for the agent. It says what it is about to install, and from where, before it does.

"Not verified" means the project's records don't say, or nobody has tried it.

## The first message

The person opens their agent in an empty folder and pastes this:

> I want to help with a project called Fantasy Smash. I don't know how to code, so please do the technical work and explain things to me in plain words.
>
> The project is on GitHub at: [paste the address from the invitation]
>
> Please copy it to this computer, then read docs/contributing.md and AGENTS.md in it and follow them. Set up level A only: the website, on this computer. Don't set up the games yet.
>
> Tell me one step at a time when you need me to make an account, sign in, accept terms or type a password. Never ask me to paste a password or key into this chat.
>
> When the website runs here, show me how to open it. Then ask me what I'd like to change.
>
> Work on your own branch. Never push to main. When a change is ready, push your branch, open a pull request, and give me a short message I can send to the project owner.

## Which level is needed

| Work | Level | Games needed |
| --- | --- | --- |
| Website, API, league rules, texts, docs, small tests | A | None |
| Playing a real match on this computer, or changing how a game is set up or read | B | Only the game being worked on |

**Ultimate is the only game in active work now** (December 24, 2026). Set up another one only when the project owner asks for it. League matches, trait tests, balance runs, the installer and the live site stay on the match PC.

## Level A: website, API and docs

### Accounts

| What | Who | Notes |
| --- | --- | --- |
| GitHub account, and the invitation to the repository accepted | **Person** | The project owner sends the invitation. Without write access, the branch can't be pushed |
| An account for the agent's app | **Person** | The one they already use |
| Signing in to GitHub on this computer | **Person** | Git opens a browser page at the first clone or push |
| Clerk account | **Person**, optional | Only to try signing in on the local website. A free development app of their own, never the project's keys |

Nothing has to be bought for level A. No Render, YouTube or live-site access is needed.

### Programs

| What | Version | Who |
| --- | --- | --- |
| [Git](https://git-scm.com), on Windows with Git Bash | Any current one. Commands here are for Bash | Agent installs, person approves |
| [Node.js](https://nodejs.org) | 22.19 or later | Agent installs, person approves |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/), for the database | Any current one | **Person** accepts its terms and restarts if asked |
| or [PostgreSQL](https://www.postgresql.org) instead of Docker | 16 | Agent installs, person approves |

Level A should work on Windows, Mac and Linux. Only Windows has been used so far, and the hosted site runs on Linux. Python isn't needed.

### Steps

All **Agent**, from the project root unless it says otherwise.

1. Clone and install:

   ```bash
   git clone <repository address> fantasy-smash
   cd fantasy-smash
   git config user.name "<name to show>"
   git config user.email "<the person's GitHub no-reply address>"
   npm install
   ```

2. Start the database, and fill it with demo data:

   ```bash
   docker compose up -d db
   export DATABASE_URL=postgres://app@localhost:5432/smash
   npm run db:seed
   ```

3. Start the API and leave it running:

   ```bash
   DATABASE_URL=postgres://app@localhost:5432/smash DEV_AUTH=1 ADMIN_TOKEN=dev-admin npm run dev:api
   ```

4. In a second terminal, start the website: `API_URL=http://127.0.0.1:3000 npm run dev:web`.
5. Check: http://localhost:3000/health answers, and http://localhost:3400 shows a season.

Stop both programs and run `docker compose stop db` when the work is done.

**Settings.** None are needed for the steps above. Every page then works as it does for a visitor. To sign in, copy `apps/web/.env.example` to `apps/web/.env.local`, let the **person** fill in the keys of their own Clerk app, and follow "Sign-in" in [apps/web/README.md](../apps/web/README.md). Git ignores that file. `DEV_AUTH=1` is for this computer only.

### Small checks

```bash
npm run typecheck
(cd apps/api && npx tsx --test $(ls test/*.test.ts | grep -v e2e))         # rules, no database, about half a minute
(cd apps/web && npx tsx --test $(ls test/*.test.ts* | grep -v pages))      # website, no server, about 20 seconds
(cd apps/api && npx tsx --test test/<name>.e2e.test.ts)                    # one longer test; needs the database
```

Run the ones your change touches. The full set of API tests is long and not needed before handing over. Eight replay tests are skipped until `bash apps/api/scripts/fetch-fixtures.sh` has been run; most work doesn't need them. On Node 20, set `NODE_OPTIONS=--experimental-detect-module`.

### Changing something and handing it over

1. `git fetch --prune`, look at the remote branches, and read "Working from different computers" in AGENTS.md.
2. Start a branch from `origin/main`: `git switch -c <what-it-does> origin/main`. For several features at once, use worktrees under `.claude/worktrees/`.
3. Log your scope in `docs/agent-activity.log` in the project root. That file stays on this computer.
4. Make the change, run the small checks, look at the page yourself at computer and phone width, and show the person.
5. Push early: `git push -u origin <branch>`. Never push to `main`, and never force-push.
6. When it is ready, merge `origin/main` into the branch, check again, push, and open a pull request. Say what changed for people, which checks ran, what was not tested, and "READY". Add screenshots of changed pages.
7. The coordinator on the match PC reviews it, merges it and puts it live. A merged branch isn't live yet: ask before telling anyone it is.

A change to a league rule or to something already decided needs the project owner's yes first. AGENTS.md lists the documents that hold the decisions.

Never commit passwords, keys, game files, saves, or a path that exists only on this computer.

## Level B: real matches

Do level A first. This level is Windows only, because the runner uses Windows' own functions.

### The computer

| What | Known |
| --- | --- |
| System | 64-bit Windows. The match PC has Windows 10 |
| Processor, graphics, memory | The match PC has six cores, a GTX 1660 Ti and 16 GB. Ultimate runs there at about 98% of full speed and takes about 9 GB of memory. The least that works is not verified |
| Free disk space | For Ultimate alone about 25 GB: 18 GB of game files, 1.1 GB for the emulator, and room to work. For every game about 60 GB. These are the sizes on the match PC, rounded up |
| Video | 45 MB a minute, and 5 GB must be free. Recording on an NVIDIA card needs a recent driver: 560.94 was too old, 621.47 worked. Other cards are not verified |

### Programs

| What | Version | Who | Check |
| --- | --- | --- | --- |
| [Python](https://www.python.org) for Windows, 64-bit, with Tk | 3.10 | Agent | `py -3.10 --version` |
| The runner's Python packages | melee 0.47.3 (brings NumPy and pywin32), tkinterdnd2 0.4.3 | Agent, commands below | `.runner-venv/Scripts/python.exe tools/runner/test_folders.py` |
| [7-Zip](https://www.7-zip.org), for Dolphin's archive | 24.09 was used | Agent | |
| [OBS Studio](https://obsproject.com) portable, only to record or stream | 33.0.3, `OBS-Studio-33.0.3-Windows-x64.zip`, unpacked to `.runner-local/obs/app` with an empty `portable_mode.txt` | Agent | SHA-256 of the zip in tools/control/README.md |
| Microsoft Edge, for the scoreboard beside a match | Comes with Windows | | |
| Docker Desktop, to build the Ultimate mod | As in level A | Person accepts its terms | |

```bash
py -3.10 -m venv .runner-venv
.runner-venv/Scripts/python.exe -m pip install -r tools/runner/requirements.txt tkinterdnd2==0.4.3
```

### Folders and settings

- **Emulators** go in `.runner-local` in the project root, in the exact folders below. The code looks nowhere else. Git ignores that folder.
- **Game files** go in one folder outside the project, the games folder. Copy `tools/runner/folders.example.json` to `.runner-local/control/folders.json`, set `games` to that folder, and leave out the other two lines, which are for building the installer. Without the file, the games folder is `.runner-local/games`.
- **Each game's file** is chosen in the desktop app: `.runner-venv/Scripts/pythonw.exe tools/desktop/desktop.py`. Pick the game, then choose or drop its file. The app checks it, says "Verified", and remembers the path in `.runner-local/control/disc.json`. It lists a game only when its emulator is in place.

### The games

**Person:** each player makes the game files, keys, firmware and saves from their own console and their own copies. This project has none of them and gives no links to them. Nobody sends them to anyone, and they never go into Git, chat or a pull request. An agent never prints a key.

**Agent:** everything about emulators and mods in these tables.

The code accepts exactly one file for each game except Ultimate, by its SHA-256. The same game saved in another format, or compressed differently, has another SHA-256 and is refused. If an honest copy of the right version is refused, don't change the check: ask the coordinator.

| Game | The person's file | Size in bytes | SHA-256 the code expects |
| --- | --- | --- | --- |
| **Ultimate** | Base game `.nsp` or `.xci`, in a folder `base`. Beside it a folder `update` with update 13.0.5, and a folder `dlc` with the fighter packs | Base 14 GB, update 3.7 GB, DLC 15 MB | None. The mod refuses any version but 13.0.5. Not checked: DLC (the match PC has 99 files, all 12 DLC fighters), and region (not verified) |
| Melee | USA version 1.02 (NTSC), unmodified `.iso` | 1,459,978,240 | `0de05981a34156b9cedcef73c73d4244ac05cf6149ab3c9cfed917698819e464` |
| Smash 64 | USA `.z64` | 16,777,216 | `15592e79d3c5295cef4371d4992f0bd25bec2102fc29644c93e682f7ea99ef3d` |
| Smash Remix 2.0.1 | `.z64`, made from the Smash 64 file above | 65,536,000 | `7efec9e0983656bb0219a23c511cd1505a5f84d524e50ad4284dc1c7eb4d1403` |
| Brawl | USA disc, revision 2 (RSBE01), `.rvz` | 5,952,572,196 | `f25c2ae49c1a35de91e0f4a44715d2c1a92ecbb5acd3240d5d036b749d202028` |
| Project M 3.6+mf | The same Brawl file | | The same |
| Smash 4, Wii U | USA/Asia, Rev 10, one `.wua` file. No update, no DLC | 12,010,265,710 | `89698503fd84177e7f2ca08c0f229ccf7591794ed571f13623b90a7c50d87b08` |
| Smash 4, 3DS | USA, Rev 11, decrypted `.3ds`. No update, no DLC | 2,147,483,648 | `cbfd4403f1346d80f002fe14f732b95277161b47eefa3115df0f26d2c16e6da7` |

| Game | Emulator, exact build | Folder in `.runner-local` | Program the code looks for |
| --- | --- | --- | --- |
| **Ultimate** | Eden nightly `8aeb5cdd3d`, `Eden-Windows-8aeb5cdd3d-amd64-clang-pgo.zip`, from `nightly.eden-emu.dev`. Stable 0.2.1 crashes with update 13.0.5 | `eden-8aeb5cdd3d/app` | `eden.exe`, with an empty folder `user` beside it |
| Melee | Slippi's mainline Dolphin 4.0.0-beta.21, from the [Slippi](https://slippi.gg) project | `mainline-beta21/app` | `Slippi_Dolphin.exe` |
| Smash 64, Remix | [BizHawk](https://tasvideos.org/BizHawk) 2.11.1, `BizHawk-2.11.1-win-x64.zip` | `bizhawk/app` | `EmuHawk.exe` |
| Brawl, Project M | [Dolphin](https://dolphin-emu.org) 2609b, `dolphin-2609b-x64.7z` | `dolphin-2609b/app` | `Dolphin.exe`, with an empty file `portable.txt` beside it |
| Smash 4, Wii U | [Cemu](https://cemu.info) 2.6, `cemu-2.6-windows-x64.zip` | `cemu-2.6/app` | `Cemu.exe`, with an empty folder `portable` beside it |
| Smash 4, 3DS | [Azahar](https://azahar-emu.org) 2127.1.1, `azahar-windows-msvc-2127.1.1.zip` | `azahar-2127.1.1/app` | `azahar.exe` |

Put the program itself directly in `app`, not in a folder inside it. The SHA-256 of each download is in [multi-game-plan.md](multi-game-plan.md), "Game library on the match PC"; Slippi's is in `tools/desktop/build.ps1`. Check each before unpacking: `sha256sum <file>`. If a site no longer has the exact build, stop and ask the coordinator; a newer one is refused, or breaks the match. Nobody has checked lately that every build can still be downloaded.

What else each game needs:

- **Ultimate**
  - **Person:** the Switch's `prod.keys` and firmware (the match PC has 22.1.0; other versions not verified), and a save in which at least one Smash battle has been started. Set them up in an Eden of their own that plays the game.
  - **Agent:** copy them into the runner's Eden with `python tools/runner/ultimate_pc.py bring "<that Eden's folder>"`. It leaves the original as it is. The app also offers this.
  - The mod is ours. Build it with Docker: `sh tools/runner/ultimate/plugin/build.sh`, after the first-time steps at the top of that file. It makes `libfantasy_smash.nro` under `tools/runner/ultimate/plugin/target`. The runner puts it in Eden before each match.
  - Skyline, which loads the mod, is not ours: `skyline.zip`, release "beta" of April 12, 2026, in `.runner-local/skyline`. The code checks its SHA-256 (`SKYLINE_SHA256` in `tools/runner/ultimate_eden.py`). Where it was downloaded is not verified: ask the coordinator.
  - The ten Mii fighters the league uses are made by hand in the game, by the table in [tools/runner/README.md](../tools/runner/README.md). They are needed only for matches with those fighters.
  - Check: `python tools/runner/ultimate_pc.py status` says what is missing. Whether fighters the save hasn't unlocked can play is not verified.
- **Melee, Smash 64:** nothing else.
- **Smash Remix:** the patch from release 2.0.1 of `JSsixtyfour/smashremix` on GitHub, put on the person's own Smash 64 file with the release's own script. The result must have the SHA-256 above.
- **Brawl:** nothing else. The runner makes a save on the first start.
- **Project M:** the release `projectm_homebrew3.6-mf.zip`, unpacked with `python tools/runner/projectm_files.py <zip>`, which checks it. About 1.5 GB more on the first start. No match in it has been finished yet.
- **Smash 4, Wii U:** no keys are named in the project's records. A first start on a new copy of Cemu is not verified. On the match PC's save, eight fighters are locked and left out.
- **Smash 4, 3DS:** the runner makes the settings itself. The console's storage goes in `.runner-local/3ds`. A first start on a new computer is not verified.

`python` in this section means `.runner-venv/Scripts/python.exe`.

### Checking the whole thing

1. The app says "Verified" for the game's file.
2. For Ultimate, `ultimate_pc.py status` names nothing missing except perhaps Miis.
3. Play one short battle in a window. It ends with an error if anything asked for wasn't what was played:

   ```bash
   .runner-venv/Scripts/python.exe tools/runner/singles_check.py --a-side 3 .runner-local/checks ultimate "<the base game file>"
   ```

   It knows Melee, Smash 64, Remix, Brawl, Smash 4 for Wii U and Ultimate. For the others leave out `--a-side 3`: they were proven one against one. Wii U hasn't passed that yet.

`desktop.py --check` looks for every emulator and OBS, so it fails on a computer that has only some games.

Play one emulator at a time. The job line in AGENTS.md is for the match PC. Don't pair this computer with the live site, and don't turn on the trait tests, unless the project owner asks: both belong to the match PC.
