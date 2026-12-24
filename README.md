# Fantasy Smash

A private league where owners run teams of Super Smash Bros. fighters and the computer controls every fighter. Owners draft, build and equip their teams, trade with each other, and watch the matches live. A dedicated PC plays the matches in the real games and sends the results to the website.

This repository holds the website, the API and its worker, the software that plays the matches, and the project's documents. It holds no game files.

## How it works

- **League:** a season is one league of 2 to 12 owners with 1 to 4 teams each. A fighter belongs to one owner. An owner's own teams never meet in the regular season.
- **Draft:** snake order, normally 45 seconds a pick for three rounds, then 20. Items, Pokémon and Assist Trophies are dealt out evenly afterwards.
- **Week:** each owner decides which fighters and things go to which team. There is no bench. Plans lock for everyone when the week's first match locks, and last week's plan carries on if nothing is sent.
- **Match:** the visitor bans home stages. The home owner protects one, sets how often items appear and can turn Smash Balls off. Both choose songs and a rival. Choices stay hidden until they lock.
- **Traits:** fighters start with 0 points and no random traits. Good traits cost points and negative ones pay for them. Prices are still being tested.
- **Trades:** final when both owners agree. Fighters go one for one until two weeks before the playoffs.
- **Standings:** every match win counts. An owner's wins add up over all their teams, and statistics break ties. The team that wins the playoffs is the champion.
- **Computer owners:** they take empty seats, each as a character that drafts, trades and talks in its own way. The eight characters are being redone.

The full rules are in [docs/manager-mode.md](docs/manager-mode.md), and the characters in [docs/ai-owners.md](docs/ai-owners.md).

## Games

Smash 64, Smash Remix, Melee, Brawl, Project M, Smash 4 (Wii U and 3DS) and Ultimate. What each one still lacks is in [docs/game-parity.md](docs/game-parity.md), and what we change in each is in [docs/game-modifications.md](docs/game-modifications.md).

## Run it

Setting up a new computer with an agent, or helping without knowing code: [docs/contributing.md](docs/contributing.md).

You need Node 22.19 or later and Postgres 16. Run these from the repository root:

```bash
docker compose up -d db            # or your own Postgres
npm install
export DATABASE_URL=postgres://app@localhost:5432/smash
npm run db:seed                    # demo data, and prints a runner token
DEV_AUTH=1 ADMIN_TOKEN=dev-admin npm run dev:api
```

In a second terminal, start the website at http://localhost:3400:

```bash
API_URL=http://127.0.0.1:3000 npm run dev:web
```

To play made-up matches without a game, run `RUNNER_TOKEN=<printed by the seed> npm run mock-runner`.

`DEV_AUTH=1` lets anyone act as any user through the `x-user-handle` header, so use it only on your own computer. The API refuses to start with it when Clerk sign-in is on.

### Accounts

Sign-in uses Clerk, and accounts need a verified email address. Settings are listed in `apps/web/.env.example`. After someone's first sign-in, make them an admin with the admin token:

```bash
curl -X POST -H "x-admin-token: $ADMIN_TOKEN" http://localhost:3000/admin/users/<handle>/admin
```

Send `{"isAdmin": false}` as JSON to take the role away.

### Checks

```bash
npm run typecheck                  # API and website
npm test                           # API
npm run test:web                   # website; needs a running site and its database
```

## Where things are

| Path | What |
| --- | --- |
| `apps/web/` | The website (Next.js): [README](apps/web/README.md) |
| `apps/api/src/domain/` | The rules, without a database |
| `apps/api/src/services/` | Seasons, drafts, weeks, trades, matches, computer owners |
| `apps/api/src/app.ts` | HTTP routes |
| `db/migrations/` | The database, in order |
| `tools/runner/` | Plays the matches in each game: [README](tools/runner/README.md) |
| `tools/desktop/` | The Windows app for the match PC: [README](tools/desktop/README.md) |
| `tools/control/` | Command center, queue page and trait test page: [README](tools/control/README.md) |
| `tools/hosting/` | Staging |
| `prototype/` | The first clickable design |
| `docs/` | Rules, plans and decisions |

[AGENTS.md](AGENTS.md) lists every document and the working rules for agents.

## API for owners

An owner can also play through the API with a key made on their own page. The calls start with `/v1/manager/`, and `GET /v1/manager/guide` explains them. See [docs/manager-mode.md](docs/manager-mode.md#api-for-owners).

## Hosting

Staging runs on Render from a separate repository. Pushing this repository doesn't deploy it. The steps are in [apps/web/README.md](apps/web/README.md#render-staging).
