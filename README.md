# Atlas · App portfolio

A 360° view of an application portfolio: scores, support runway, people and staffing, integrations, and a per-app Pulse that pulls signals from GitHub, Jenkins, Veracode and Dependabot (with placeholders for ServiceNow, monitoring and more).

**All bundled data is fictional.** The seed creates 68 made-up apps, 41 made-up people and sample signals.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind 4 · PostgreSQL 17 · Prisma 7. Runs entirely in Docker. No sign-in.

## Run it

```bash
docker compose up --build
```

Open http://localhost:3000. On first start the container applies migrations and loads the fictional sample into an empty database. While the sample is loaded, the sidebar says "Sample data".

**Before loading real data**, start without the sample:

```bash
SEED_SAMPLE_DATA=false docker compose up --build
```

The seed never deletes real data. It only loads into an empty database, or reloads over its own sample. If the database holds anything else, it refuses and explains how to start over.

Support dates are judged by the calendar date in the team's time zone. Set it once, for example `ATLAS_TIMEZONE=America/New_York` in a `.env` file next to `docker-compose.yml` (Compose reads it). It defaults to UTC.

Postgres is on `localhost:5433` (user/password/db `atlas`). Every port is bound to 127.0.0.1, so nothing is reachable from other machines. Change the password before using a shared database.

## Develop

Prisma 7 needs Node 20.19+, 22.12+ or 24+. If your machine has another version (Node 23 isn't supported), use the Docker tools below instead of a local install.

```bash
docker compose --profile dev up dev          # hot-reload dev server on http://localhost:3001
docker compose run --rm tools npm test       # scoring unit tests
docker compose run --rm tools npm run db:seed   # reload the sample (refuses if real data is present)
docker compose run --rm tools npx prisma migrate dev --name <change>   # schema change
```

The first `tools` or `dev` run installs the locked packages into a Docker volume, which takes a minute.

To check every screen against sparse, messy data (no stack, no people, odd dates, mixed-case codes), load `scripts/edge-fixture.ts` into a scratch database; the comment at its top has the commands.

With Node 24 locally: `npm install`, `npx prisma generate`, `npm run dev` (uses `DATABASE_URL` from `.env`, see `.env.example`).

## Where things are

| Path | What |
| --- | --- |
| `prisma/schema.prisma` | Data model (17 tables) |
| `prisma/seed.ts` | Fictional sample portfolio |
| `src/lib/scoring/` | Scoring rules (pure functions + tests) |
| `src/lib/settings.ts` | Thresholds: bands, cliff window, activity benchmark |
| `src/lib/portfolio.ts` | Builds the per-app summary every screen uses |
| `src/lib/data.ts` | Request-time loaders |
| `src/app/` | Screens: Pulse, Explore, Applications, App detail / Pulse 360 / History, Technology, Integrations, People, Import, Data sources |

## How apps are scored

The score is the average of the factors that have data. An app needs an assessment and at least 3 factors to get a score.

- **Tech currency**: average over the parts of the stack with vendor dates. Each part scores 100 fully supported, 40 security fixes only, 25 ends within 12 months, 0 ended. A support end date is the last supported day.
- **Security**: 100 minus penalties for a failed policy (a conditional pass is not penalised), very high/high findings, critical dependency alerts and exposed secrets.
- **Activity**: commits in 90 days against a benchmark of 120, while a repository is linked. Only for apps in active development (skipped for planned, maintenance, retiring and retired).
- **Staffing**: penalties for a single developer, open positions, no architect, and an overloaded lead developer. Left out when no people are recorded yet (flagged as "No people recorded").
- **Knowledge**: the assessment's 0–100 score.

Bands: Good ≥ 70, Watch 50–69, Critical < 50.

## Secrets

Data source tokens are never stored in the database. Each source stores only the *name* of the environment variable holding its token (for example `GITHUB_TOKEN`).

## Not built yet

- Spreadsheet import (the Import page explains the flow and offers a CSV template)
- Live connectors (GitHub, Jenkins, Veracode, endoflife.date): the sample data stands in for them
- Editing apps, people and notes in the UI
