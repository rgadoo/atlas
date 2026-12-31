# What changed

The newest version is first. To move a copy to it, follow [docs/updating.md](docs/updating.md).

## 0.2.0 (2026-12-30)

**Database changes: yes, three.** `npm run sync` makes them. They only add; nothing already stored changes. They are listed under [Database changes](#database-changes) below.

### New

- **Who to contact** on every application: business owner, technology owner, support and custodian, each with a backup, phone and email.
- **Code and build links** for every application in one list, ready to open.
- **Technology** starts with what is in use, for everything or one business area. Each technology names the developers who work with it.
- **How much we know** on Pulse: what is recorded, what is missing, and a link to each gap.
- **Edit where you read.** Click a value on an application's page to change it there.
- **Undo** for imports, and for each save, under an application's Health and history.
- **Staff lists and holiday sheets** can be loaded. They fill in phone numbers and who is working on which day, and never add people.
- **Who do I call?**, linked from People: who is working on a day, for one or several applications.
- **What is affected** when an application goes down, on its Technology and connections tab.
- **Catalog ID** and **Part of** (the larger system) on an application.
- Ready-made questions in Find and report, such as *Who looks after what* and *What each business area runs on*.

### Changed

- Pages about an application are now Overview, People, Technology and connections, and Health and history. Old addresses still work.
- Imports ask about names, areas and rows that are close to something already there, show what will be replaced, and can fill in only what is missing.
- Application cards show what it does, what it is built with and who to ask.

### Database changes

| File in `prisma/migrations` | What it adds |
| --- | --- |
| [`20261231090000_import_undo`](prisma/migrations/20261231090000_import_undo/migration.sql) | One column on `change_set`: what Undo needs. Imports made before this version can't be undone |
| [`20261231100000_contacts`](prisma/migrations/20261231100000_contacts/migration.sql) | Two roles (support, custodian), a phone on `person`, a catalog ID and a parent on `application` |
| [`20261231110000_work_days`](prisma/migrations/20261231110000_work_days/migration.sql) | One table, `work_day`: who is working on which day |

No new settings are needed in `.env`.

## 0.1.0 (2026-12-10)

The first version: applications, people, technology, integrations and documents, with spreadsheet import, Find and report, and a history of every change.
