/**
 * Applies real imports to a scratch database (name must contain "edge"). Skipped unless
 * EDGE_DATABASE_URL is set; see src/lib/portfolio.db.test.ts for the commands.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertEdgeDatabase } from "../../../scripts/edge-fixture";
import { loadCatalog } from "../../../prisma/catalog";
import { applyRun, planForRun } from "./apply";
import { undoRun } from "./undo";
import { guessColumns } from "./fields";

const url = process.env.EDGE_DATABASE_URL;

const HEADERS = ["Business Unit", "Application Name", "IT Owner/Manager", "Product Owner", "Database", "Tech stack and hosting notes", "Lead/Architect", "Application Tier", "Dev Team - Headcount", "Repo"];
const V1 = [
  ["Inventory (fictional)"],
  HEADERS,
  ["Finance", "Billing Hub (BHB)", "Uma Patel", "Alex Chen*, Morgan Hale", "MSSQL 2019", ".NET 8, Web Forms, On-prem", "NA", "1", "Sam Ortiz*, Riya Kapoor, Senior Developer (Open)", "org/billing-hub"],
  ["Finance", "Budget Planner (BPL)", "Uma Patel", "Morgan Hale", "Access 2016", "WinForms, On prem", "Ravi Shah", "3", "Riya Kapoor, TBD", ""],
  ["Field Ops", "Route Planner", "Ian Fletcher", "Jamie Lopez", "PostgreSQL 16", "Node 22, Express, AWS", "", "2", "Dana Nguyen*", ""],
];

describe.skipIf(!url)("applying imports", () => {
  let db: PrismaClient;

  async function importSheet(rows: string[][], decisions = {}) {
    const run = await db.changeSet.create({
      data: { fileName: "inventory.xlsx", rows: [{ name: "Apps", rows }], columnMap: { sheet: 0, headerRow: 1, columns: guessColumns(rows[1]!) }, decisions },
    });
    const { plan } = await planForRun(db, run);
    const result = await applyRun(db, run.id);
    return { plan, result };
  }

  beforeAll(async () => {
    assertEdgeDatabase(url!);
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    await db.$executeRawUnsafe(`TRUNCATE TABLE signal, source_link, data_source, activity, change, change_set, note, assessment, integration, external_system, application_technology, technology, field_value, custom_field, saved_view, document, assignment, position, application, person, team, business_area RESTART IDENTITY CASCADE`);
    await loadCatalog(db);
  }, 30_000);
  afterAll(async () => db?.$disconnect());

  it("loads a first inventory into an empty database", async () => {
    const { plan, result } = await importSheet(V1);
    expect(plan.counts).toMatchObject({ new: 3, update: 0, skipped: 0 });
    expect(result).toEqual({ added: 3, updated: 0 });

    const bhb = await db.application.findUniqueOrThrow({ where: { code: "BHB" }, include: { businessArea: true, stack: { include: { technology: true } }, assignments: { include: { person: true, position: true } }, sourceLinks: true } });
    expect(bhb.businessArea.name).toBe("Finance");
    expect(bhb.tier).toBe(1);
    expect(bhb.stack.map((s) => s.technology.name).sort()).toEqual([".NET 8", "ASP.NET Web Forms", "On-premises", "SQL Server 2019"]);
    expect(bhb.stackRaw).toBe(".NET 8, Web Forms, On-prem · MSSQL 2019");
    const devs = bhb.assignments.filter((a) => a.role === "developer");
    expect(devs.map((a) => [a.person?.fullName ?? `open: ${a.position?.title}`, a.isPrimary]).sort()).toEqual([["Riya Kapoor", false], ["Sam Ortiz", true], ["open: Senior Developer", false]]);
    expect(bhb.assignments.filter((a) => a.role === "business_owner").map((a) => [a.person!.fullName, a.isPrimary])).toEqual([["Alex Chen", true], ["Morgan Hale", false]]);
    expect(bhb.assignments.some((a) => a.role === "principal_architect")).toBe(false);
    expect(bhb.sourceLinks.map((l) => [l.linkKind, l.externalRef, l.status])).toEqual([["repository", "org/billing-hub", "linked"]]);

    const route = await db.application.findFirstOrThrow({ where: { name: "Route Planner" }, include: { businessArea: true } });
    expect(route.code).toBe("RPL");
    expect(route.businessArea.name).toBe("Field Ops");
    expect(await db.person.count()).toBe(9);
    expect(await db.position.count({ where: { status: "open" } })).toBe(2);
    expect(await db.activity.count({ where: { kind: "import" } })).toBe(4);

    // The change log: every filled-in field of a new app, set from empty, under this import's change set.
    const log = await db.change.findMany({ where: { applicationId: bhb.id }, include: { changeSet: true } });
    expect(new Set(log.map((c) => c.changeSet.fileName))).toEqual(new Set(["inventory.xlsx"]));
    expect(log.every((c) => c.oldValue === null)).toBe(true);
    const value = Object.fromEntries(log.map((c) => [c.field, c.newValue]));
    expect(value).toMatchObject({
      code: "BHB",
      name: "Billing Hub",
      business_area: "Finance",
      tier: 1,
      "role.business_owner": ["Alex Chen (primary)", "Morgan Hale"],
      "role.developer": ["Sam Ortiz (primary)", "Open position: Senior Developer", "Riya Kapoor"],
      "link.repository": "org/billing-hub",
    });
    expect(value).not.toHaveProperty("archived");
    expect(value).not.toHaveProperty("role.principal_architect");
  });

  it("re-importing the same file changes nothing and opens no duplicate positions", async () => {
    const withCode = V1.map((r, i) => (i === 4 ? r.map((c) => (c === "Route Planner" ? "Route Planner (RPL)" : c)) : r));
    const { plan, result } = await importSheet(withCode);
    expect(plan.rows.map((r) => r.status)).toEqual(["same", "same", "same"]);
    expect(result).toEqual({ added: 0, updated: 0 });
    expect(await db.position.count()).toBe(2);
    expect(await db.person.count()).toBe(9);
    // Nothing changed, so nothing is logged.
    const last = await db.changeSet.findFirstOrThrow({ orderBy: { createdAt: "desc" }, include: { changes: true } });
    expect(last.changes).toEqual([]);
  });

  it("an edited file updates only what changed, and learns a spelling", async () => {
    const V2 = V1.map((r) => [...r]);
    V2[2]![7] = "2"; // tier
    V2[2]![8] = "Sam Ortis*, Senior Developer (Open)"; // typo, Riya left
    V2[2]![5] = ".NET 10, Web Forms, On-prem";
    V2[3]![8] = ""; // blank leaves BPL's developers alone
    V2[4]![1] = "Route Planner (RPL)";
    V2[4]![6] = "Claire Dubois";

    const first = await db.changeSet.create({ data: { fileName: "v2.xlsx", rows: [{ name: "Apps", rows: V2 }], columnMap: { sheet: 0, headerRow: 1, columns: guessColumns(V2[1]!) } } });
    const asked = await planForRun(db, first);
    expect(asked.plan.blocking).toBe(1);
    await expect(applyRun(db, first.id)).rejects.toThrow("Answer the questions first.");
    // The failed apply rolled back: the run is still a draft.
    expect((await db.changeSet.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("draft");

    const sam = await db.person.findFirstOrThrow({ where: { fullName: "Sam Ortiz" } });
    await db.changeSet.update({ where: { id: first.id }, data: { decisions: { removals: "remove", people: { "sam ortis": `same:${sam.id}` } } } });
    const { plan } = await planForRun(db, (await db.changeSet.findUniqueOrThrow({ where: { id: first.id } })));
    expect(plan.rows.map((r) => [r.code, r.status, r.changes])).toEqual([
      ["BHB", "update", ["Tier: 1 → 2", "Developers: − Riya Kapoor", "Stack: + .NET 10, − .NET 8"]],
      ["BPL", "same", []],
      ["RPL", "update", ["Principal architect: + Claire Dubois"]],
    ]);
    expect(await applyRun(db, first.id)).toEqual({ added: 0, updated: 2 });
    await expect(applyRun(db, first.id)).rejects.toThrow("already applied");

    expect((await db.person.findUniqueOrThrow({ where: { id: sam.id } })).aliases).toEqual(["Sam Ortis"]);
    const bpl = await db.application.findUniqueOrThrow({ where: { code: "BPL" }, include: { assignments: true } });
    expect(bpl.assignments.filter((a) => a.role === "developer")).toHaveLength(2);
    expect(await db.position.count()).toBe(2);

    // Logged field by field, old value to new.
    const logged = await db.change.findMany({ where: { changeSetId: first.id }, include: { application: true } });
    const byApp = (code: string) => Object.fromEntries(logged.filter((c) => c.application.code === code).map((c) => [c.field, [c.oldValue, c.newValue]]));
    expect(byApp("BHB")).toEqual({
      tier: [1, 2],
      "role.developer": [
        ["Sam Ortiz (primary)", "Open position: Senior Developer", "Riya Kapoor"],
        ["Sam Ortiz (primary)", "Open position: Senior Developer"],
      ],
      stack: [
        [".NET 8", "ASP.NET Web Forms", "On-premises", "SQL Server 2019"],
        [".NET 10", "ASP.NET Web Forms", "On-premises", "SQL Server 2019"],
      ],
    });
    expect(byApp("RPL")).toEqual({ "role.principal_architect": [null, ["Claire Dubois"]] });
    expect(byApp("BPL")).toEqual({});
  });

  it("undoes an import: everything as it was, and nothing made only for it left behind", async () => {
    const all = async () =>
      JSON.stringify({
        apps: await db.application.findMany({ orderBy: { code: "asc" }, select: { code: true, name: true, tier: true, stackRaw: true, archivedAt: true, businessArea: { select: { name: true } }, assignments: { select: { role: true, isPrimary: true, person: { select: { fullName: true } }, position: { select: { title: true, openedOn: true } } }, orderBy: [{ role: "asc" }, { personId: "asc" }] }, stack: { select: { technology: { select: { name: true } } }, orderBy: { technologyId: "asc" } }, sourceLinks: { select: { externalRef: true, status: true }, orderBy: { externalRef: "asc" } } } }),
        people: await db.person.findMany({ orderBy: { fullName: "asc" }, select: { fullName: true, aliases: true } }),
        areas: await db.businessArea.count(),
        techs: await db.technology.count(),
        positions: await db.position.count(),
      });
    const before = await all();
    const bad = [
      ["Bad list"],
      HEADERS,
      ["Finance", "Billing Hub (BHB)", "Somebody Else", "NA", "MSSQL 2019", "Python 3.99", "", "4", "Zoe Quinn*", "org/other"],
      ["Space", "Moon Base (MOON)", "Zoe Quinn", "", "", "Python 3.99", "", "1", "TBD", ""],
    ];
    const run = await db.changeSet.create({ data: { fileName: "bad.xlsx", rows: [{ name: "Apps", rows: bad }], columnMap: { sheet: 0, headerRow: 1, columns: guessColumns(HEADERS) }, decisions: { removals: "remove" } } });
    expect(await applyRun(db, run.id)).toEqual({ added: 1, updated: 1 });
    expect(await all()).not.toBe(before);
    expect(await undoRun(db, run.id)).toEqual({ restored: 1, removed: 1, kept: [] });
    expect(await all()).toBe(before);
    await expect(undoRun(db, run.id)).rejects.toThrow("already undone");
  });

  it("an undo keeps somebody a holiday sheet has said something about since", async () => {
    const run = await db.changeSet.create({ data: { fileName: "one.xlsx", rows: [{ name: "Apps", rows: [["Application Name", "Developers"], ["Comet (COM)", "Wilma Dayton, Otto Leaver"]] }], columnMap: { sheet: 0, headerRow: 0, columns: ["name", "developers"] } } });
    await applyRun(db, run.id);
    const wilma = await db.person.findFirstOrThrow({ where: { fullName: "Wilma Dayton" } });
    await db.workDay.create({ data: { personId: wilma.id, day: new Date("2030-12-24"), working: true } });
    await undoRun(db, run.id);
    expect(await db.person.findMany({ where: { fullName: { in: ["Wilma Dayton", "Otto Leaver"] } }, select: { fullName: true } })).toEqual([{ fullName: "Wilma Dayton" }]);
    await db.person.delete({ where: { id: wilma.id } });
  });

  it("an undo leaves alone what somebody changed after the import", async () => {
    const run = await db.changeSet.create({ data: { fileName: "more.xlsx", rows: [{ name: "Apps", rows: [["Application Name", "Application Tier", "Repo"], ["Billing Hub (BHB)", "5", "org/new-place"], ["Star Map (STAR)", "2", ""]] }], columnMap: { sheet: 0, headerRow: 0, columns: ["name", "tier", "repository"] } } });
    await applyRun(db, run.id);
    await db.application.update({ where: { code: "BHB" }, data: { tier: 3 } });
    await db.application.update({ where: { code: "STAR" }, data: { description: "Worked on" } });
    const result = await undoRun(db, run.id);
    expect(result.removed).toBe(0);
    expect(result.kept).toEqual(["Billing Hub: one thing changed since", "Star Map: added by the import and worked on since"]);
    const bhb = await db.application.findUniqueOrThrow({ where: { code: "BHB" }, include: { sourceLinks: { where: { status: "linked" } } } });
    expect([bhb.tier, bhb.sourceLinks.map((l) => l.externalRef)]).toEqual([3, ["org/billing-hub"]]);
    expect(await db.application.count({ where: { code: "STAR" } })).toBe(1);
  });

  it("undoing two files in either order ends where it began", async () => {
    const load = async (fileName: string, tier: string, colour: string) => {
      const run = await db.changeSet.create({ data: { fileName, rows: [{ name: "Apps", rows: [["Application Name", "Application Tier", "Colour"], ["Billing Hub (BHB)", tier, colour]] }], columnMap: { sheet: 0, headerRow: 0, columns: ["name", "tier", "x:+new"] } } });
      await applyRun(db, run.id);
      return run.id;
    };
    const now = async () => {
      const a = await db.application.findUniqueOrThrow({ where: { code: "BHB" }, include: { facts: true } });
      return [a.tier, a.facts.map((f) => f.value).sort()];
    };
    const began = await now();
    const fields = await db.customField.count();
    for (const order of [[0, 1], [1, 0]]) {
      const runs = [await load("colours.xlsx", "4", "Red"), await load("colours-v2.xlsx", "5", "Blue")];
      const first = await undoRun(db, runs[order[0]!]!);
      expect(first.kept).toEqual(order[0] === 0 ? ["Billing Hub: 2 things changed since by colours-v2.xlsx"] : []);
      await undoRun(db, runs[order[1]!]!);
      expect(await now()).toEqual(began);
      expect(await db.customField.count()).toBe(fields);
    }
  });

  it("loads owners, backups, emails, catalog IDs and parents, and undoes all of it", async () => {
    const headers = ["Tracking ID", "Application Name", "Primary System Owner", "Primary System Owner Email", "Secondary System Owner", "Support", "Support Phone", "Support Backup", "Parent System"];
    const rows = [
      headers,
      ["SYS-20", "Invoice Printing (INP)", "Ana Reyes", "ana@example.org", "Ben Shaw", "Cleo Marsh", "555-010-0177", "Dev Anand", "Finance Suite"],
      ["SYS-10", "Finance Suite (FSU)", "Ana Reyes", "", "", "Cleo Marsh", "", "", ""],
    ];
    const before = { apps: await db.application.count(), people: await db.person.count() };
    const load = async (sheet: string[][]) => {
      const run = await db.changeSet.create({ data: { fileName: "catalog.xlsx", rows: [{ name: "Apps", rows: sheet }], columnMap: { sheet: 0, headerRow: 0, columns: guessColumns(sheet[0]!) }, decisions: { sourceArea: "ignore" } } });
      const { plan } = await planForRun(db, run);
      return { run, plan, result: await applyRun(db, run.id) };
    };
    const trial = await load(rows);
    expect(trial.result.added).toBe(2);
    const seen = await db.application.findUniqueOrThrow({ where: { catalogId: "SYS-20" }, include: { parent: true, assignments: { include: { person: true }, orderBy: { isPrimary: "desc" } } } });
    expect(seen.parent?.code).toBe("FSU");
    expect(seen.assignments.filter((a) => a.role === "support").map((a) => [a.person!.fullName, a.isPrimary])).toEqual([["Cleo Marsh", true], ["Dev Anand", false]]);
    expect(await db.person.findFirst({ where: { fullName: "Ana Reyes" } })).toMatchObject({ email: "ana@example.org" });
    expect(await db.person.findFirst({ where: { fullName: "Cleo Marsh" } })).toMatchObject({ phone: "555-010-0177" });

    // Straight back out: nothing is left behind.
    expect(await undoRun(db, trial.run.id)).toMatchObject({ removed: 2, kept: [] });
    expect({ apps: await db.application.count(), people: await db.person.count() }).toEqual(before);

    const first = await load(rows);
    const inp = await db.application.findUniqueOrThrow({ where: { catalogId: "SYS-20" } });
    // The same file again changes nothing; a renamed app is still the same one.
    expect((await load(rows)).result).toEqual({ added: 0, updated: 0 });
    const renamed = await load([headers, ["SYS-20", "Invoice Print Service", "", "", "", "Dev Anand", "", "", ""]]);
    expect(renamed.result).toEqual({ added: 0, updated: 1 });
    expect(await db.application.findUnique({ where: { catalogId: "SYS-20" } })).toMatchObject({ code: "INP", name: "Invoice Print Service" });
    await undoRun(db, renamed.run.id);
    expect(await db.application.findUnique({ where: { catalogId: "SYS-20" } })).toMatchObject({ name: "Invoice Printing", parentId: inp.parentId });

    // Renamed since, so it stays, and so does the system it is part of.
    expect(await undoRun(db, first.run.id)).toMatchObject({ removed: 0, kept: [expect.stringContaining("Invoice Printing"), expect.stringContaining("Finance Suite")] });
    expect(await db.application.findUnique({ where: { catalogId: "SYS-20" } })).toMatchObject({ parentId: inp.parentId });
  });
});
