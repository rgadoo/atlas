/**
 * Adding things where they are used, answering one fact for many apps, and the places data comes from.
 * Skipped unless EDGE_DATABASE_URL is set; see src/lib/portfolio.db.test.ts for the commands.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertEdgeDatabase } from "../../../scripts/edge-fixture";
import { applyRun } from "../import/apply";
import { guessColumns } from "../import/fields";
import { saveAnswers } from "./answers";
import { archiveApp, saveApp, saveRoles, saveStack } from "./apps";
import { copyOf, deleteFeed, feedForFile, feedName, isDue, saveFeed } from "./feeds";

const url = process.env.EDGE_DATABASE_URL;

describe.skipIf(!url)("entering data", () => {
  let db: PrismaClient;
  let fin: string;
  let a: string;
  let b: string;
  const ok = <T,>(r: { error: string } | T): T => {
    if (r && typeof r === "object" && "error" in r && typeof r.error === "string") throw new Error(r.error);
    return r as T;
  };

  beforeAll(() => {
    assertEdgeDatabase(url!);
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => db?.$disconnect());
  beforeEach(async () => {
    await db.$executeRawUnsafe(
      `TRUNCATE TABLE data_feed, signal, source_link, data_source, activity, change, change_set, note, assessment, integration, external_system, application_technology, technology, field_value, custom_field, saved_view, document, assignment, position, application, person, team, business_area RESTART IDENTITY CASCADE`,
    );
    fin = (await db.businessArea.create({ data: { name: "Finance", code: "FIN" } })).id;
    const app = async (code: string, name: string) => ok(await saveApp(db, null, { code, name, areaId: fin, tier: "2", lifecycle: "active", sourcing: "in_house" })).id;
    a = await app("EXD", "Expense Desk");
    b = await app("GLE", "Gift Ledger");
  });

  it("adds someone new from an app's form, and reuses a known person whatever the spelling", async () => {
    await db.person.create({ data: { fullName: "Sam Ortiz" } });
    ok(await saveRoles(db, a, [{ role: "developer", newPerson: "sam  ORTIZ", isPrimary: true }, { role: "analyst", newPerson: "Dana Nguyen", isPrimary: false }]));
    const on = await db.assignment.findMany({ where: { applicationId: a }, include: { person: true }, orderBy: { role: "asc" } });
    expect(on.map((x) => x.person!.fullName).sort()).toEqual(["Dana Nguyen", "Sam Ortiz"]);
    expect(await db.person.count()).toBe(2);
  });

  it("adds technology typed on an app, once", async () => {
    ok(await saveStack(db, a, ["new-1"], null, [{ ref: "new-1", name: "Redis 7", category: "database" }]));
    ok(await saveStack(db, b, ["new-1"], null, [{ ref: "new-1", name: "redis 7", category: "database" }]));
    expect(await db.technology.count()).toBe(1);
    expect(await db.applicationTechnology.count()).toBe(2);
  });

  it("archives and brings back an app", async () => {
    expect(ok(await archiveApp(db, a, true))).toEqual({ code: "EXD" });
    expect((await db.application.findUniqueOrThrow({ where: { id: a } })).archivedAt).not.toBeNull();
    ok(await archiveApp(db, a, false));
    expect((await db.application.findUniqueOrThrow({ where: { id: a } })).archivedAt).toBeNull();
  });

  it("answers one fact for many apps, crediting the source", async () => {
    const field = await db.customField.create({ data: { key: "vendor_access", label: "Vendor access", type: "yes_no" } });
    const feed = ok(await saveFeed(db, null, { name: "Monthly call", kind: "person" })).id;
    const answers = [{ id: a, value: "Yes" }, { id: b, value: "No" }];
    expect(ok(await saveAnswers(db, "x.vendor_access", answers, "monthly CALL"))).toEqual({ changed: 2 });
    expect((await db.fieldValue.findMany({ where: { fieldId: field.id } })).map((v) => v.source)).toEqual(["Monthly call", "Monthly call"]);
    expect(await db.changeSet.count({ where: { feedId: feed } })).toBe(1);
    ok(await saveAnswers(db, "x.vendor_access", [{ id: a, value: "" }], ""));
    expect(await db.fieldValue.count()).toBe(1);
  });

  it("saves all answers or none, and says which app is wrong", async () => {
    await db.customField.create({ data: { key: "review", label: "Review", type: "date" } });
    expect(await saveAnswers(db, "x.review", [{ id: a, value: "2026-12-01" }, { id: b, value: "soon" }], "")).toEqual({ error: expect.stringContaining("Gift Ledger") });
    expect(await db.fieldValue.count()).toBe(0);
    expect(await saveAnswers(db, "lifecycle", [{ id: a, value: "nonsense" }], "")).toEqual({ error: expect.stringContaining("Expense Desk") });
    ok(await saveAnswers(db, "tier", [{ id: a, value: "" }], ""));
    expect((await db.application.findUniqueOrThrow({ where: { id: a } })).tier).toBeNull();
    expect(await saveAnswers(db, "x.gone", [{ id: a, value: "x" }], "")).toHaveProperty("error");
    await archiveApp(db, b, true);
    expect(await saveAnswers(db, "tier", [{ id: b, value: "1" }], "")).toHaveProperty("error");
  });

  it("makes an imported file a source once, and leaves unnamed pasted rows out", async () => {
    const run = (fileName: string, feedId: string | null = null) => {
      const rows = [["Application Name", "Application Tier"], ["Expense Desk", String(1 + Math.floor(Math.random() * 3))]];
      return db.changeSet.create({ data: { fileName, feedId, rows: [{ name: "S", rows }], columnMap: { sheet: 0, headerRow: 0, columns: guessColumns(rows[0]!) }, decisions: {} } });
    };
    for (const f of ["security-tracker.xlsx", "Security_Tracker.csv", "Pasted rows"]) await applyRun(db, (await run(f)).id);
    expect((await db.dataFeed.findMany({ include: { _count: { select: { changeSets: true } } } })).map((f) => [f.name, f._count.changeSets])).toEqual([["security tracker", 2]]);
    const chosen = ok(await saveFeed(db, null, { name: "Vendors", kind: "spreadsheet" })).id;
    await applyRun(db, (await run("copy (3).xlsx", chosen)).id);
    expect(await db.dataFeed.count()).toBe(2);
    expect(await saveFeed(db, null, { name: "VENDORS" })).toHaveProperty("error");
    // Removing a source keeps its imports.
    ok(await deleteFeed(db, chosen));
    expect(await db.changeSet.count({ where: { source: "import" } })).toBe(4);
    expect(await db.$transaction((tx) => feedForFile(tx, null))).toBeNull();
  });
});

describe("sources", () => {
  it("names a file the way people would", () => {
    expect(feedName("security-tracker_v2.xlsx")).toBe("security tracker v2");
    expect([copyOf("security tracker v2"), copyOf("Security tracker (3)"), copyOf("security tracker 2026 12 01 final"), copyOf("windows 2019")]).toEqual(["security tracker", "security tracker", "security tracker", "windows 2019"]);
    expect(feedName("  On--call  list.csv")).toBe("On call list");
  });
  it("says when one is due", () => {
    const now = new Date("2026-12-30T00:00:00Z");
    expect(isDue({ refreshDays: null }, null, now)).toBe(false);
    expect(isDue({ refreshDays: 30 }, null, now)).toBe(true);
    expect(isDue({ refreshDays: 30 }, new Date("2026-12-10T00:00:00Z"), now)).toBe(false);
    expect(isDue({ refreshDays: 7 }, new Date("2026-12-10T00:00:00Z"), now)).toBe(true);
  });
});
