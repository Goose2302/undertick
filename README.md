# Undertick

Analytics for Roblox games: players, visits, prices, items on sale and estimated revenue, from empty games to those with over a million people. Real games only, read from public Roblox APIs. Not affiliated with Roblox Corporation.

## Start on Windows

1. Right-click the zip and choose **Extract All**.
2. Double-click **Start Undertick.bat**.

The first time you need [Node.js](https://nodejs.org/en/download) (LTS version). If it is missing, the file opens the right page. The first start installs the components and prepares the site, later ones take a few seconds. The browser opens by itself.

As long as the black window stays open, Undertick keeps reading games and the history grows. Close it to stop everything.

On macOS and Linux, run `npm start` in the project folder.

Data lives in `.undertick` in your user folder, so replacing the program with a new version keeps your history. Set `UNDERTICK_DATA` to use another folder.

## Pages

| Page | What it is for |
|---|---|
| Overview, Games, Creators, Charts | the catalog, with search, filters and CSV export |
| Trending | games with 1,000+ players ordered by a success score from 0 to 100, our own estimate, and themes (Roblox subgenres) with their success rate (`src/lib/success.ts`) |
| Live | total players and the top 12 moving as readings arrive, also full screen |
| Map | the 120 biggest games by players, estimated revenue or visits, colored by change |
| Genres | demand, competition and how many players are in games released in the last 12 months |
| Launches | total visits of games in their first 90 days next to those of games the same age that have 1,000+ players, with a check for your own numbers (`src/lib/launch.ts`) |
| Lifespan | of the games that reached 1, 3 or 10 million visits, how many still have players at each age, which subgenres last longer and how many games are still updated (`src/lib/lifespan.ts`) |
| Names | whether a name is already used in the catalog, the biggest games with a similar one, and which words appear in the names of new games that made it (`src/lib/names.ts`) |
| Pass prices | what game passes cost by genre and by kind of pass, and where a price of yours falls. The kind is read from the name of the pass (`src/lib/passes.ts`). The page of a game compares each of its passes with similar games and lists the kinds it does not sell |
| Compare | up to four games side by side |
| Calculator | the revenue model below, with your own numbers |
| Watchlist, My Games | your stars and alerts, and the real sales of your own games |

## Updates

When `updates` in `package.json` holds the address of a `latest.json`, every start checks it and installs a newer version before opening. A version that does not start is removed and the previous one comes back. Your data is never touched. With an empty address there is no check. `node scripts/pack.mjs <folder>` prepares the two files to publish.

## Where the numbers come from

| Number | Source | Real or estimated |
|---|---|---|
| Players, total visits, likes, favorites, dates | public API `games.roblox.com` | real |
| Game passes, items and their prices | public APIs `apis.roblox.com/game-passes` and `/developer-products` | real |
| Charts, including the Top Earning order | Roblox Charts page, all devices | real |
| Highest peak | the highest number Undertick has read, or an older record published elsewhere, with its date and a link to the source (`data/peaks.json`) | real, but peaks no source recorded are unknown |
| Visits per day | difference between two readings of the counter | real, or inferred from players until the second reading (the app says so) |
| Revenue, all earned and purchases per hour | model below | **estimate** |
| Sales in My Games | Open Cloud, metric "Robux Spent (Realtime)" | real, only for your own games |

The starting catalog (`data/catalog.ndjson.gz`) holds games read from those same APIs, each with the time of the reading. It is imported on the first start. After that Undertick updates and grows it by searching Roblox for the most common words in known names and by reading the other games of each creator. Roblox offers no complete list, so no site can claim to have them all.

**History starts with the first reading.** Roblox does not publish past players of other people's games, so long periods fill up over time. The only exception is the highest peak: for the biggest games it comes from published records, and it becomes ours as soon as Undertick reads a higher number.

## How revenue is estimated

`src/lib/revenue.ts`, pure functions with tests.

```
Robux per day = visits per day × 0.35% that buy × median game pass price × 70%
USD per day   = Robux × 0.0038 (DevEx rate)
range         = the same formula with 0.12% and with 1%
```

The median price is kept between 49 and 499 Robux, or 199 if the game sells no passes. Progression games (tycoon, simulator, idle, RPG) get +30%, light formats (obby, quiz, story, escape) −30%. Up to here it is the method [RoTrack publishes](https://rotrack.io/methodology).

**Games on the Roblox Top Earning chart (almost 500) do not use that formula.** Roblox publishes their real order by Robux spent in the last 7 days, and how much its creators receive: about $1.7 billion from July 2025 to June 2026, with an average of $65.7 million for the top 10, $10.8 million for the top 100 and $1.4 million for the top 1,000 ([RDC 2026 figures](https://www.techspot.com/news/113855-roblox-top-creators-making-65-million-year-while.html)). `earningAtRank` is the curve that gives those averages back when the games of each creator are added up, scaled to the latest quarter. The range goes from half to double. Games off the chart stay below the last one on it (`underCap`). `dev/taratura.ts` repeats the check.

Not included: the ads shown before joining free games, which started on December 15, 2026. Roblox gives developers 70% but has not published what they pay.

**All earned** is the total since release (`earnedSinceRelease`). Roblox counts every visit from the first day, but does not say what a visit earned in the past, so:

```
last 12 months = average estimate per day × 365 (or the days since release), never more visits than the game has
before that    = remaining visits × a rate halfway between the recent one and the usual one for that kind of game
```

The estimate per day is averaged over about 90 days of readings (`averageDay`) and the visits per day are measured over up to 14 days, so moving a couple of places on Top Earning does not swing the total. What creators receive per hour played on Roblox has barely moved, from 1.30 cents in 2021 to 1.19 in Q3 2026 (Roblox 10-K filings and shareholder letter), so today's rate is a fair start for past years. The whole catalog adds up to about $4.7 billion, below the $6.0 billion Roblox paid all creators from 2018 to September 2026.

**Purchases per hour** run the same calculation backwards (`purchaseRate`): the day's revenue divided by the spend per purchase, spread over the players online. Roblox returns 0 sales for every pass of other people's games, so there is no real count to show and no split by item.

## My Games

You need an Open Cloud API key with only the `universe.analytics:read` permission of the `universe-analytics` system. The `.ROBLOSECURITY` cookie is recognized and refused. The key is encrypted with AES-256-GCM, never goes back to the browser and is deleted when you disconnect.

## Watchlist

Stars, thresholds and alerts are stored in the browser. Alerts work while Undertick is open in a tab.

## Running it on a server

With PostgreSQL or TimescaleDB the worker runs apart from the site.

```bash
npm ci
docker compose up -d
cp .env.example .env            # set DATABASE_URL and UNDERTICK_SECRET
set -a; source .env; set +a
npm run migrate
npm run worker                  # in one terminal: imports the catalog and collects
npm run build && npm run serve  # in another
```

With `DATABASE_URL` set, `UNDERTICK_SECRET` is required to connect My Games, and the site must sit behind HTTPS. If you change the secret, connected keys must be entered again. Before opening it to the public, add rate limits on `/api/track`, `/api/games/[id]/items` and `/api/export`, which start requests to Roblox or heavy queries.

## Rhythm and limits

- **Readings by size.** Every 5 minutes above 10,000 players, 15 minutes from 1,000 to 9,999, 1 hour from 100 to 999, 6 hours from 1 to 99. Empty games start at 24 hours and double up to 30 days.
- **Live charts.** The Live, 5m, 15m, 30m and 1h periods on a game page move by themselves. A game open in a page is read every 5 seconds, the 50 biggest once a minute (kept in memory only). Roblox publishes a new count every minute or two, and its servers alternate between the old and the new number for a while: `src/lib/steady.ts` drops those jumps.
- **Creator pages.** Opening one moves that creator to the front of the queue that reads the list of public games of each creator, so missing games show up in a few seconds. It adds no requests to Roblox, and each list is read at most every 14 days.
- **Item lists.** On opening the Sales tab if older than 10 minutes, then hourly for 14 days. Daily for games above 1,000 players.
- **Roblox limits respected.** Each API has a minimum gap between requests and waits as long as `Retry-After` asks after a 429 (`src/server/sources/`).
- **Retention.** Single readings 14 days, hourly averages 120 days, daily averages forever.

```
Start Undertick.bat, scripts/start.mjs    double-click start
data/                                     starting catalog
db/migrations/                            schema, Timescale, prices and charts, items
src/app/                                  pages and API
src/components/                           hero, overview, games, game page, sales, creators and their pages, charts, watchlist, My Games
src/lib/                                  revenue, sounds, formats, periods, watchlist
src/server/ingest/                        writes, estimates, catalog import, reading rhythm
src/server/sources/                       Roblox API client
src/server/opencloud/                     My Games
src/worker/                               collection loops
tests/                                    tests
```

## Development

```bash
npm install
npm run dev
npm test
TEST_DATABASE_URL=postgres://… npm test   # repeats the database tests on an empty Postgres
npm run typecheck
```

`npm run dev` and the double-click start share the same database: keep only one open.
