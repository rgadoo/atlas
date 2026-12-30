/**
 * People working at the same time, and things that must never be lost or half saved.
 * Skipped unless EDGE_DATABASE_URL is set; see src/lib/portfolio.db.test.ts for the commands.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertEdgeDatabase } from "../../../scripts/edge-fixture";
import { loadCatalog } from "../../../prisma/catalog";
import { databaseState } from "../../../prisma/seed-guard";
import { applyRun } from "../import/apply";
import { saveAnswers } from "./answers";
import { detailsStamp, rolesStamp, saveApp, saveRoles, saveStack, stackStamp } from "./apps";
import { fillPosition, savePerson } from "./catalog";
import { saveDocument, saveFiles } from "./documents";
import { saveFacts } from "./facts";

const url = process.env.EDGE_DATABASE_URL;

describe.skipIf(!url)("working at the same time", () => {
  let db: PrismaClient;
  let fin: string;
  let a: string;
  let b: string;
  const ok = <T,>(r: { error: string } | T): T => {
    if (r && typeof r === "object" && "error" in r && typeof r.error === "string") throw new Error(r.error);
    return r as T;
  };
  const DETAILS = { tier: "2", lifecycle: "active", sourcing: "in_house" };
  const person = (fullName: string) => db.person.create({ data: { fullName } });
  const MOVED = expect.stringContaining("Someone else changed this");

  beforeAll(() => {
    assertEdgeDatabase(url!);
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => db?.$disconnect());
  beforeEach(async () => {
    await db.$executeRawUnsafe(
      `TRUNCATE TABLE setting, data_feed, signal, source_link, data_source, activity, change, change_set, note, assessment, integration, external_system, application_technology, technology, field_value, custom_field, saved_view, document, assignment, position, application, person, team, business_area RESTART IDENTITY CASCADE`,
    );
    fin = (await db.businessArea.create({ data: { name: "Finance", code: "FIN" } })).id;
    a = ok(await saveApp(db, null, { code: "EXD", name: "Expense Desk", areaId: fin, ...DETAILS })).id;
    b = ok(await saveApp(db, null, { code: "GLE", name: "Grants Ledger", areaId: fin, ...DETAILS })).id;
  });

  it("keeps tiers 4 and 5", async () => {
    for (const tier of ["4", "5"]) {
      ok(await saveApp(db, a, { code: "EXD", name: "Expense Desk", areaId: fin, ...DETAILS, tier }));
      expect((await db.application.findUniqueOrThrow({ where: { id: a } })).tier).toBe(Number(tier));
    }
  });

  it("doesn't let one person's list of people undo another's", async () => {
    const [sam, uma] = [await person("Sam Ortiz"), await person("Uma Patel")];
    const opened = rolesStamp([]);
    ok(await saveRoles(db, a, [{ role: "developer", personId: sam.id }], opened));
    expect(await saveRoles(db, a, [{ role: "dba", personId: uma.id }], opened)).toEqual({ error: MOVED });
    expect(await db.assignment.count()).toBe(1);
    ok(await saveRoles(db, a, [{ role: "dba", personId: uma.id }], rolesStamp(await db.assignment.findMany())));
  });

  it("lets only one of two saves made at the same moment through", async () => {
    const people = await Promise.all(["Sam Ortiz", "Uma Patel"].map(person));
    const r = await Promise.all(people.map((p) => saveRoles(db, a, [{ role: "developer", personId: p.id }], rolesStamp([]))));
    expect(r.filter((x) => x.error)).toEqual([{ error: MOVED }]);
    expect(await db.assignment.count()).toBe(1);
  });

  it("notices changed details and technology", async () => {
    const row = await db.application.findUniqueOrThrow({ where: { id: a } });
    const was = detailsStamp({ ...row, areaId: row.businessAreaId });
    ok(await saveApp(db, a, { code: "EXD", name: "Expenses", areaId: fin, ...DETAILS, was }));
    expect(await saveApp(db, a, { code: "EXD", name: "Expense Desk", areaId: fin, ...DETAILS, was })).toEqual({ error: MOVED });
    const added = [{ ref: "new:1", name: "Redis 7", category: "database" }];
    ok(await saveStack(db, a, ["new:1"], null, added, stackStamp([])));
    expect(await saveStack(db, a, [], null, [], stackStamp([]))).toEqual({ error: MOVED });
  });

  it("keeps a fact somebody else answered, unless both changed it", async () => {
    for (const key of ["mfa", "vpn"]) await db.customField.create({ data: { key, label: key.toUpperCase(), type: "yes_no" } });
    const was = JSON.stringify({ mfa: "", vpn: "" });
    ok(await saveFacts(db, a, { "x.mfa": "Yes", "x.vpn": "", was }));
    ok(await saveFacts(db, a, { "x.mfa": "", "x.vpn": "No", was }));
    expect((await db.fieldValue.findMany({ orderBy: { value: "asc" } })).map((v) => v.value)).toEqual(["No", "Yes"]);
    expect(await saveFacts(db, a, { "x.mfa": "No", "x.vpn": "", was })).toEqual({ error: expect.stringContaining("MFA: Someone else") });
    expect(await saveAnswers(db, "x.mfa", [{ id: a, value: "No", was: "" }], "")).toEqual({ error: expect.stringContaining("Expense Desk: Someone else") });
    expect(await saveAnswers(db, "tier", [{ id: a, value: "1", was: "2" }], "")).toEqual({ changed: 1 });
  });

  it("gives an open position to one person only", async () => {
    const people = await Promise.all(["Sam Ortiz", "Uma Patel"].map(person));
    ok(await saveRoles(db, a, [{ role: "developer", newPosition: "Developer" }]));
    const pos = await db.position.findFirstOrThrow();
    const r = await Promise.all(people.map((p) => fillPosition(db, pos.id, p.id)));
    expect(r.filter((x) => x.error)).toHaveLength(1);
    const now = await db.position.findUniqueOrThrow({ where: { id: pos.id } });
    expect((await db.assignment.findFirstOrThrow()).personId).toBe(now.filledByPersonId);
    expect(await db.activity.count({ where: { summary: { contains: "filled the open" } } })).toBe(1);
  });

  it("records a change to the data an app holds and to its upgrade target", async () => {
    expect(ok(await saveApp(db, a, { code: "EXD", name: "Expense Desk", areaId: fin, ...DETAILS, dataTags: "PII" })).changed).toBe(true);
    ok(await saveStack(db, a, [], "new:1", [{ ref: "new:1", name: "PostgreSQL 17", category: "database" }]));
    const log = await db.change.findMany({ where: { applicationId: a, field: { in: ["data_tags", "target"] } }, orderBy: { field: "asc" } });
    expect(log.map((c) => [c.field, c.newValue])).toEqual([["data_tags", ["PII"]], ["target", ["PostgreSQL 17"]]]);
  });

  it("leaves nothing behind when a technology save fails", async () => {
    const r = await saveStack(db, a, ["new:1", "00000000-0000-4000-8000-000000000000"], null, [{ ref: "new:1", name: "Redis 7", category: "database" }]);
    expect(r.error).toContain("was removed");
    expect(await db.technology.count()).toBe(0);
  });

  it("tells names apart that differ in _ or .", async () => {
    ok(await savePerson(db, null, { fullName: "John Smith", email: "john.smith@example.org" }));
    ok(await savePerson(db, null, { fullName: "John Smith", email: "john_smith@example.org" }));
    expect(await savePerson(db, null, { fullName: "J", email: "JOHN_SMITH@example.org" })).toEqual({ error: "John Smith already has that email address." });
  });

  it("lets an app with long imported text be edited", async () => {
    const description = `${"Long. ".repeat(400)}\nEnd`;
    await db.application.update({ where: { id: a }, data: { code: "A-CODE-LONGER-THAN-16", description } });
    ok(await saveApp(db, a, { code: "A-CODE-LONGER-THAN-16", name: "Expense Desk", areaId: fin, ...DETAILS, tier: "1", description: description.replace("\n", "\r\n") }));
    expect((await db.change.findMany({ where: { changeSet: { source: "screen" }, field: "description" } })).length).toBe(0);
  });

  const file = (body: string, applicationId = "", path = "README.md") => JSON.stringify([{ path, title: "Readme", body, applicationId }]);
  it("keeps a README for each app, and the app and title a document was given since", async () => {
    ok(await saveFiles(db, file("About A", a), {}));
    expect(ok(await saveFiles(db, file("About B", b), {}))).toMatchObject({ added: 1, replaced: 0 });
    expect(await db.document.count({ where: { archivedAt: null } })).toBe(2);
    expect(ok(await saveFiles(db, file("About A, newer", a), {}))).toMatchObject({ added: 0, replaced: 1 });

    ok(await saveFiles(db, file("Loose", "", "notes.md"), {}));
    const loose = await db.document.findFirstOrThrow({ where: { sourceFile: "notes.md" } });
    ok(await saveDocument(db, loose.id, { title: "My title", body: "Loose", applicationId: a, kind: "note" }));
    expect(ok(await saveFiles(db, file("Loose", "", "notes.md"), {}))).toMatchObject({ same: 1 });
    expect(ok(await saveFiles(db, file("Loose, newer", "", "notes.md"), {}))).toMatchObject({ replaced: 1 });
    expect((await db.document.findFirstOrThrow({ where: { sourceFile: "notes.md", archivedAt: null } })).applicationId).toBe(a);
  });

  it("applies two imports of the same new apps one after the other", async () => {
    const rows = [["Name", "Area"], ["Vendor Portal", "Finance"]];
    const run = () => db.changeSet.create({ data: { source: "import", actor: "t", fileName: "apps.xlsx", rows: [{ name: "Apps", rows }], columnMap: { sheet: 0, headerRow: 0, columns: ["name", "area"] } } });
    const runs = [await run(), await run()];
    const r = await Promise.all(runs.map((x) => applyRun(db, x.id)));
    expect(r.map((x) => x.added).sort()).toEqual([0, 1]);
  });

  it("doesn't bring back catalog technology that was renamed or removed", async () => {
    await loadCatalog(db);
    await db.technology.update({ where: { name: "On-premises" }, data: { name: "Our data centre", aliases: [] } });
    await db.technology.delete({ where: { name: "AWS" } });
    expect(await loadCatalog(db)).toMatchObject({ technologies: 0, aliases: 0 });
    expect(await db.technology.count({ where: { name: { in: ["On-premises", "AWS"] } } })).toBe(0);
    // Starting over gives the whole list again.
    await db.technology.deleteMany();
    expect((await loadCatalog(db)).technologies).toBeGreaterThan(20);
  });

  it("never takes a database with somebody's own things for the sample", async () => {
    const sample = { apps: ["EXD", "GLE"], areas: ["FIN"], teams: [], technologies: ["AWS"], externals: [], positions: [] };
    await db.changeSet.deleteMany();
    expect(await databaseState(db, sample)).toBe("partial-sample");
    const doc = ok(await saveDocument(db, null, { body: "Notes" })).id;
    expect(await databaseState(db, sample)).toBe("real");
    await db.document.delete({ where: { id: doc } });
    const field = await db.customField.create({ data: { key: "mfa", label: "MFA", type: "yes_no" } });
    expect(await databaseState(db, sample)).toBe("real");
    await db.customField.delete({ where: { id: field.id } });
    ok(await saveApp(db, a, { code: "EXD", name: "Expense Desk", areaId: fin, ...DETAILS, tier: "1" }));
    expect(await databaseState(db, sample)).toBe("real");
    await db.$executeRawUnsafe(`TRUNCATE TABLE change_set, application, business_area CASCADE`);
    expect(await databaseState(db, sample)).toBe("empty");
  });
});
