# Atlas · App portfolio

A 360° view of an application portfolio: scores, support runway, people and staffing, integrations, and a per-app Pulse that pulls signals from GitHub, Jenkins, Veracode and Dependabot (with placeholders for ServiceNow, monitoring and more).

**All bundled data is fictional.** The seed creates made-up apps, people and sample signals.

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

## Load your inventory

Open **Import**, drop in the app spreadsheet (.xlsx or .csv, up to 5 MB) and follow the review. Nothing changes until you press Apply, and then everything is written in one transaction.

- **Any layout.** Atlas finds the header row (title rows above it are fine), picks the sheet with the most data, and guesses what each column holds from its header ("App Owner", "Dev Team - Headcount", "Tech stack and hosting notes" and so on). Fix any guess once; the next upload with the same headers remembers it.
- **Messy cells.** "Billing Hub (BHB)" or "BHB - Billing Hub" gives the name and code. Several people per cell are split on commas, semicolons, slashes or new lines; `*` marks the primary owner or lead; "TBD", "Vacant" or "Developer (Open)" become open positions; "NA" means nobody in that role; a blank cell leaves Atlas as it is.
- **Questions, once.** A name that looks like someone already known ("Sam Ortis" next to "Sam Ortiz", "R. Kapoor" next to "Riya Kapoor") is asked about, and the answer is kept as another spelling. Technology Atlas doesn't know can be kept as text only, added, or marked as another spelling of a known one.
- **Re-import any time.** Apps are matched by code, then by name. Only columns in the file change anything, apps missing from the file are listed but never deleted, and each import is kept with what it changed.

Atlas ships a reference list of common technologies with their vendor support dates (`prisma/catalog.ts`). It is added to the database on every start, adding only what is missing.

To move from the sample to real data on a machine that already ran the sample, add `SEED_SAMPLE_DATA=false` to `.env`, then:

```bash
docker compose run --rm tools npx prisma migrate reset --force
docker compose up -d --build app
```

Postgres is on `localhost:5433` (user/password/db `atlas`). Every port is bound to 127.0.0.1, so nothing is reachable from other machines. Atlas also answers only requests addressed to `localhost`, so a web page can't reach it through a look-alike domain (DNS rebinding); to serve it under another name, set `ATLAS_ALLOWED_HOSTS`. Change the password before using a shared database.

## Develop

Prisma 7 needs Node 20.19+, 22.12+ or 24+. If your machine has another version (Node 23 isn't supported), use the Docker tools below instead of a local install.

```bash
docker compose --profile dev up dev          # hot-reload dev server on http://localhost:3001
docker compose run --rm tools npm test       # unit tests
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
| `prisma/catalog.ts` | Reference technologies (support dates) and data sources, loaded on start |
| `src/lib/import/` | Spreadsheet import: reading files, guessing columns, the review plan, applying it |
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

## Keeping real data out of the repo

Inventory spreadsheets (`*.xlsx`, `*.xls`, `*.csv`) are git-ignored and left out of Docker builds, so a file saved in this folder can't be committed or baked into an image by accident. Imported data lives only in the Postgres volume.

## Secrets

Data source tokens are never stored in the database. Each source stores only the *name* of the environment variable holding its token (for example `GITHUB_TOKEN`).

## Not built yet

- Live connectors (GitHub, Jenkins, Veracode, endoflife.date): the sample data stands in for them
- Editing apps, people and notes in the UI
- Custom fields, per-field history and export/re-import. A design is parked for later; build it before any input screens, so screens and the import share one way of saving changes
