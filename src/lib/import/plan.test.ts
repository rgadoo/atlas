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

function plan(rows: string[][], decisions: Decisions = { people: {}, tech: {} }, s: Snapshot = snap) {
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
      "Dev manager: + Uma Patel",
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
      "Not recognised, kept as text only: Node 22.",
    ]);
    expect(p.newAreas).toEqual(["Customer Care"]);
    expect(p.newPeople.map((x) => x.fullName)).toEqual(["Nina Rossi", "Leo Park"]);
    expect(p.techQuestions).toMatchObject([{ key: "node22", text: "Node 22", answer: "skip", suggestion: "runtime" }]);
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
    const p = plan(rows, { people: {}, tech: { sql19: "alias:t-sql19", cloudxhosting: "new:hosting" } });
    expect(p.techAliases).toEqual([{ techId: "t-sql19", alias: "MSSQL-19" }]);
    expect(p.newTech).toEqual([{ key: "cloudxhosting", name: "CLOUD-X HOSTING", category: "hosting" }]);
    expect(p.rows[0]!.changes).toEqual(["Stack: + CLOUD-X HOSTING"]);
    expect(p.rows[0]!.issues).toEqual(["Not recognised, kept as text only: Crystal Reports."]);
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
    expect(p.rows[3]!.issues).toContain("Tier “9” isn't 1 to 5, so it was left as it is.");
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
});
