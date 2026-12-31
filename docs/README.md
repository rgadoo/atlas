# Atlas · App portfolio

One place to find out about any application you look after: who owns it, what it runs on, what it connects to and what has been written about it. Ask your own questions, save them, and take the answers away as a spreadsheet or a printed report.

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

## Editing

Anyone who can open Atlas can look around. Changing anything needs the editing key. There are no accounts: press **Turn on editing** at the top of any page, type the key, and that browser can edit for 12 hours. The key is asked for over the page you are on, so you never leave it.

1. Pick a key, at least 4 characters. If Atlas is ever reachable from other machines, use a long random one: `openssl rand -base64 24`.
2. Put it in the `.env` file next to `docker-compose.yml`: `ATLAS_ADMIN_KEY=…`
3. Restart: `docker compose up -d app`

Changing the key locks everyone out until they get the new one. Without a key nothing can be changed. Ten wrong keys pause it for 15 minutes. Atlas counts every browser together, because any browser can claim to be another; behind a proxy that sets `X-Forwarded-For`, set `ATLAS_TRUST_PROXY=true` to count each address apart (ten each, fifty in all). The key must then be at least 16 characters.

If two people edit the same thing at once, the second save is stopped with a message instead of undoing the first.

While editing is on, **everything is changed on the page that shows it**:

- **An application**: click a value, or the pencil beside it, and its box opens right there with its own Save and Cancel. That goes for every value on every tab: name, code, area, tier, description, each tracked fact, who is in each role, technology, links, integrations, documents, notes and the readiness checklist. The header and tabs never go away, and moving between tabs keeps what you had half typed. Enter saves, Tab moves to the next value, Escape closes an untouched box. *Edit all* and *Fill in all* open a whole panel at once. A person or technology Atlas doesn't know yet can be added in the same box. *Archive* is at the bottom of Overview; archived ones wait at the bottom of the Applications page.
- **A person, a technology or an integration**: open it from its list and press Edit. Open positions can be renamed, **marked filled** or closed.
- **Settings** holds what applies everywhere: business areas, fields and wording.

Something still in use can't be removed: a person on an app, a technology on a stack, an area with apps. The form says what to change first.

Atlas asks before a link or a reload throws away something you typed and did not save. Every save is listed under **Health and history** on the application, with **Undo** beside it: details, people, technology, links, integrations, documents, reviews, checklist answers and notes. Undo puts back what that save changed and leaves alone anything edited again since.

## Add data

**Add data** in the menu asks how you have it:

- **In a spreadsheet**: upload it, or copy the cells in Excel and paste them. Atlas works out which of three kinds it is:
  - **A list of applications**, one row each. See *Load your inventory* below.
  - **A staff list**, one row per person with a phone number or email. It fills in people Atlas already knows and never replaces a number that is there. Anybody who is on no application is left out.
  - **A holiday or weekend sheet**, one row per person and a yes or no for each date. Every tab is read. Atlas keeps only working or not working, never the reason. A newer copy replaces the days it covers.
- **In your head, or on a call**: *Type it in* lists every fact and how many apps are missing it. Pick one and answer it for all apps in one list. Copying a column from a spreadsheet and pasting it into the first box fills the boxes below.
- **In notes or a document**: paste the text or upload files.

Below that is **where the data came from**. Every spreadsheet becomes a source by itself. You can add any other kind (another system, a person, a wiki page), with who to ask and how often to refresh it; Atlas says when that time has passed. Upload a newer copy from there and Atlas remembers what each column meant in that sheet.

*Worth filling next* on the same page names the gaps that keep people from getting an answer, and the quickest way to fill each.

## Who do I call?

Pick one or several applications, or paste the message that names them, and choose a day. You get one line each: who to call, their number and who to try next, ready to copy or print. When a holiday sheet covers the day, people who are off are skipped; when none does, the page says so and lists the usual contacts. The order is support, technology owner, developers, then the business owner.

## Find and report

**Find and report** answers any question about the applications.

- **Filter** on any fact: is, is not, contains, at least, at most, known, not known. Each choice shows how many apps it would leave.
- **Choose the columns**, sort by any of them, and **group** by one to get a count per group.
- **Take it away**: *Download for Excel* gives a .csv with the same rows and columns; *Print or PDF* prints a clean report with its date.
- **Failing builds, few tests, security alerts and what needs attention** can be asked about like any other fact.
- **Share it**: the page's address holds the whole question.
- **Save it** (while editing is on). A saved question can be shown on the home page with how many apps match right now, which is how you follow something down to zero.

"Not known" is always its own answer. "MFA is not Yes" includes apps where nobody has said, so a gap never looks like a pass. If a question uses a field that has since gone, the page says which part was left out.

## Add a fact without code

When a new question comes up about every app, add a **field** and not a spreadsheet:

- **Settings → Fields → Add a field**: text, yes/no, pick one from a list, number, date or web link.
- **Or import the spreadsheet.** For a column Atlas has no place for, Atlas keeps it as a new field unless you say otherwise, and works out the kind of answer.

The field then works everywhere: on each app's page, in filters, columns and grouping, in search, in downloads and in later imports. Every answer shows where it came from and its date, and changes are kept in the app's history. If one answer is spelled two ways, combine them on the field's page.

## Documents

**Documents** holds notes, decisions and written evaluations, about one app or the whole portfolio. Paste text, or drop in Markdown files or a whole folder. Atlas matches each file to an app by its name, title or folder, and you check the matches before saving.

Uploaded files start as **drafts** until someone marks them confirmed. Adding the same file again replaces it and keeps the earlier version. Links between uploaded files work. HTML inside a file is shown as text and never run, and pictures aren't loaded.

Anyone who can open Atlas can read every document and field, so don't put passwords in them.

## Filters on the other pages

People, Applications, Technology and Integrations, have a row of filters (business area, app, role, team, lifecycle, support status, method and so on). A choice applies at once and is kept in the address, so a filtered page can be bookmarked or shared. **Clear filters** resets them.

Applications can be searched by name, person or technology and downloaded as shown; **Who looks after what** opens the same business area as a list of owners, support and backups. An application's **Technology and connections** tab starts with what it exchanges data with and what is affected if it goes down. The Overview links straight to that list.

## Who to contact

Every application opens with **Who to contact**: the business owner, technology owner, support and custodian, each with a main person and a backup, and a line saying who to call if it breaks and who to call if they are away. Phone numbers and emails belong to the person, so they are typed once and show everywhere. The same people are columns in **Find and report**, where ready-made questions such as *Who looks after what*, *Phone list* and *Most critical applications with no backup to call* start from them.

## Wording

**Settings → Wording** renames the words Atlas uses for its main things: the site name and tagline, Application(s), Business area(s), People, Technology, Integrations and each role (Business owner, Technology owner, Support and so on). Menus, page titles, table headers and labels follow; longer help sentences keep the default wording. The words are stored in the database, so the code stays generic. Leave a box empty to use the default.

## Load your inventory

Open **Add data → In a spreadsheet**, drop in the file (.xlsx or .csv, up to 5 MB) or paste its rows, and follow the review. Nothing changes until you press Apply, and then everything is written in one transaction.

- **Any layout.** Atlas finds the header row (title rows above it are fine), picks the sheet with the most data, and guesses what each column holds from its header ("App Owner", "Dev Team - Headcount", "Tech stack and hosting notes" and so on). Fix any guess once; the next copy of that sheet remembers it.
- **Messy cells.** "Billing Hub (BHB)" or "BHB - Billing Hub" gives the name and code. Several people per cell are split on commas, semicolons, slashes or new lines; `*` marks the main person or lead; "TBD", "Vacant" or "Developer (Open)" become open positions; "NA" means nobody in that role; a blank cell leaves Atlas as it is.
- **From a system catalog.** Columns such as "Primary System Owner", "Secondary System Owner", "Technical Owner", "Custodian" and "Support backup" fill the main person and the backup; a sheet with only the main column leaves the backup as it is. An email or phone column goes to the person named beside it, and never replaces one they already have. A **Catalog ID** column finds the same application on every load, even after it is renamed. A **Parent System** column links a system to the one it is part of.
- **Questions, once.** A name that looks like someone already known ("Sam Ortis" next to "Sam Ortiz", "R. Kapoor" next to "Riya Kapoor") is asked about, and the answer is kept as another spelling. Technology Atlas doesn't know can be kept as text only, added, or marked as another spelling of a known one.
- **Rows you are unsure about.** A name close to an app or area Atlas already has, or two rows for one app that disagree, is asked about before anything is saved. Any row can be left out, and total or heading rows are skipped.
- **Nothing replaced unseen.** The review shows the old and the new text, what is blank in the file but filled in Atlas, answers that can't be saved and what is assumed for a new app. Where the file and Atlas differ, use the file's values or keep Atlas's, for the whole file or row by row. The warnings stay on the import's page after it is applied.
- **Dates.** One date that can only be read one way (31/12/2023) settles a whole column. When none does, the review asks whether the month or the day comes first.
- **Columns with no place** become new fields (see above); set any of them to be ignored instead. For a yes/no or pick-one field, an answer that doesn't fit is pointed out and left alone.
- **Re-import any time.** Apps are matched by catalog ID, then by code, then by name. Only columns in the file change anything, and apps missing from the file are listed but never deleted. A newer copy is recognized by its name ("tracker v2", "tracker 2026-12-01"), and apps that were in the last copy but not in this one are pointed out. People and technologies a row no longer mentions are kept unless you choose to remove them.
- **Undo.** Each import is kept with what it changed. *Undo this import* on its page puts everything back, except what was changed again later. Files can be undone in any order.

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
docker compose run --rm tools npm run typecheck && docker compose run --rm tools npm run lint
docker compose run --rm tools npm run db:seed   # reload the sample (refuses if real data is present)
docker compose run --rm tools npx prisma migrate dev --name <change>   # schema change
```

The first `tools` or `dev` run installs the locked packages into a Docker volume, which takes a minute.

The tests that save things need a scratch database, whose name must contain "edge". Without one they are skipped:

```bash
docker compose exec -T db psql -U atlas -c "CREATE DATABASE atlas_edge"
docker compose run --rm -e DATABASE_URL=postgresql://atlas:atlas@db:5432/atlas_edge tools npx prisma migrate deploy
docker compose run --rm -e EDGE_DATABASE_URL=postgresql://atlas:atlas@db:5432/atlas_edge tools npm run test:coverage
```

GitHub runs all of this on every push and pull request (`.github/workflows/checks.yml`), plus a check for packages with known security problems. `src/app/actions.locked.test.ts` opens every save action by itself and fails if one works while editing is off, so a new one is covered from the start.

To check every screen against sparse, messy data (no stack, no people, odd dates, mixed-case codes), load `scripts/edge-fixture.ts` into a scratch database; the comment at its top has the commands.

### Updating a copy that runs without Docker

Stop Atlas, back up its database, then `git pull`, `npm run sync` and `npm start`. [updating.md](updating.md) has each step, how to check it worked and how to go back. [CHANGELOG.md](../CHANGELOG.md) says what each version changes.

### Without Docker, for development

With Node 24 locally: `npm install`, `npx prisma generate`, `npm run dev` (uses `DATABASE_URL` from `.env`, see `.env.example`).

## Where things are

| Path | What |
| --- | --- |
| `prisma/schema.prisma` | Data model (25 tables) |
| `prisma/seed.ts` | Fictional sample portfolio |
| `prisma/catalog.ts` | Reference technologies (support dates) and data sources, loaded on start |
| `src/lib/facts/fields.ts` | **The list of facts.** One entry here and a fact can be filtered, shown, grouped, searched and downloaded |
| `src/lib/facts/query.ts` | Questions: filtering, grouping, sorting, web addresses and the download |
| `src/lib/contacts.ts` | Who is the main person, who is the backup and who to call first; every screen and report uses it |
| `src/lib/documents.ts` | Matching uploaded files to apps |
| `src/lib/forms/` | What the forms save, and how what was typed is checked |
| `src/app/call/`, `src/lib/cover.ts` | Who to call, on a given day |
| `src/lib/import/people.ts` | Staff lists and holiday sheets |
| `src/lib/import/` | Spreadsheet import: reading files, guessing columns, the review plan, applying it |
| `src/lib/scoring/` | Scoring rules (pure functions + tests) |
| `src/lib/settings.ts` | Thresholds: bands, cliff window, activity benchmark |
| `src/lib/portfolio.ts` | Builds the per-app summary every screen uses |
| `src/lib/data.ts` | Request-time loaders |
| `src/app/` | Screens: Pulse, Find and report, Who do I call?, Documents, Explore, Applications (Overview, People, Technology and connections, Health and history), Technology, Integrations, People, Add data, Settings |

## How apps are scored

The score is the average of the factors that have data. While the latest build, security scan or a library alert is failing, it is held at 69, just under "good". An app needs an assessment and at least 3 factors to get a score.

- **Tech currency**: average over the parts of the stack with vendor dates. Each part scores 100 fully supported, 40 security fixes only, 25 ends within 12 months, 0 ended. A support end date is the last supported day.
- **Security**: 100 minus penalties for a failed policy (a conditional pass is not penalised), very high/high findings, critical dependency alerts and exposed secrets.
- **Activity**: commits in 90 days against a benchmark of 120, while a repository is linked. Only for apps in active development (skipped for planned, maintenance, retiring and retired).
- **Staffing**: penalties for a single developer, open positions, no architect, and an overloaded lead developer. Left out when no people are recorded yet (flagged as "No people recorded").
- **Knowledge**: the assessment's 0–100 score.

Bands: Good ≥ 70, Watch 50–69, Critical < 50.

## Change log

Every change to an app's details is recorded field by field: what it was, what it became, when, and what made it ("Spreadsheet: inventory.xlsx", "Screen edit"). An app's **Health and history** tab shows it. Imports, typed answers, the forms and confirming a suggested link all record changes the same way (`src/lib/changes.ts`). Renaming a person, technology or business area is recorded on each app that shows it. Changes made before the log existed aren't in it.

## Keeping real data out of the repo

Inventory spreadsheets (`*.xlsx`, `*.xls`, `*.csv`) are git-ignored and left out of Docker builds, so a file saved in this folder can't be committed or baked into an image by accident. Imported data lives only in the Postgres volume.

## Secrets

Data source tokens are never stored in the database. Each source stores only the *name* of the environment variable holding its token (for example `GITHUB_TOKEN`).
The editing key lives only in `.env` (git-ignored). The browser keeps a signed cookie, not the key.

## Not built yet

- Live connectors (GitHub, Jenkins, Veracode, endoflife.date): the sample data stands in for them
- What is planned next: [requirements.md](requirements.md)
