# Atlas: from prototype to working product

What Atlas is for, how it is designed, what works today and what comes next. Last updated 30 December 2026.

Every app and person named here is made up. Real inventories, reports and names never go in this repository.

## The problem

An IT group looks after dozens of applications. Each has its own technology, team, manager and way of working, and nobody can see the whole picture. So every time something happens, someone starts a spreadsheet:

- A security incident: which apps lack two-step sign-in (MFA), and who owns them?
- A holiday week: who is working, and who picks up if an app goes down?
- A code review: what is in all these repositories, and which app does each one belong to?

Each spreadsheet spells the same apps and people its own way, answers one question once, and goes stale. The next event starts another.

**Atlas is a visibility tool: anyone who wants to know the state of the applications gets the answer there.** That means asking, filtering and taking the answer away as a report. Tracking something to completion is one use of that, not the purpose.

Nobody can say today what next month's question will be. So a new question has to be a new column, added in a minute by someone who doesn't write code.

## What others have learned

This problem is common, and so is failing to fix it.

| What was found | What it means for Atlas |
| --- | --- |
| In [a review of 24 large public organizations](https://www.gao.gov/products/GAO-16-511), only 4 had a complete list of their applications. The test was simple: cover every kind of system and every part of the organization; record name, description, owner and purpose; update it regularly | A short, complete, current list beats a long, patchy one |
| [Another audit](https://sao.wa.gov/reports-data/audit-reports/controls-manage-outdated-computer-applications) found lists incomplete and inaccurate because of too few staff, competing priorities and lack of oversight | Upkeep has to take minutes, and someone has to be responsible for it |
| People who run software catalogs named [clear ownership](https://contribute.cncf.io/techdocs/analyses/2023/backstage/insights-summary) as the top benefit. They also said culture is a harder barrier than technology, and that adoption needs a champion | Name an owner for every app, and a keeper for Atlas itself |
| Guidance for one widely used catalog warns about [stale information](https://backstage.io/docs/golden-path/adoption/operate-after-launch): people need to see how fresh a page is and have a way to correct it | Show when each app was last confirmed, and by whom |
| [Recovery planning guidance](https://nvlpubs.nist.gov/nistpubs/legacy/sp/nistspecialpublication800-34r1.pdf) says contact lists need checking more often than the rest of a plan, and a copy kept somewhere else | Check contacts more often, and make them printable for the day the network is down |
| Testing problems often come from [too few or poor test environments and unclear responsibilities](https://www.sei.cmu.edu/blog/common-testing-problems-pitfalls-to-prevent-and-mitigate) | Record each app's environments and who looks after them |

| People want answers but stall when faced with an empty report builder. [One company](https://observablehq.com/blog/the-failure-of-self-serve-analytics) saw 5 of 100 intended users stay active | Start from ready-made questions that can be changed, never from a blank page |
| [Usability research on filters](https://www.nngroup.com/articles/applying-filters/) and [tables](https://www.nngroup.com/articles/data-tables/): show how many results each choice gives, keep the header and first column in view, make columns easy to change | How Find and report works |
| [NetBox](https://netboxlabs.com/docs/netbox/en/stable/customization/custom-fields/), an established inventory tool, lets an admin add typed fields that appear everywhere by themselves. Its [saved filters](https://netboxlabs.com/docs/netbox/models/extras/savedfilter/) keep only the filter | Atlas does the same with fields, and also saves the columns, sorting and grouping |

The main risk is not a missing feature. It is that the data goes stale and people stop trusting it.

## How it is designed

Three ideas carry everything else.

1. **One list of facts.** Every fact about an app, built in or added later, is described once: its name, its heading and its kind of answer. Filters, columns, grouping, search, downloads and saved questions all read that list. None of them knows about any particular fact.
2. **New facts without code.** An admin adds a field on a form, or keeps a column from an imported spreadsheet as one. It works everywhere at once. Each answer keeps where it came from and its date.
3. **A question is something you can keep.** Filters, columns, grouping and sorting live in the page's address, so any answer can be bookmarked, sent, saved, downloaded or printed. A saved question can sit on the home page with its live count.

| When this turns up | What to do | Code needed |
| --- | --- | --- |
| A new question about every app | Add a field, or import the sheet that asks it | None |
| A new report | Filter, group, save | None |
| Written analysis or notes | Drop the files into Documents | None |
| A different name for something | Settings → Wording | None |
| A fact worked out from data Atlas holds | One entry in the list of facts | A few lines |
| A new kind of thing, such as environments or on-call days | A new table and screen. Its facts then join the same list | Yes |

The last row is deliberate. Fields hold one answer per app. Things with several rows and dates of their own, such as who is on call on which day, need a proper home and shouldn't be squeezed into a field.

## Rules for every feature

1. **Everything has an owner and a date.** Each app shows who keeps it correct and when it was last confirmed.
2. **Never ask twice.** If a fact exists in a file or another tool, import it or link to it. Show where each value came from.
3. **Not known is an answer.** A blank is never shown as a pass or a failure.
4. **Everyone gets more than they give.** Nobody is asked to fill in something that only helps someone else.
5. **Describe cover, not people.** Atlas shows where an app depends on one person. It never ranks or measures anyone. The People page's "most apps first" order and red bars change to match.
6. **Plain words first.** The top of every app page makes sense to someone who has never written code.
7. **Usable by everyone.** New screens work with a keyboard and a screen reader, and never rely on colour alone.

## Who it helps

| Who | What they need to know | What Atlas shows them | What they keep up to date |
| --- | --- | --- | --- |
| **Director** | Where are we exposed, is it getting better, and what needs my decision? | One-page summary: objectives met over time, overdue work, exceptions about to expire, apps that depend on one person | Decisions and exceptions they approve |
| **Manager** | What is my group responsible for, what is overdue, and who covers next week? | Their apps, action items, on-call and days without cover | Owners, on-call, confirming their apps |
| **Product manager** | Who decides, what is changing, and what else does it affect? | Owners, planned changes, connected apps, who is available in release week | Purpose, planned changes, decisions |
| **Developer** | Where is the code, how does it run, and who do I ask? | Repositories, environments, connections, documents, people | Repositories and technical notes |
| **Tester** | Where do I test, with what data, and what changed? | Environments and their owners, sensitive-data warnings, scan and coverage status, recent changes | Environments and test coverage |
| **Support or on-call** | It's broken. Who do I call and what do I try? | Contact now, backup, vendor, runbook, connected apps | Runbook link, support notes |
| **Security or auditor** | Which apps don't meet the rule, who is fixing it, and can you prove it? | Saved questions, exceptions with reasons, history, export | The rules, and exceptions they review |
| **Client** (the people who use the app) | What is this for, who do I contact, and is anything planned? | A plain page with only that | Nothing; they can point out a mistake |
| **New starter** | What do we have, and who is who? | Search, app pages, people, Library | Their own profile |

The test: each of them can answer their question in under a minute, without asking a colleague.

**Clients come last on purpose.** Their page is easy to build from the same facts, but it needs sign-in or a separate address first. It shows only fields marked safe to share, never security findings, staff availability or internal notes.

## What works today

| Area | Today | Gap |
| --- | --- | --- |
| **Find and report** | Filter, group, sort and choose columns on any fact; save, share, download, print | One list of applications; no charts over time |
| **New facts** | Typed fields from a form or a spreadsheet, with source, date and history | One answer per app and field; no "pick several" |
| **Documents** | Notes, decisions and evaluations per app or for everything; drafts, versions, search inside text | No link to a single repository |
| Add data | Any sheet with one row per app, uploaded or pasted; one fact typed for every app; a list of sources that says when each is due a refresh; shows every import change first; asks about uncertain names | Holiday sheets and repository tables aren't understood; cell comments aren't read; a row naming several tools makes one app |
| Applications | List, filters, a page per app, edit forms | No support contact, other names, or "last confirmed" for the built-in facts |
| People | Cards showing who works on what | No page per person, no manager, no "about me" |
| Repositories | One repository shown per app | Real apps have several |
| Environments | None, beyond an added field | Testers and developers need several per app |
| Technology | A timeline of vendor support dates | Little use when the inventory doesn't record versions |
| Change history | Every change to an app, field by field | Says "Screen edit", never who |
| Health score | Average of five factors | Needs an assessment, so real data never gets a score |
| Live connections (GitHub, Jenkins, Veracode) | Screens and data model ready | Not built |
| Access | One shared editing key, this computer only | No individual sign-in |

## Release 1: one trusted list

**Goal: retire the security spreadsheet.** Useful even if nothing else is ever built.

### App basics, confirmed

Every app has a short set of facts that must be complete before anything fancier matters:

- name, other names, and one plain sentence: what it is for and who uses it
- business area, lifecycle, and how critical it is
- business owner and technical owner
- main and backup support contact

Each app shows how complete these are, and **when they were last confirmed and by whom**. "Still correct" is one click. An app goes back on its owner's list after six months, and its contacts after three. Until sign-in exists, an admin records "confirmed with" a named person. Every page says who to tell about a mistake.

### Following something to completion

The questions themselves work today: import the sheet, keep its columns, save "apps without MFA" and pin it to the home page. This adds what a sheet's "Notes" and "Action items" columns try to do.

- **Objectives**: rules Atlas checks, such as "apps with sensitive data must require MFA for users". Each app shows **met**, **not met**, **exception**, **not known** or **doesn't apply**.
- **Action items**: what, who and by when.
- **Exceptions**: some gaps are accepted for now, such as an old desktop app due for replacement next year. An exception needs a reason, the person who approved it and an end date. When it expires, the app goes back to "not met".
- **Progress**: Atlas keeps the counts over time, so "are we getting better?" has an answer.
- **Restricted** fields are visible only to people allowed to see them. A list of weak spots is sensitive.

Two suggested sets of fields, so each group doesn't have to invent its own:

**Sign-in and sensitive data**

| Column | Answers |
| --- | --- |
| How administrators sign in | Pick one |
| MFA for administrators | Yes, no, not applicable |
| How users sign in | Pick one |
| MFA for users | In the app, only through the network or desktop, no, not applicable |
| Vendor has administrator access | Yes, no, vendor-hosted (SaaS) |
| MFA for vendors | Yes, no, not applicable |
| Kinds of sensitive data | Pick several |
| Where it is held | Pick several: production, and each test environment |
| Clean-up due | Date |

Its objectives: apps with sensitive data require MFA for users and administrators; vendors with administrator access use MFA; everyone with privileged access uses MFA; test environments hold no sensitive data.

"Only through the network" is a separate answer on purpose. An app with its own password behind an MFA-protected VPN is not the same as an app that requires MFA, and a plain yes/no hides that.

**Security scans and test coverage**

| Column | Answers |
| --- | --- |
| Code scan (SAST) | Automated, by hand, none |
| Last code scan | Date |
| Running-app scan (DAST) | Automated, by hand, none, not applicable |
| Last running-app scan | Date |
| Where the results are | Link |
| Test coverage | Percent |

These start as typed or imported values. When a scanner is connected later, it fills the same columns.

Later questions, such as contracts and cost, recovery times or accessibility, are more fields and need no code.

### The one-page summary

Downloads and printed reports work today for any question. Still to come is a **one-page summary** for a director's meeting that puts several saved questions together: objectives, trend, overdue items, exceptions ending soon and decisions needed.

### Who changed what

- Every change records a person as well as a time, including changes to people, fields, documents and links. Today only an app's main details are recorded.
- A **Changes** page shows everything across Atlas, filtered by person, app and date.
- **Before sign-in exists**, turning on editing also asks for your name. That name is a claim and not proof, and the history says so.

A name that wasn't recorded can't be added later, so this is among the first things to build.

**Release 1 is done when** a security spreadsheet with one row per app loads, each objective shows its count, "not met" lists every app with its owner and due date, and the group stops updating the original file.

## Release 2: the whole app in one place

**Goal: retire the holiday coverage sheet and the separate analysis pages.**

### Repositories and documents

**Many repositories per app.** An app lists all its repositories, each with activity, language, build system, where it deploys, scanners, owners and known gaps. A repository can belong to several apps, or to none yet; those wait in a "not matched" list. The [repo inventory kit](https://github.com/rgadoo/repo-inventory-kit) already produces this as one table (`repo-matrix.csv`), so Atlas imports that file and needs no GitHub access of its own yet.

**Documents** work today. Still to come: matching a file to one repository, and naming who confirmed it.

### Environments

Each app lists where it runs: production, test, training and so on. For each one: its address, who looks after it, how to get access, whether it holds sensitive data, and any known limits ("payments are switched off here"). **Never a password.** Atlas says who grants access or where the login is kept.

### People, support and cover

**A page for each person**: job title, team, manager, contact details, a short "about me", and every app they work on with their role. The manager field also gives the reporting lines, up to director.

**Support, on-call and availability** are three different facts that most groups keep in three places:

- **Support**: main and backup contact, hours, vendor contact, runbook link, and how long the app can be down before it really hurts.
- **On-call**: who is first and second for a stretch of dates, and which apps they cover.
- **Availability**: who is working on which day, imported from a coverage sheet with a column per date. Atlas records only working or not working, never the reason.

Together they answer what no single sheet can: **"on this day, which apps have nobody available?"** An app with no people recorded shows as "not known", not as uncovered.

A **contact sheet** prints or saves as a file, for the day the network, or Atlas itself, is what broke.

### Planned changes, decisions and connections

- **Planned changes**: dated entries such as a release, a replacement or a retirement, on the app's page and in one list for the group.
- **Decisions and notes**: a simple form. The screens exist, but nothing can be entered today.
- **What else is affected**: the connected apps and their contacts, from the integrations Atlas already records.

Atlas is not a project management tool. It holds the date and a link to where the work is tracked.

### Links

A **Links** page for shared folders, team sites, forms, dashboards and policies, searchable, each with a line on what it is for. Each app has its own list as well. Atlas stores the link and not a copy of the file.

### Technology: change what the page is for

The page is built around support end dates. Those need exact versions, and most inventories say "SQL Server", not which one. With that data the page has little to show. It should first answer **"what do we run, and who knows it?"**: each technology, the apps using it, the people who work on them, and which apps have no version recorded.

Support dates stay as a second view for apps with a known version. They are worth keeping: [audit guidance](https://sao.wa.gov/sites/default/files/2023-09/Managing_Outdated_IT_Applications_booklet.pdf) lists "running on an unsupported version" among the facts an inventory should hold. The home page shows "out of support" figures only once at least half the apps have versions. Nothing is deleted.

### Home page

Home opens with what needs action: overdue items, objectives not met, days without cover, and apps due to be confirmed. The health score stays hidden, as it already does without assessments. Objectives and due dates are easier to act on than an average.

**Release 2 is done when** a folder of analysis files loads in one go, an app with nineteen repositories shows them all next to its summary, picking a date lists the apps with nobody available, and no staff list creates a duplicate person without asking first.

## Release 3: everyone

**Goal: people keep their own information correct.** This needs a shared server and the organization's approval.

Atlas runs on one computer today and answers only that computer. That is enough to load data and prove its value. It is not enough for owners to confirm their own apps or for clients to look anything up.

- **Sign-in** with the organization's existing accounts through a standard method (OpenID Connect or SAML). Atlas never stores passwords.
- **Access levels**: client (shared fields only), viewer, editor (own profile, plus the apps they are on) and admin. Restricted data is hidden in search and exports too.
- **My page**: my apps, my action items, what I need to confirm, and when I'm on call. This is what people come back for.
- **Reminders** by email or chat, once a week at most, only for things that are due.
- **Report a mistake** on every page, sent to its owner.
- **Client pages** with the plain facts only.
- **Requests**: suggest and vote on improvements to Atlas. They stay inside that installation, because they may mention real systems. An admin can reword one and open it as an issue in the public project; nothing is sent automatically.
- **Phone layout**, because on-call questions rarely happen at a desk.

**Do not put Atlas on a shared server with real security data before sign-in exists.** Today, anyone who can open it can read everything.

## Import: understand more than one kind of sheet

The import reads any sheet with one row per app. Other shapes still need work:

| Sheet | What happens today | What should happen |
| --- | --- | --- |
| Security tracker | Works. Columns become fields, and "Uma" on its own is asked about: is this Uma Patel? | Read cell comments, which often hold the real explanation |
| Holiday coverage | Every **person** is proposed as a new **app** | Recognise people and dates, and load availability |
| Repository table | Stops, because there is no app column | Load repositories, then match them to apps |
| Several repositories in one cell | Saved as one broken link | One link each |

Also needed:

- The first question is **what is this sheet about**: apps, people, availability, or repositories. Atlas suggests an answer.
- Text after the name, such as "Funds Tracker (FT) - new project, not in production yet", must not make a second app. Atlas should offer to set its lifecycle to Planned.
- A row that names several tools is offered as several apps.
- Apps get **other names**, as people and technologies already have, so each sheet's spelling is learned once.
- A sheet about one thing never changes another. Loading a security sheet doesn't change managers unless someone ticks that box.

Nothing is saved until the review is applied, so trying a file is safe.

## Existing installations keep working

Someone already runs Atlas with real data. Every release has to respect that:

1. **Only add.** New tables and new optional columns. Nothing existing is renamed, removed or given a new meaning in this version.
2. **Upgrading is the same two commands every time.** Database changes apply themselves on start.
3. **Every release is tested as an upgrade**: load a database from the previous version, upgrade it, and check that every app, person, link and change is still there.
4. **Old addresses and past imports still work.**
5. **New sections start empty** and stay out of the way until they have data.

Back up first. This writes one file next to the project folder, not inside it:

```bash
docker compose exec -T db pg_dump -U atlas -d atlas -Fc -f /tmp/atlas.dump
docker compose cp db:/tmp/atlas.dump ../atlas-backup.dump
```

Then upgrade:

```bash
git pull
docker compose up -d --build app
```

Never run `docker compose down -v` or `prisma migrate reset` on an installation with real data. Both delete the database.

## Ready to be an open project

- **A licence.** The repository is public but has none, so nobody else may legally reuse or change it.
- **Protection against leaks.** Spreadsheets are already ignored by Git, but Markdown and HTML reports and database backups are not. Add an ignored `private/` folder, and a check that blocks report files elsewhere.
- **A contributing guide**, issue templates that warn against pasting real data (into the project or into an AI tool the organization hasn't approved), and a private way to report security problems.
- **Automatic checks** on every proposed change: tests, including the database ones that are skipped by default today, and the upgrade test.
- **Easy to build on with an AI assistant.** One purpose of Atlas is to help people learn to build software this way, including people who aren't developers. That needs a guide the assistant reads first, made-up sample data that loads by itself, and starter tasks in plain words that each say how to tell they work. Tests and a person's review come before anything is merged.
- **A Start here page** inside Atlas: pick your role and go to what helps you, then how to suggest or build an improvement.
- **Useful before fancy.** A change is welcome when it answers someone's question. Looks alone aren't a reason to add a screen.
- **Neutral wording.** Organizations rename labels under Settings → Wording; the code stays generic.

## Order of work

Each step is useful alone and safe to install over the one before.

| Release | Step | Why here |
| --- | --- | --- |
| **Done** | Find and report, saved questions, downloads and printing; fields without code; import of any sheet with one row per app; documents | Useful to everyone from the first day |
| **1** | Safe base: backup and upgrade test, leak protection, licence, a name on every change | Protects the data already loaded |
| **1** | Import: sheet types, cell comments, other names for apps | Every later step loads data through it |
| **1** | App basics with confirmation dates | Answers are only as good as the facts behind them |
| **1** | Objectives, exceptions and action items; one-page summary | Turns "what is wrong" into "who fixes it by when" |
| **1** | Start here page and the guide for contributors | Lets others help from the first release |
| **2** | People, support, on-call and availability | Builds on names already matched |
| **2** | Repositories and environments | Several per app, so they need their own tables |
| **2** | Planned changes, notes, links, Technology, home page | Rearranges what is there by then |
| **3** | Sign-in and access first, then everything else | Nothing in this release is safe without it |

**Releases 1 and 2 are the MVP** and run on one computer.

Prove it on one app first: fill in everything about a single well-known app, then sit down with one person from each role above and watch them look for their answer. Fix what gets in the way before filling in the rest.

## How we'll know it works

- **Spreadsheets retired.** The best measure: files people stopped updating because Atlas replaced them.
- **Basics complete** for every app, and **confirmed in the last six months** for nine in ten.
- **Objectives met** goes up, and overdue items go down.
- **People come back** without being reminded. Atlas counts visits in total, never per person.

If the confirmation figure falls, stop adding features and fix that first.

## Why not use an existing tool?

We compared open-source tools from their public pages in December 2026. We didn't install them, so check again before relying on this.

| Tool | Good at | Why it isn't enough here |
| --- | --- | --- |
| [Kadratis](https://github.com/kanap-hq/KANAP) | The closest: app records, owners, tasks, documents, and an import that shows changes first | No way found to add your own questions; availability is days per month, so it can't show who covers which day |
| [iTop](https://github.com/Combodo/iTop) | Mature help desk, change management and asset records | New questions need an XML extension; no day-by-day cover found |
| [Mercator](https://github.com/dbarzin/mercator) | Mapping systems and compliance | No action items or cover described |
| [Backstage](https://backstage.io/docs/features/software-catalog/) | Large developer teams | Built around files that developers keep in each repository; little for managers or clients |

Atlas is worth building for what these lack: turning any spreadsheet into facts anyone can question, and showing cover by day. If the group also needs tickets and change approval, use iTop or the existing help desk for that and link to it. Atlas shouldn't grow into one.

## Not in this version

- Live connections to GitHub, Jenkins or scanners. Imported files cover the need for now.
- Ticketing, paging, leave requests or project planning. Atlas shows who to call; it doesn't call them.
- Live system status. Atlas links to where status is shown.
- Passwords, or copies of files kept elsewhere.
- Automatic health scores, or any measure of how people perform.

## Decisions to make

Each has a suggested answer that the plan assumes until someone says otherwise.

| Question | Suggested answer |
| --- | --- |
| Who is Atlas's keeper, with time set aside for it? | One named person, plus a backup |
| Who approves an exception? | The app's business owner together with security |
| How often is an app confirmed? | Every six months; contacts every three |
| Is on-call set per app, per manager or for the whole group? | Per manager's group, with exceptions for single apps |
| After loading, which is correct: Atlas or the original spreadsheet? | Atlas. The spreadsheet is retired once its import is checked |
| Who may see security answers before sign-in exists? | Everyone who can open Atlas can, so keep it on one computer until then |
| Can everyone see everyone's availability? | Staff, yes: working or not working only. Clients, no |
| Who are the clients? | Staff in the business areas that use the apps. Members of the public are out of scope |
| Which licence? | Apache 2.0: free to use and change, with patent protection |
