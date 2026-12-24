# Fantasy Smash agent index

Read this index before making changes. The project root is the main checkout of your clone, wherever it is. From any worktree or subfolder:

    dirname "$(git rev-parse --path-format=absolute --git-common-dir)"

`<project root>` below means that path. Other paths are relative to the checkout you work in. If the root is read-only, report the limitation before treating any temporary copy as authoritative. Write no path, account or address of one computer into the project: use a relative path, or a setting such as `.runner-local/control/folders.json` (example: tools/runner/folders.example.json).

## Which computer

- **The match PC** is the project owner's Windows PC (these documents call the owner Ryan). It has the game files, the emulators, the job line, the trait tests and the link to the live site. League matches, trait tests, balance runs, installer builds and pushes to staging happen there.
- **Any computer** can do the website, the API, the rules, the docs and the small tests. Setting one up, for a person who doesn't code and their agent: docs/contributing.md. A second PC can also play test matches with its owner's own game files (the same guide, level B).
- Rules about the job line, the turn, the coordinator's `--go` and `--hold`, the queue page and the trait tests apply on the match PC only. The rule of one emulator at a time applies on every computer.

## Working from different computers

The activity log is not in Git, so agents on different computers can't see each other's. They coordinate through GitHub:

- Before starting, run `git fetch --prune`, look at the remote branches (`git branch -r --sort=-committerdate`) and what they change, and merge `origin/main` into your branch.
- Push your own branch early, on the first day of work, and after each piece of work. Its name says what it does. The first commit message or the pull request says which files you expect to change.
- If a remote branch changes the same files, say so in the pull request before going on.
- Never push to `main` from another computer than the match PC, never force-push, and never push someone else's branch. The coordinator on the match PC reviews your branch, merges it and puts it live.
- Migrations in `db/migrations` are numbered. Take the next free number after looking at `origin/main` and the remote branches, and expect to renumber.

## Shared activity log for all agents

- Always use the single log of your clone, `<project root>/docs/agent-activity.log`, including when working in another worktree. It is intentionally ignored by Git so every branch on this computer shares the same live record. Create it on first append if missing.
- Before starting any task, read recent entries and check branches, worktrees and uncommitted changes. Append your intended scope before editing or launching jobs. Coordinate overlapping work first. Include investigations, tests, deployments and background jobs.
- Append progress at meaningful milestones, scope changes, blockers and handoffs. Always append a closing entry when you finish, pause or stop. Include verification, remaining work and any running jobs. Use one line per entry in the format `local timestamp with offset | agent | branch or worktree | status | scope and details`. Never overwrite another agent's entries or include secrets.
- Keep lasting decisions and validation in the tracked project docs. This log is for coordination across agents.

## Find the right material

- Read docs/contributing.md to set up another computer: what to install, the website and small checks, branches and handing over, and what each game needs for real matches.
- Read docs/project-status.md for current decisions, UI validation, hosting and the next approval.
- Read docs/implementation-plan.md for build order and acceptance criteria.
- Read docs/design-spec.md for rules and runner tests.
- Read docs/data-model-and-apis.md for service contracts.
- Read README.md for the December backend and season setup.
- Read prototype/README.md for the interactive demo, source files and tests. This is the current UI.
- Read apps/web/README.md for the real web app (Next.js, reads the API): how to run it, its tests, validation and API gaps. It is read-only so far.
- Update apps/web/components/guide.tsx (the How to Play guide at /about) whenever a rule players see changes.
- See the hosted staging section in apps/web/README.md and tools/hosting/read-only-api.mjs for the temporary read-only preview relay.
- See tools/hosting/render for Render staging: its settings, the API start script and sync.sh, which copies the API and website into the staging repository.
- Read tools/runner/README.md for the automated Melee runner, its tests and how match setup works.
- Read tools/desktop/README.md for the Windows installer, native command center, Match PC activation, packaging and smoke tests.
- Read tools/control/README.md for the command center: the local page and icon Ryan uses to play matches and run balance games.
- Read docs/season-rules.md for what season settings are refused or warned about, and the one shared file of rules the API and the admin forms use.
- The queue page the project owner watches on the match PC is tools/control/queue_page.py (http://localhost:3470, read only): jobs in line, the newest activity log line of each session, and finished work. Give a job a plain name for it with `--what "New Donk song, Ultimate"` in turn.py.
- Read docs/interface-copy.md before writing any text people see on the site: no sentence stays unless it tells them something surprising about their own choices or data, or prevents a real mistake.
- Read docs/season-options.md for proposed non-Melee club formats, schedules, platform choices and fantasy drafts.
- Read docs/multi-game-plan.md for adding Smash 64, Brawl, Project M, Smash 4 (Wii U and 3DS) and Ultimate locally: shared framework, steps G.0 to G.7 and the files Ryan provides.
- Read docs/music-votes.md for the vote on home-stage songs: its rules, how a song is drawn, and how each game is told what to play.
- Read docs/fighter-icon-sources.md for where the fighter icons that were not read from the games came from.
- Read docs/ultimate-pictures.md for the large pictures of Ultimate's fighters, items, Pokémon and Assist Trophies: sources, tools and where the site picks them.
- Read docs/stage-pages.md for the stage pages (/stages): what they show, where the pictures and sentences came from, and how another game joins.
- Read docs/past-seasons.md for the seasons played by hand before the website (/past-seasons): the documents, how they are read, the slips in them and how to correct something.
- Read docs/game-modifications.md for everything we change in each base game and how: what it does in a match, the technique, the code and the proof. Update it when a change is added, changed or removed.
- Read docs/game-parity.md for what each game still lacks compared with Melee, and what the site promises that a game does not do.
- Read docs/pokemon-assists-plan.md for the proposed Pokémon and Assist Trophies dealt to teams: rules, each game's method, decisions and steps S.1 to S.8. All steps approved December 22, 2026.
- Read docs/manager-mode.md for the second kind of season (Ultimate: test seasons only for now), where owners run their own teams: rules, data, the API an owner or a Claude session uses, and steps M.1 to M.9.
- Trait prices, negative traits and the limit on extra traits are all in apps/api/src/domain/traitPoints.json (docs/manager-mode.md, Points).
- The traits that are tested are listed in apps/api/src/domain/traitsOn.json (docs/spirit-testing.md, Which traits are tested).
- tools/control/site_points.py copies the trait tests' newest points and facts to the Traits page of the site, in one command (docs/manager-mode.md, Points).
- Read docs/trait-types.md for the types of main traits (attack, shield, grab): how strong the bonus is and where it was read, where the site shows it, and the proposed rules.
- Read docs/ultimate-spirits.md for spirits in Ultimate: the catalog, how the plugin sets them, what the game allows (more supports, more primaries) and which downsides are possible.
- Read docs/negative-traits.md for every negative trait: what it does, its test points and why, which ones a battle has shown, how the mod gives them, and which traits can't be together (apps/api/src/domain/traitPairs.json).
- Read docs/ai-owners.md for its AI owners: eight characters with voices, how computer and Claude owners decide, remember and talk, and steps M.10 to M.12.
- Read docs/not-like-ai.md before writing any line a character says, or any prompt that makes one: the signs of AI writing, with our own bad lines beside better ones (Ryan, December 23, 2026).
- Read docs/coordinator-guide.md if you coordinate the other sessions: handing over work, pictures, the line, merging, and talking to Ryan.
- Read docs/loopholes.md for the ways players could game the league (December 23, 2026): the ten worst, the rest, what the trait tests should watch, and the decisions Ryan has to make.
- Read docs/large-test-seasons.md for automatic test seasons with hundreds of leagues: the test site on the match PC, real matches by choice, the report and results.
- Read docs/youtube-lives.md for the YouTube lives that make themselves: Ryan's one-time Google steps, where the sign-in is kept, and what the first real test must show.
- Read docs/spirit-testing.md for the Ultimate spirit tests: what each match gets, how a downside is priced, which weaknesses can matter against whom, how many matches it takes, the on/off switch in the command center for the run that has no end, and the page to watch it on (tools/control/trait_page.py, http://localhost:3471).
- Read docs/balance-testing.md for simulation speed, which match settings work in game, and how each setting's effect is measured.
- The project is a Git repository with its main branch on GitHub. Launch emulators through tools/runner/background.py so they never take focus from Ryan. League matches, Quick matches and balance games take the one-emulator lock (`take_turn`) and run one at a time. Development runs (probes, explorations and checks while building a game's support) take the heavy-work turn instead (`tools/runner/turn.py`, see Work fast below). Agents' development test battles open in a normal window at normal speed (Ryan, December 23, 2026). Balance games run hidden, except the spirit tests, which have their own setting for it. League, Quick and practice matches, and one final look at each game before a feature is called done, open in a normal window at normal speed and full resolution.

## Working agreements

- Before each numbered step, explain the plan and validation criteria and wait for Ryan's approval. After it, report results and wait for validation before advancing.
- Keep all decisions, conventions, plans and validation records in the project. Update this index with a short description and relative path for new documents so future agents can locate them.
- When a step is finished, cross it out in docs/implementation-plan.md in the same commit as its validation record: put ~~ around its number and name, and add "Done" with the date to its last column. Cross out a step only when everything in "Includes" and "Done when" is met and the evidence is recorded. Leave partial or provisional steps open, and remove the cross-out if a step is reopened.
- For every game, look for a public decompilation or reverse-engineering project first (decomp repos, header sets such as BrawlHeaders, symbol or RAM maps) and use its struct layouts, enums and addresses before reverse-engineering memory by hand. Check them live against the game version we run (Ryan, December 20, 2026).
- Use relevant internet resources and install required tools only when needed, including Docker and Dolphin. Check existing installations first and respect system permissions. Do not commit secrets, personal game files, ISO images, or machine-specific credentials.
- Build every feature on its own branch, in its own worktree under `.claude/worktrees/<branch>`, and merge it into main when it is done and tested. Edit whatever files the feature needs, even if another agent is changing them too: merge main into your branch, resolve the conflicts there, rerun the tests, then merge into main. From another computer, push the branch instead and leave the merge to the coordinator. The project root stays on main.
- Use the smallest relevant set of files. Preserve unrelated edits and verify the current checkout before editing.
- Always run tests, builds and other slow checks in the background and keep working. Never wait on them.
- **Features and pushes come before tests** (Ryan, December 22, 2026). Merge a finished feature after quick checks: the types, the small tests of what you changed, and its migration on a database that has main's. Longer tests run afterwards, and what they find is fixed then. Say in the log what has not been tested. Large tests (full sets, 100 leagues or more, long battles) wait until feature development is over; don't queue them. This goes before "done and tested" and "rerun the tests" elsewhere in this file.
- Work fast in real hours (Ryan, December 22, 2026):
  1. Run development test battles in a normal window with sound, at normal speed (`window=True`), so Ryan can watch them (December 23, 2026: "i wanna see em"). They still go through background.py and never take focus. Run one hidden only when Ryan asks for it.
  2. On the match PC: one heavy job at a time across all agents, with room for one light job beside it. Heavy: Smash 4 Wii U, Ultimate, Brawl and Melee test battles, plugin and app builds, full test sets. Light (`--light`): website and API tests, Smash 64, Remix and 3DS test battles. Three emulators and a build at once filled the CPU, and launches timed out and had to be repeated. Start every heavy job through the shared turn, from any branch, and put nothing else in that command:

     `"<project root>/.runner-venv/Scripts/python.exe" "<project root>/tools/runner/turn.py" --who <branch> --minutes <longest it needs> -- <command>`

     Write the project root's absolute path out in both places. It waits in line, runs the command and gives the turn back when it ends. `--status` says who has it and who waits. Short jobs go first, so give an honest `--minutes` (10 if you leave it out). A light job takes the heavy turn or the light lane, whichever comes first; the light lane opens when the processor has been under 70% for 10 seconds and 2 GB of memory is free. If launches start timing out again, go back to one lane. Run it in the background. **While your job waits or runs, always work on something that needs no run, and don't end your turn while such work is left.** Keep a list of it: code to write or review, disassembly, small unit tests, docs, merging main into your branch, studying recordings and memory snapshots you already have. League, Quick and practice matches and balance games never wait for this turn, so don't wrap them.
     **One session coordinates the line** (Ryan, December 22, 2026): "Claude Code (highlight-reel session)" in the activity log. It decides who goes next with `--go ID` and who waits with `--hold ID`; the ids are in `--status`. Nobody else uses those two. The rest of you:
     - Queue the job, keep working, and don't ask whether you may start: the line starts it. Tell the coordinator only what blocks a merge or what Ryan is waiting for.
     - Keep jobs to 10 minutes. Split a full test set into parts. A longer job waits for the coordinator's go-ahead (30 minutes at most, so nothing stops if the coordinator is away).
     - Run a check of under about 30 seconds without an emulator directly, such as one small test file or a type check of one app. It needs no turn.
     - Test a merged combination once, on main, by the one who merges. Don't run the full sets on every branch again after each merge of main; run the files your change touches.
     - Nothing starts until memory is free (3 GB for a heavy job, 1 GB for a light one, 5 minutes at most). Close emulators and local servers you are not using.
     - Tell Ryan "waiting in line" or "running", never just "testing".
  3. Do everything else in parallel, one agent per game, each on its own branch: reading code, disassembly, writing code and small unit tests. Memory is also limited, so wait while less than 2 GB is free.
  4. Keep turns short: aim for 5 minutes, and check `--status` first if yours needs longer. Check every feature in one battle. When it ends, save what you need (a memory snapshot, the trace), close the emulator and end the command; study the snapshot afterwards, outside the turn. Never scan memory for minutes while holding the turn. Don't wait for a rare event such as a spike by luck: set it up (high damage, one stock, or moving a fighter to where it happens) in the test script, never in the adapter. Combine checks of the same game into one launch, other agents' too. Use your own copy of the emulator folder when another agent is running the same game.
