import { describe, expect, it } from "vitest";
import { guessColumns } from "./fields";
import { planImport, type ColumnMap, type Decisions, type Snapshot } from "./plan";

const snap: Snapshot = {
  apps: [
    {
      id: "app-bhb",
      code: "BHB",
      name: "Billing Hub",
      description: "Central billing",
      tier: 1,
      lifecycle: "active",
      areaId: "area-fin",
      archived: false,
      assignments: [
        { role: "developer", personId: "p-sam", positionTitle: null, positionOpen: false, isPrimary: true },
        { role: "developer", personId: "p-riya", positionTitle: null, positionOpen: false, isPrimary: false },
        { role: "developer", personId: null, positionTitle: "Developer", positionOpen: true, isPrimary: false },
      ],
      stack: ["t-net8", "t-sql19"],
      links: [{ kind: "repository", ref: "org/billing-hub" }],
      facts: {},
    },
    { id: "app-old", code: "OLD", name: "Old Reports", description: "", tier: 3, lifecycle: "retired", areaId: "area-fin", archived: true, assignments: [], stack: [], links: [], facts: {} },
    { id: "app-ivr", code: "IVR", name: "Phone Menu", description: "", tier: 2, lifecycle: "active", areaId: "area-fin", archived: false, assignments: [], stack: [], links: [], facts: {} },
  ],
  fields: [],
  areas: [{ id: "area-fin", name: "Finance", code: "FIN" }],
  people: [
    { id: "p-sam", fullName: "Sam Ortiz", aliases: [] },
    { id: "p-riya", fullName: "Riya Kapoor", aliases: ["R. Kapoor"] },
    { id: "p-uma", fullName: "Uma Patel", aliases: [] },
  ],
  techs: [
    { id: "t-net8", name: ".NET 8", category: "runtime", aliases: [] },
    { id: "t-net10", name: ".NET 10", category: "runtime", aliases: [] },
    { id: "t-sql19", name: "SQL Server 2019", category: "database", aliases: ["SQL 2019"] },
    { id: "t-aws", name: "AWS", category: "hosting", aliases: [] },
  ],
};

const HEADERS = ["Business Area", "Application Name", "Tier", "Dev Manager", "Developers", "Tech Stack", "Hosting", "Repository"];

/** Most tests read a sheet as the full list, so what it leaves out shows as a change. */
function plan(rows: string[][], given: Partial<Decisions> = {}, s: Snapshot = snap) {
  const decisions: Decisions = { people: {}, tech: {}, removals: "remove", ...given };
  const sheet = [["App inventory, December"], [], HEADERS, ...rows];
  const map: ColumnMap = { sheet: 0, headerRow: 2, columns: guessColumns(HEADERS), added: [] };
  return planImport(sheet, map, decisions, s);
}

describe("import plan", () => {
  it("asks for the app name column when none is chosen", () => {
    const p = planImport([["A", "B"], ["1", "2"]], { sheet: 0, headerRow: 0, columns: [null, null], added: [] }, { people: {}, tech: {} }, snap);
    expect(p.mappingIssues).toEqual(["Choose the column that holds the app name."]);
    expect(p.rows).toEqual([]);
  });

  it("re-importing what Atlas already holds changes nothing", () => {
    const p = plan([["Finance", "Billing Hub (BHB)", "1", "", "Sam Ortiz*, Riya Kapoor, Developer (Open)", ".NET 8, SQL Server 2019", "", "org/billing-hub"]]);
    expect(p.rows[0]).toMatchObject({ row: 4, status: "same", code: "BHB", changes: [] });
    expect(p.missing).toEqual([{ code: "IVR", name: "Phone Menu" }]);
  });

  it("treats the same repository written another way as no change", () => {
    const row = (repo: string) => [["Finance", "Billing Hub (BHB)", "1", "", "Sam Ortiz*, Riya Kapoor, Developer (Open)", ".NET 8, SQL Server 2019", "", repo]];
    for (const repo of ["https://github.com/org/billing-hub.git", "billing-hub", "github.com/org/billing-hub/"]) {
      const p = plan(row(repo));
      expect(p.rows[0], repo).toMatchObject({ status: "same", changes: [] });
      // The link already stored is kept as it is, not rewritten.
      expect(p.rows[0]!.write?.links.repository).toBe("org/billing-hub");
    }
  });

  it("stores a new github.com address as org/repo", () => {
    const p = plan([["Finance", "Phone Menu (IVR)", "2", "", "", "", "", "https://github.com/org/phone-menu"]]);
    expect(p.rows[0]!.changes).toContain("Repository: org/phone-menu");
    expect(p.rows[0]!.write?.links.repository).toBe("org/phone-menu");
  });

  it("lists every change to an existing app, matched by name when the sheet has no code", () => {
    const p = plan([["Finance", "billing hub", "Tier 2", "Uma Patel", "R. Kapoor*, TBD", ".NET 10, SQL 2019", "AWS", "org/billing-hub-v2"]]);
    expect(p.rows[0]!.status).toBe("update");
    expect(p.rows[0]!.changes).toEqual([
      "Name: Billing Hub → billing hub",
      "Tier: 1 → 2",
      "Technology owner: + Uma Patel",
      "Developers: − Sam Ortiz, lead: Riya Kapoor",
      "Stack: + .NET 10, + AWS, − .NET 8",
      "Repository: org/billing-hub → org/billing-hub-v2",
    ]);
    // TBD means a "Developer" opening; the existing one is reused, so it isn't listed as added twice.
    expect(p.rows[0]!.write!.roles.developer).toEqual([
      { person: { id: "p-riya" }, primary: true },
      { open: "Developer", primary: false },
    ]);
  });

  it("leaves a role alone when the cell is blank, and empties it for NA", () => {
    const blank = plan([["Finance", "Billing Hub (BHB)", "1", "", "", "", "", ""]]);
    expect(blank.rows[0]!.write!.roles.developer).toBeUndefined();
    const na = plan([["Finance", "Billing Hub (BHB)", "1", "", "N/A", "", "", ""]]);
    expect(na.rows[0]!.write!.roles.developer).toEqual([]);
    expect(na.rows[0]!.changes).toEqual(["Developers: − Sam Ortiz, − Riya Kapoor, − open position (developer)"]);
  });

  it("adds new apps, areas and people, making up a code when there is none", () => {
    const p = plan([["Customer Care", "Ticket Desk", "", "Nina Rossi", "Leo Park*", "Node 22", "", ""]]);
    expect(p.rows[0]).toMatchObject({ status: "new", code: "TDE", name: "Ticket Desk" });
    expect(p.rows[0]!.issues).toEqual([
      "No app code in the sheet, so Atlas made one up: TDE. Add a code column or write it in brackets after the name, e.g. “Ticket Desk (TDE)”.",
      "No tier.",
    ]);
    expect(p.newAreas).toEqual(["Customer Care"]);
    expect(p.newPeople.map((x) => x.fullName)).toEqual(["Nina Rossi", "Leo Park"]);
    expect(p.techQuestions).toMatchObject([{ key: "node22", text: "Node 22", answer: "new:runtime", suggestion: "runtime" }]);
  });

  it("asks who a first name on its own is, instead of adding a second person", () => {
    const p = plan([["Finance", "Billing Hub (BHB)", "", "Uma", "", "", "", ""]]);
    expect([p.blocking, p.peopleQuestions[0]!.options[0]]).toEqual([1, { value: "same:p-uma", label: "Same person as Uma Patel" }]);
  });

  it("asks once about a name that looks like someone already in Atlas, and uses the answer", () => {
    const rows = [
      ["Finance", "Billing Hub (BHB)", "1", "", "Sam Ortis*, Riya Kapoor, Developer (Open)", "", "", ""],
      ["Finance", "Phone Menu (IVR)", "2", "", "Sam Ortis", "", "", ""],
    ];
    const asked = plan(rows);
    expect(asked.blocking).toBe(1);
    expect(asked.peopleQuestions).toEqual([
      { key: "sam ortis", text: "Sam Ortis", rows: [4, 5], answer: null, options: [{ value: "same:p-sam", label: "Same person as Sam Ortiz" }, { value: "new", label: "A different person" }] },
    ]);

    const same = plan(rows, { people: { "sam ortis": "same:p-sam" }, tech: {} });
    expect(same.blocking).toBe(0);
    expect(same.rows[0]!.status).toBe("same");
    expect(same.personAliases).toEqual([{ personId: "p-sam", alias: "Sam Ortis" }]);
    expect(same.newPeople).toEqual([]);

    const other = plan(rows, { people: { "sam ortis": "new" }, tech: {} });
    expect(other.newPeople).toEqual([{ key: "sam ortis", fullName: "Sam Ortis" }]);
    expect(other.rows[0]!.changes).toEqual(["Developers: + Sam Ortis, − Sam Ortiz, lead: Sam Ortis"]);
  });

  it("asks about two spellings of a new name in the same file", () => {
    const rows = [
      ["Finance", "A App (AAA)", "1", "Nina Rossi", "", "", "", ""],
      ["Finance", "B App (BBB)", "1", "Nina Rossi", "", "", "", ""],
      ["Finance", "C App (CCC)", "1", "Nina Rosi", "", "", "", ""],
    ];
    const p = plan(rows);
    expect(p.peopleQuestions.map((q) => [q.text, q.options.map((o) => o.value)])).toEqual([["Nina Rosi", ["file:nina rossi", "new"]]]);
    const merged = plan(rows, { people: { "nina rosi": "file:nina rossi" }, tech: {} });
    expect(merged.newPeople.map((x) => x.fullName)).toEqual(["Nina Rossi"]);
    expect(merged.newPersonAliases).toEqual([{ newKey: "nina rossi", alias: "Nina Rosi" }]);
  });

  it("uses answers about unknown technology: an alias, a new entry, or text only", () => {
    const rows = [["Finance", "Billing Hub (BHB)", "1", "", "", ".NET 8, MSSQL-19, CLOUD-X HOSTING, Crystal Reports", "", ""]];
    const p = plan(rows, { people: {}, tech: { sql19: "alias:t-sql19", cloudxhosting: "new:hosting", crystalreports: "skip" } });
    expect(p.techAliases).toEqual([{ techId: "t-sql19", alias: "MSSQL-19" }]);
    expect(p.newTech).toEqual([{ key: "cloudxhosting", name: "CLOUD-X HOSTING", category: "hosting" }]);
    expect(p.rows[0]!.changes).toEqual(["Stack: + CLOUD-X HOSTING"]);
    expect(p.rows[0]!.issues).toEqual(["Not recognized, kept as text only: Crystal Reports."]);
    expect(p.rows[0]!.write!.stack!.raw).toBe(".NET 8, MSSQL-19, CLOUD-X HOSTING, Crystal Reports");
  });

  it("a hosting cell alone adds hosting without wiping the rest of the stack", () => {
    const p = plan([["Finance", "Billing Hub (BHB)", "1", "", "", "", "AWS", ""]]);
    expect(p.rows[0]!.changes).toEqual(["Stack: + AWS"]);
    expect(p.rows[0]!.write!.stack).toEqual({ techs: [{ id: "t-aws" }], raw: null, scope: ["hosting"] });
    // A filled tech stack cell still describes the whole stack.
    const full = plan([["Finance", "Billing Hub (BHB)", "1", "", "", ".NET 8", "AWS", ""]]);
    expect(full.rows[0]!.changes).toEqual(["Stack: + AWS, − SQL Server 2019"]);
    expect(full.rows[0]!.write!.stack!.scope).toBe("all");
  });

  it("follows a chain of spellings merged within the file", () => {
    const rows = [
      ["Finance", "A App (AAA)", "1", "Jon Smith", "", "", "", ""],
      ["Finance", "B App (BBB)", "1", "Jon Smith", "", "", "", ""],
      ["Finance", "C App (CCC)", "1", "Jon Smith", "", "", "", ""],
      ["Finance", "D App (DDD)", "1", "Jon Smyth", "", "", "", ""],
      ["Finance", "E App (EEE)", "1", "Jon Smyth", "", "", "", ""],
      ["Finance", "F App (FFF)", "1", "Jon Smythe", "", "", "", ""],
    ];
    const p = plan(rows, { people: { "jon smythe": "file:jon smyth", "jon smyth": "file:jon smith" }, tech: {} });
    expect(p.blocking).toBe(0);
    expect(p.newPeople).toEqual([{ key: "jon smith", fullName: "Jon Smith" }]);
    expect(p.newPersonAliases).toEqual(expect.arrayContaining([{ newKey: "jon smith", alias: "Jon Smyth" }, { newKey: "jon smith", alias: "Jon Smythe" }]));
    expect(p.rows.map((r) => r.write!.roles.dev_manager)).toEqual(rows.map(() => [{ person: { newKey: "jon smith" }, primary: false }]));
  });

  it("keeps an app's code when the new one is already taken by another row", () => {
    const p = plan([
      ["Finance", "Gamma Tool", "1", "", "", "", "", ""],
      ["Finance", "Phone Menu (GTO)", "2", "", "", "", "", ""],
    ]);
    expect(p.rows[0]!.code).toBe("GTO");
    expect(p.rows[1]).toMatchObject({ status: "same", code: "IVR", issues: ["Code GTO is already used by row 4, so this app keeps IVR."] });
  });

  it("a filled position doesn't count as the opening the sheet asks for", () => {
    const filled = structuredClone(snap);
    filled.apps[0]!.assignments[2]!.positionOpen = false;
    const p = plan([["Finance", "Billing Hub (BHB)", "1", "", "Sam Ortiz*, Riya Kapoor, Developer (Open)", "", "", ""]], undefined, filled);
    expect(p.rows[0]!.changes).toEqual(["Developers: + open position (Developer)"]);
  });

  it("brings back an archived app and skips repeated or nameless rows", () => {
    const p = plan([
      ["Finance", "Old Reports (OLD)", "3", "", "", "", "", ""],
      ["Finance", "Old Reports", "3", "", "", "", "", ""],
      ["Finance", "", "3", "Uma Patel", "", "", "", ""],
      ["Ops", "New Thing", "9", "", "", "", "", ""],
      ["Ops", "New Thing", "2", "", "", "", "", ""],
    ]);
    expect(p.rows.map((r) => [r.row, r.status])).toEqual([[4, "update"], [5, "skipped"], [6, "skipped"], [7, "new"], [8, "skipped"]]);
    expect(p.rows[0]!.changes).toEqual(["Restored: it was archived in Atlas"]);
    expect(p.rows[1]!.issues).toEqual(["Same app as row 4, so this row is skipped."]);
    expect(p.rows[2]!.issues).toEqual(["No app name, so this row is skipped."]);
    expect(p.rows[3]!.issues).toContain("Tier “9” isn't 1 to 5, so it was not saved.");
    expect(p.counts).toMatchObject({ new: 1, update: 1, same: 0, skipped: 3 });
  });

  const row = (devs: string, stack = "") => [["Finance", "Billing Hub (BHB)", "", "", devs, stack, "", ""]];
  it("shows a new lead as a change, and keeps the lead when the sheet marks none", () => {
    const moved = plan(row("Sam Ortiz, Riya Kapoor*, Developer (Open)")).rows[0]!;
    expect(moved).toMatchObject({ status: "update", changes: ["Developers: lead: Riya Kapoor"] });
    const silent = plan(row("Sam Ortiz, Riya Kapoor, Developer (Open)", ".NET 10")).rows[0]!;
    expect(silent.changes.some((c) => c.startsWith("Developers"))).toBe(false);
    expect(silent.write!.roles.developer!.map((x) => x.primary)).toEqual([true, false, false]);
  });

  it("holds imported apps to the limits of the form, and says so", () => {
    const long = "Very long name ".repeat(12).trim();
    const p = plan([["Finance", long, "", "", "x".repeat(300), "constructor", "", ""], ["Finance", "Newcomer (new)", "", "", "", "", "", ""]]);
    expect(p.rows[0]!.write!.name).toHaveLength(119);
    expect(p.rows[0]!.issues.join(" ")).toContain("longer than 120 characters");
    expect(p.rows[0]!.issues.join(" ")).toContain("doesn't look like a name");
    expect(p.techQuestions.map((q) => [q.text, q.answer])).toEqual([["constructor", "skip"]]);
    expect(p.newPeople).toEqual([]);
    expect(p.rows.every((r) => r.code.toLowerCase() !== "new" && r.code.length <= 16)).toBe(true);
  });

  it("keeps the people and technologies a row leaves out, unless asked to remove them", () => {
    const rows = [["Finance", "Billing Hub (BHB)", "", "", "Riya Kapoor, Uma Patel", ".NET 10", "", ""]];
    const kept = plan(rows, { removals: undefined });
    // .NET 10 takes the place of .NET 8: another version of the same thing.
    expect(kept.rows[0]!.changes).toEqual(["Developers: + Uma Patel", "Stack: + .NET 10, − .NET 8"]);
    expect(kept.rows[0]!.leftOut).toEqual(["Sam Ortiz (developers)", "open position: Developer (developers)", "SQL Server 2019"]);
    expect(kept.counts.leftOut).toBe(3);
    // The lead stays the lead.
    expect(kept.rows[0]!.write!.roles.developer).toContainEqual({ person: { id: "p-sam" }, primary: true });
    expect(plan(rows).rows[0]!.changes).toEqual(["Developers: + Uma Patel, − Sam Ortiz, − open position (developer)", "Stack: + .NET 10, − .NET 8, − SQL Server 2019"]);
    const nobody = plan([["Finance", "Billing Hub (BHB)", "", "", "NA", "", "", ""]], { removals: undefined }).rows[0]!;
    expect([nobody.status, nobody.changes, nobody.leftOut.length]).toEqual(["same", [], 3]);
  });

  it("asks whether a new name is an app it looks like, and uses the answer", () => {
    const rows = [["Finance", "Biling Hub", "2", "", "", "", "", ""], ["Finance", "Phone Menu System", "", "", "", "", "", ""], ["Finance", "Parking Permits", "", "", "", "", "", ""]];
    const asked = plan(rows);
    expect(asked.rows.map((r) => r.alike.map((a) => a.name))).toEqual([["Billing Hub"], ["Phone Menu"], []]);
    expect(asked.blocking).toBe(2);
    const p = plan(rows, { apps: { "biling hub": "same:app-bhb", "phone menu system": "new", "parking permits": "skip" } });
    expect(p.blocking).toBe(0);
    expect(p.rows.map((r) => [r.name, r.status])).toEqual([["Billing Hub", "update"], ["Phone Menu System", "new"], ["Parking Permits", "skipped"]]);
    // The app keeps its own name and code.
    expect(p.rows[0]!.changes).toEqual(["Tier: 1 → 2"]);
    // The next import knows the name.
    const later = plan(rows, {}, { ...snap, learned: { apps: { "biling hub": "app-bhb" }, areas: {} } });
    expect(later.rows[0]).toMatchObject({ code: "BHB", status: "update", alike: [] });
  });

  it("leaves out totals and groups, unless told they are apps", () => {
    const rows = [["20 systems", "TOTAL", "", "", "", "", "", ""], ["", "ALL OTHER APPS", "", "", "", "", "", ""]];
    const p = plan(rows);
    expect(p.rows.map((r) => r.status)).toEqual(["skipped", "skipped"]);
    expect(p.newAreas).toEqual([]);
    expect(plan(rows, { apps: { total: "new" } }).rows[0]!.status).toBe("new");
  });

  it("asks about a business area that looks like an existing one", () => {
    const s = { ...snap, areas: [...snap.areas, { id: "area-sales", name: "Sales & orders", code: "SAL" }] };
    const rows = [["Sales", "Quote Maker", "", "", "", "", "", ""]];
    const asked = plan(rows, {}, s);
    expect(asked.areaQuestions).toMatchObject([{ key: "sales", answer: null }]);
    expect(asked.blocking).toBe(1);
    const p = plan(rows, { areas: { sales: "same:area-sales" } }, s);
    expect([p.blocking, p.newAreas, p.rows[0]!.write!.area]).toEqual([0, [], { id: "area-sales" }]);
  });

  it("asks which row counts when two rows about one app disagree", () => {
    const rows = [["Finance", "Phone Menu", "2", "", "", "", "", ""], ["Finance", "Phone Menu", "4", "", "", "", "", ""]];
    const asked = plan(rows);
    expect(asked.rowQuestions).toEqual([{ key: "phone menu", name: "Phone Menu", answer: null, rows: [{ row: 4, says: "Tier: 2" }, { row: 5, says: "Tier: 4" }] }]);
    expect(asked.blocking).toBe(1);
    const p = plan(rows, { rows: { "phone menu": "row:5" } });
    expect(p.rows.map((r) => [r.row, r.status])).toEqual([[4, "skipped"], [5, "update"]]);
    expect(p.rows[1]!.changes).toEqual(["Tier: 2 → 4"]);
  });

  it("reads tiers written as words, and says how", () => {
    const p = plan([["Finance", "Phone Menu", "High", "", "", "", "", ""], ["Finance", "Billing Hub", "Low", "", "", "", "", ""]]);
    expect(p.rows.map((r) => r.write!.tier)).toEqual([2, 4]);
    expect(p.rows[0]!.issues).toEqual(["Tier “High” was read as tier 2."]);
  });

  it("lets the kind of answer be chosen for a new field", () => {
    const sheet = [["Application Name", "Pen test"], ["Phone Menu", "2026-01-02"], ["Billing Hub", "Q3"]];
    const map: ColumnMap = { sheet: 0, headerRow: 0, columns: ["name", null], added: [null, "+new"] };
    expect(planImport(sheet, map, { people: {}, tech: {} }, snap).newFields[0]!.type).toBe("text");
    const p = planImport(sheet, map, { people: {}, tech: {}, types: { "1": "type:date" } }, snap);
    expect(p.newFields[0]!.type).toBe("date");
    expect(p.rows[1]!.issues[0]).toContain("isn't a date");
  });
});

describe("what the review says before anything is replaced", () => {
  const read = (headers: string[], rows: string[][], given: Partial<Decisions> = {}, s: Snapshot = snap, added: (string | null)[] = []) =>
    planImport([headers, ...rows], { sheet: 0, headerRow: 0, columns: guessColumns(headers, {}, rows), added }, { people: {}, tech: {}, ...given }, s);

  it("shows the old and the new description, and keeps Atlas's when asked", () => {
    const rows = [["Billing Hub (BHB)", "Invoices", "2"]];
    const p = read(["App name", "What it does", "Tier"], rows);
    expect(p.rows[0]).toMatchObject({ replaces: 2, changes: ["Description: “Central billing” → “Invoices”", "Tier: 1 → 2"] });
    for (const given of [{ overwrite: "keep" as const }, { keeps: { "billing hub": "keep" } }]) {
      const kept = read(["App name", "What it does", "Tier"], rows, given).rows[0]!;
      expect(kept).toMatchObject({ status: "same", kept: ["Description", "Tier"] });
      expect(kept.write).not.toHaveProperty("description");
    }
    expect(read(["App name", "What it does", "Tier"], rows, { overwrite: "keep", keeps: { "billing hub": "file" } }).rows[0]!.changes).toHaveLength(2);
  });

  it("names blanks, and answers typed by hand", () => {
    const s: Snapshot = { ...snap, fields: [{ key: "backup", label: "Backup", type: "text", options: [] }], apps: snap.apps.map((a) => (a.code === "BHB" ? { ...a, facts: { backup: "Nightly" }, typed: ["backup"] } : a)) };
    const row = (cell: string) => read(["App name", "Tier", "Backup"], [["Billing Hub", "", cell]], {}, s, [null, null, "backup"]).rows[0]!;
    expect(row("").blanks).toEqual(["Tier (1)", "Backup (Nightly)"]);
    expect(row("Weekly").changes).toEqual(["Backup: Nightly (typed by hand in Atlas) → Weekly"]);
  });

  it("reads a column of dates one way, and lists what isn't a date", () => {
    const s: Snapshot = { ...snap, fields: [{ key: "live", label: "Go live", type: "date", options: [] }] };
    const cells = ["03/04/2019", "31/12/2023", "Q3 2018"];
    const names = ["Billing Hub", "Phone Menu", "Star Map"];
    const go = (given: Partial<Decisions> = {}) => read(["App name", "Go live"], names.map((n, i) => [n, cells[i]!]), given, s, [null, "live"]);
    expect(go().rows.map((r) => r.write!.facts.live)).toEqual(["2019-04-03", "2023-12-31", undefined]);
    expect(go().dateColumns).toMatchObject([{ order: "dmy", sure: true, mdy: "2019-03-04", dmy: "2019-04-03" }]);
    expect(go().refused).toEqual([{ label: "Go live", isNew: false, values: ["Q3 2018"] }]);
    expect(go({ dates: { "go live": "mdy" } }).rows.map((r) => r.write!.facts.live)).toEqual(["2019-03-04", "2023-12-31", undefined]);
  });

  it("knows plain headers when what they hold fits", () => {
    const headers = ["App name", "What it does", "Priority", "IT Mgr", "Status", "Built by"];
    expect(guessColumns(headers, {}, [["A", "x", "High", "Uma Patel", "Pilot", "Vendor product"]])).toEqual(["name", "description", "tier", "managers", "lifecycle", "sourcing"]);
    // A tracker's Status is about the finding, not the application.
    expect(guessColumns(headers, {}, [["A", "x", "P-one", "Uma Patel", "Remediated", ""]])).toEqual(["name", "description", null, "managers", null, "sourcing"]);
    expect(guessColumns(["App name", "Status"], {}, [["A", "Active"]])).toEqual(["name", null]);
  });

  it("says how a new app's words were read and what was assumed", () => {
    const p = read(["App name", "Description", "IT Mgr", "Status"], [["Star Map", "Maps", "unknown", "Pilot"], ["Moon Map", "Maps", "Patel, Uma", ""]]);
    expect(p.rows[0]!.changes).toContain("Lifecycle: Planned (“Pilot” in the file)");
    expect(p.rows[0]!.assumed).toEqual(["Built in-house"]);
    expect(p.rows[0]!.issues.join()).toContain("“unknown” isn't a person");
    expect(p.newPeople).toEqual([]);
    expect(p.rows[1]!.write!.roles.dev_manager).toEqual([{ person: { id: "p-uma" }, primary: false }]);
    expect(p.rows[1]!.assumed).toEqual(["Active", "Built in-house"]);
  });
});

describe("who to contact, from a system catalog", () => {
  const read = (headers: string[], rows: string[][], s: Snapshot = snap, given: Partial<Decisions> = {}) =>
    planImport([headers, ...rows], { sheet: 0, headerRow: 0, columns: guessColumns(headers, {}, rows), added: [] }, { people: {}, tech: {}, ...given }, s);
  const on = (role: "support" | "dev_manager", people: [string, boolean][]) => ({
    ...snap,
    apps: snap.apps.map((a) => (a.id === "app-bhb" ? { ...a, catalogId: "SYS-1", assignments: people.map(([personId, isPrimary]) => ({ role, personId, positionTitle: null, positionOpen: false, isPrimary })) } : a)),
  });
  const named = (list: unknown) => (list as { person: { id: string }; primary: boolean }[]).map((x) => [x.person.id, x.primary]);

  it("knows the columns such a catalog has", () => {
    const headers = ["Tracking ID", "System Name", "Primary System Owner", "Primary System Owner Email", "Secondary System Owner", "Secondary System Owner Email", "Primary System Custodian", "Primary System Custodian Email", "Secondary System Custodian", "Secondary System Custodian Email", "Technical Owner", "Technical Owner Email", "Parent System", "System Owner Access Rights"];
    expect(guessColumns(headers)).toEqual(["catalog", "name", "owners", "owners_email", "owners_backup", "owners_backup_email", "custodians", "custodians_email", "custodians_backup", "custodians_backup_email", "managers", "managers_email", "parent", null]);
    expect(guessColumns(["App name", "Support", "Support backup", "Support phone", "Backup support phone", "Support end date", "Vendor email", "Parent system status"])).toEqual(["name", "support", "support_backup", "support_phone", "support_backup_phone", null, null, null]);
  });

  it("puts the main person and the backup in their places", () => {
    const p = read(["App name", "Support", "Support backup"], [["Billing Hub", "Uma Patel", "Sam Ortiz"]]);
    expect(named(p.rows[0]!.write!.roles.support)).toEqual([["p-uma", true], ["p-sam", false]]);
    expect(p.rows[0]!.write!.exact).toContain("support");
  });

  it("a sheet with only the main column leaves the backup alone", () => {
    const p = read(["App name", "Support"], [["Billing Hub", "Riya Kapoor"]], on("support", [["p-uma", true], ["p-sam", false]]));
    expect(named(p.rows[0]!.write!.roles.support)).toEqual([["p-riya", true], ["p-sam", false]]);
  });

  it("an empty backup cell keeps the backup, and loading the same again changes nothing", () => {
    const s = on("support", [["p-uma", true], ["p-sam", false]]);
    expect(read(["App name", "Support", "Support backup"], [["Billing Hub", "Uma Patel", ""]], s).rows[0]).toMatchObject({ status: "same", changes: [] });
    expect(read(["App name", "Support", "Support backup"], [["Billing Hub", "Uma Patel", "Sam Ortiz"]], s).rows[0]).toMatchObject({ status: "same", changes: [] });
  });

  it("the backup taking over doesn't list one person twice", () => {
    const p = read(["App name", "Support", "Support backup"], [["Billing Hub", "Sam Ortiz", "Uma Patel"]], on("support", [["p-uma", true], ["p-sam", false]]));
    expect(named(p.rows[0]!.write!.roles.support)).toEqual([["p-sam", true], ["p-uma", false]]);
  });

  it("says so when the backup is the main person", () => {
    const p = read(["App name", "Support", "Support backup"], [["Billing Hub", "Uma Patel", "Uma Patel"]]);
    expect(p.rows[0]!.issues.join()).toContain("the backup is the same person");
    expect(named(p.rows[0]!.write!.roles.support)).toEqual([["p-uma", false]]);
  });

  it("“keep mine” keeps both people Atlas already has", () => {
    const p = read(["App name", "Support", "Support backup"], [["Billing Hub", "Riya Kapoor", ""]], on("support", [["p-uma", true], ["p-sam", false]]), { overwrite: "keep" });
    expect(p.rows[0]).toMatchObject({ status: "same", changes: [] });
  });

  it("gives an email to the person it belongs to, never over one they have", () => {
    const s: Snapshot = { ...snap, people: snap.people.map((x) => (x.id === "p-sam" ? { ...x, email: "sam@example.org" } : x)) };
    const p = read(["App name", "Support", "Support email", "Support phone", "Support backup", "Support backup email"], [["Billing Hub", "Uma Patel", "Uma@Example.org", "555-010-0142", "Sam Ortiz", "other@example.org"]], s);
    expect(p.reach).toEqual([
      { person: { id: "p-uma" }, field: "email", value: "uma@example.org" },
      { person: { id: "p-uma" }, field: "phone", value: "555-010-0142" },
    ]);
    expect(p.rows[0]!.issues.join()).toContain("Sam Ortiz already has sam@example.org");
  });

  it("refuses an email that belongs to somebody else, and text that isn't one", () => {
    const s: Snapshot = { ...snap, people: snap.people.map((x) => (x.id === "p-sam" ? { ...x, email: "sam@example.org" } : x)) };
    const p = read(["App name", "Support", "Support email"], [["Billing Hub", "Uma Patel", "sam@example.org"], ["Phone Menu", "Riya Kapoor", "ask the desk"]], s);
    expect(p.reach).toEqual([]);
    expect(p.rows[0]!.issues.join()).toContain("already belongs to Sam Ortiz");
    expect(p.rows[1]!.issues.join()).toContain("doesn't look like an email address");
  });

  it("finds a renamed app by its catalog ID instead of adding it twice", () => {
    const p = read(["Catalog ID", "App name"], [["sys-1", "Invoice Center"]], on("support", []));
    expect(p.rows[0]).toMatchObject({ status: "update", code: "BHB" });
    expect(p.rows[0]!.changes).toContain("Name: Billing Hub → Invoice Center");
  });

  it("never writes one catalog ID to two apps, and takes TBD as none", () => {
    const ids = (a: string, b: string) => read(["App name", "Catalog ID"], [["Billing Hub", a], ["Phone Menu", b]], { ...on("support", []), apps: snap.apps }).rows.map((r) => r.write?.catalogId ?? null);
    expect(ids("SYS-7", "sys-7")).toEqual(["SYS-7", null]);
    expect(ids("TBD", "TBD")).toEqual([null, null]);
    expect(ids("SYS-7", "SYS-8")).toEqual(["SYS-7", "SYS-8"]);
  });
  it("records a backup once when the sheet names them twice", () => {
    const p = read(["App name", "Support", "Support backup"], [["Billing Hub", "Sam Ortiz; Riya Kapoor", "Riya Kapoor"]], on("support", []));
    expect(p.rows[0]!.write!.roles.support).toHaveLength(2);
  });
  it("doesn't take a catalog ID from another app", () => {
    const p = read(["App name", "Catalog ID"], [["Phone Menu", "SYS-1"]], on("support", []));
    // The ID decides which app a row is about.
    expect(p.rows[0]!.code).toBe("BHB");
  });

  it("finds a parent by the new name the same file gives it", () => {
    const p = read(["Catalog ID", "App name", "Parent system"], [["SYS-1", "Invoice Center", ""], ["SYS-9", "Invoice Printing", "Invoice Center"]], on("support", []));
    expect(p.rows[1]!.write!.parent).toEqual({ id: "app-bhb" });
  });

  it("links a system to its parent, listed before or after it, and never in a circle", () => {
    const p = read(["App name", "Code", "Parent system"], [["Invoice Printing", "INV", "Finance Suite"], ["Finance Suite", "FSU", ""], ["Phone Menu", "IVR", "Billing Hub"], ["Billing Hub", "BHB", "IVR"], ["Old Desk", "ODK", "Nowhere"]]);
    const by = (code: string) => p.rows.find((r) => r.code === code)!;
    expect(by("INV").write!.parent).toEqual({ code: "FSU" });
    expect(by("IVR").write!.parent).toEqual({ id: "app-bhb" });
    expect(by("BHB").write!.parent).toBeUndefined();
    expect(by("BHB").issues.join()).toContain("which is part of it");
    expect(by("ODK").issues.join()).toContain("isn't in Atlas or in this file");
  });
});
