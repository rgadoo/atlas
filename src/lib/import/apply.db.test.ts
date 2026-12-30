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
    await expect(applyRun(db, first.id)).rejects.toThrow("Answer the questions about people first.");
    // The failed apply rolled back: the run is still a draft.
    expect((await db.changeSet.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("draft");

    const sam = await db.person.findFirstOrThrow({ where: { fullName: "Sam Ortiz" } });
    await db.changeSet.update({ where: { id: first.id }, data: { decisions: { people: { "sam ortis": `same:${sam.id}` } } } });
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
});
