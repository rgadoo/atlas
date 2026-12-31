/**
 * The admin forms' saves, against a scratch database (name must contain "edge").
 * Skipped unless EDGE_DATABASE_URL is set; see src/lib/portfolio.db.test.ts for the commands.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertEdgeDatabase } from "../../../scripts/edge-fixture";
import { saveApp, saveRoles, saveStack } from "./apps";
import { undoRun } from "@/lib/import/undo";
import { closePosition, deleteArea, deletePerson, deleteTechnology, fillPosition, renamePosition, saveArea, saveIntegration, savePerson, saveTechnology } from "./catalog";

const url = process.env.EDGE_DATABASE_URL;

describe.skipIf(!url)("admin forms", () => {
  let db: PrismaClient;
  let fin: string;
  let ops: string;

  const history = async (applicationId: string) =>
    (await db.change.findMany({ where: { applicationId }, orderBy: [{ createdAt: "asc" }, { field: "asc" }] })).map((c) => [c.field, c.oldValue, c.newValue]);
  const ok = <T,>(r: { error: string } | T): T => {
    if (r && typeof r === "object" && "error" in r && typeof r.error === "string") throw new Error(r.error);
    return r as T;
  };
  const newApp = async (code = "EXD", name = "Expense Desk") => ok(await saveApp(db, null, { code, name, areaId: fin, tier: "2", lifecycle: "active", sourcing: "in_house" })).id;

  beforeAll(async () => {
    assertEdgeDatabase(url!);
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => db?.$disconnect());

  beforeEach(async () => {
    await db.$executeRawUnsafe(
      `TRUNCATE TABLE signal, source_link, data_source, activity, change, change_set, note, assessment, integration, external_system, application_technology, technology, field_value, custom_field, saved_view, document, assignment, position, application, person, team, business_area RESTART IDENTITY CASCADE`,
    );
    fin = (await db.businessArea.create({ data: { name: "Finance", code: "FIN" } })).id;
    ops = (await db.businessArea.create({ data: { name: "Operations", code: "OPS" } })).id;
  });

  it("adds an app and records what it was given as one screen change set", async () => {
    const id = await newApp();
    const app = await db.application.findUniqueOrThrow({ where: { id } });
    expect([app.code, app.name, app.tier, app.lifecycle]).toEqual(["EXD", "Expense Desk", 2, "active"]);
    expect(await history(id)).toEqual(
      expect.arrayContaining([
        ["code", null, "EXD"],
        ["name", null, "Expense Desk"],
        ["tier", null, 2],
      ]),
    );
    const sets = await db.changeSet.findMany();
    expect(sets.map((s) => [s.source, s.status, s.actor])).toEqual([["screen", "applied", "Screen edit"]]);
  });

  it("saves only what changed, and refuses a code another app uses (any case)", async () => {
    const id = await newApp();
    await newApp("GLE", "Gift Ledger");
    expect(await saveApp(db, id, { code: "gle", name: "Expense Desk", areaId: fin })).toEqual({ error: "Gift Ledger already uses the code gle." });
    await db.change.deleteMany();
    ok(await saveApp(db, id, { code: "EXD", name: "Expense Desk", areaId: ops, tier: "2", lifecycle: "retiring", sourcing: "in_house" }));
    expect(await history(id)).toEqual([
      ["business_area", "Finance", "Operations"],
      ["lifecycle", "active", "retiring"],
    ]);
    // Saving again with nothing different records nothing.
    ok(await saveApp(db, id, { code: "EXD", name: "Expense Desk", areaId: ops, tier: "2", lifecycle: "retiring", sourcing: "in_house" }));
    expect(await history(id)).toHaveLength(2);
  });

  it("checks what was typed", async () => {
    expect(await saveApp(db, null, { code: "", name: "X", areaId: fin })).toEqual({ error: "Code can't be empty." });
    expect(await saveApp(db, null, { code: "A B", name: "X", areaId: fin })).toMatchObject({ error: expect.stringContaining("Code:") });
    expect(await saveApp(db, null, { code: "AB", name: "X", areaId: "nope" })).toEqual({ error: "Pick a business area." });
    expect(await saveApp(db, null, { code: "AB", name: "X", areaId: fin, tier: "9" })).toEqual({ error: "Importance is 1 to 5, or not set." });
  });

  it("archives and brings back an app", async () => {
    const id = await newApp();
    ok(await saveApp(db, id, { code: "EXD", name: "Expense Desk", areaId: fin, tier: "2", archived: "on" }));
    expect((await db.application.findUniqueOrThrow({ where: { id } })).archivedAt).not.toBeNull();
    ok(await saveApp(db, id, { code: "EXD", name: "Expense Desk", areaId: fin, tier: "2" }));
    expect((await db.application.findUniqueOrThrow({ where: { id } })).archivedAt).toBeNull();
    expect((await history(id)).filter(([f]) => f === "archived").map(([, , n]) => n)).toEqual([true, false]);
  });

  it("replaces who fills each role, opens a new position, keeps one primary per role", async () => {
    const id = await newApp();
    const ana = ok(await savePerson(db, null, { fullName: "Ana Lee" })).id;
    const ben = ok(await savePerson(db, null, { fullName: "Ben Ito" })).id;
    ok(
      await saveRoles(db, id, [
        { role: "developer", personId: ana, isPrimary: true },
        { role: "developer", personId: ben, isPrimary: true },
        { role: "dba", newPosition: "Senior DBA" },
      ]),
    );
    const rows = await db.assignment.findMany({ where: { applicationId: id }, include: { person: true, position: true }, orderBy: { createdAt: "asc" } });
    expect(rows.map((r) => [r.role, r.person?.fullName ?? r.position?.title, r.isPrimary])).toEqual([
      ["developer", "Ana Lee", true],
      ["developer", "Ben Ito", false],
      ["dba", "Senior DBA", false],
    ]);
    expect(await history(id)).toEqual(
      expect.arrayContaining([
        ["role.developer", null, ["Ana Lee (primary)", "Ben Ito"]],
        ["role.dba", null, ["Open position: Senior DBA"]],
      ]),
    );
    // Taking the open position off closes it, as nothing else points to it.
    ok(await saveRoles(db, id, [{ role: "developer", personId: ana, isPrimary: true }]));
    expect(await db.position.count()).toBe(0);
  });

  it("fills an open position: the person takes its place on every app", async () => {
    const a = await newApp();
    const b = await newApp("GLE", "Gift Ledger");
    const ana = ok(await savePerson(db, null, { fullName: "Ana Lee" })).id;
    ok(await saveRoles(db, a, [{ role: "dba", newPosition: "DBA" }]));
    const pos = await db.position.findFirstOrThrow();
    ok(await saveRoles(db, b, [{ role: "dba", positionId: pos.id }, { role: "dba", personId: ana }]));
    ok(await fillPosition(db, pos.id, ana));
    const rows = await db.assignment.findMany({ include: { person: true } });
    expect(rows.map((r) => [r.applicationId === a ? "EXD" : "GLE", r.person?.fullName, r.positionId]).sort()).toEqual([
      ["EXD", "Ana Lee", null],
      ["GLE", "Ana Lee", null],
    ]);
    expect((await db.position.findUniqueOrThrow({ where: { id: pos.id } })).status).toBe("filled");

    const lastUndo = async () => (await db.changeSet.findFirstOrThrow({ orderBy: { appliedAt: "desc" } })).id;
    await undoRun(db, await lastUndo());
    expect(await db.position.findUniqueOrThrow({ where: { id: pos.id } })).toMatchObject({ status: "open", filledByPersonId: null });
    expect(await db.assignment.count({ where: { positionId: pos.id } })).toBe(2);
    ok(await renamePosition(db, pos.id, { title: "Senior DBA" }));
    await undoRun(db, await lastUndo());
    expect((await db.position.findUniqueOrThrow({ where: { id: pos.id } })).title).toBe("DBA");
    ok(await fillPosition(db, pos.id, ana));
  });

  it("closing a position takes it off every app", async () => {
    const a = await newApp();
    ok(await saveRoles(db, a, [{ role: "analyst", newPosition: "Analyst" }]));
    ok(await closePosition(db, (await db.position.findFirstOrThrow()).id));
    expect(await db.assignment.count()).toBe(0);
    expect(await history(a)).toEqual(expect.arrayContaining([["role.analyst", ["Open position: Analyst"], null]]));
  });

  it("renaming a person is recorded on the apps they are on; removing someone on an app is refused", async () => {
    const id = await newApp();
    const ana = ok(await savePerson(db, null, { fullName: "Ana Lee", team: "Platform" })).id;
    ok(await saveRoles(db, id, [{ role: "business_owner", personId: ana, isPrimary: true }]));
    ok(await savePerson(db, ana, { fullName: "Ana Lee-Park", team: "platform" }));
    expect(await db.team.count()).toBe(1);
    expect(await history(id)).toEqual(expect.arrayContaining([["role.business_owner", ["Ana Lee (primary)"], ["Ana Lee-Park (primary)"]]]));
    // Neither a new app nor a renamed person has anything on the app to put back, so no undo is offered.
    expect((await db.changeSet.findMany({ orderBy: { appliedAt: "asc" } })).map((s) => s.undo !== null)).toEqual([false, true, false]);
    expect(await deletePerson(db, ana)).toMatchObject({ error: expect.stringContaining("still on an app") });
    expect(await savePerson(db, null, { fullName: "X", email: "not-an-email" })).toEqual({ error: "That email address doesn't look right." });
  });

  it("sets the stack and the upgrade target", async () => {
    const id = await newApp();
    const net = ok(await saveTechnology(db, null, { name: ".NET 6", category: "framework", supportEnd: "2024-11-12" })).id;
    const net8 = ok(await saveTechnology(db, null, { name: ".NET 8", category: "framework" })).id;
    const tech = await db.technology.findUniqueOrThrow({ where: { id: net } });
    expect([tech.family, tech.version, tech.datesSource]).toEqual([".NET", "6", "manual"]);
    ok(await saveStack(db, id, [net, net, "junk"], net8));
    const stack = await db.applicationTechnology.findMany({ where: { applicationId: id }, include: { technology: true } });
    expect(stack.map((s) => [s.technology.name, s.status]).sort()).toEqual([
      [".NET 6", "current"],
      [".NET 8", "target"],
    ]);
    expect(await history(id)).toEqual(expect.arrayContaining([["stack", null, [".NET 6"]]]));
    expect(await deleteTechnology(db, net)).toMatchObject({ error: expect.stringContaining("still uses") });
    expect(await saveTechnology(db, null, { name: ".net 6", category: "framework" })).toEqual({ error: ".net 6 is already in the list." });
    expect(await saveTechnology(db, null, { name: "Y", category: "framework", supportEnd: "2024-02-30" })).toEqual({ error: "End of support isn't a real date." });
  });

  it("renames, orders and removes business areas", async () => {
    const id = await newApp();
    ok(await saveArea(db, fin, { name: "Finance & Planning", code: "FIN", color: "#112233" }));
    expect(await history(id)).toEqual(expect.arrayContaining([["business_area", "Finance", "Finance & Planning"]]));
    const hr = ok(await saveArea(db, null, { name: "People", code: "HR" })).id;
    expect((await db.businessArea.findUniqueOrThrow({ where: { id: hr } })).sortOrder).toBe(1);
    expect(await saveArea(db, null, { name: "people", code: "PPL" })).toEqual({ error: "There is already an area called people." });
    expect(await deleteArea(db, fin)).toMatchObject({ error: expect.stringContaining("still belong") });
    ok(await deleteArea(db, hr));
    expect(await db.businessArea.count()).toBe(2);
  });

  it("adds an integration to a new outside system and notes it on the app", async () => {
    const id = await newApp();
    const flow = ok(await saveIntegration(db, null, { from: `app:${id}`, to: "new", toNew: "State Bank", method: "sftp", frequency: "Nightly", ownerTeam: "Platform" }));
    const saved = await db.integration.findUniqueOrThrow({ where: { id: flow.id }, include: { toExternal: true, ownerTeam: true } });
    expect([saved.toExternal?.name, saved.method, saved.ownerTeam?.name]).toEqual(["State Bank", "sftp", "Platform"]);
    expect((await db.activity.findFirstOrThrow({ where: { applicationId: id, summary: { startsWith: "Integration" } } })).summary).toBe("Integration added: Expense Desk → State Bank");
    expect(await saveIntegration(db, null, { from: `app:${id}`, to: `app:${id}`, method: "file" })).toEqual({ error: "It can't send to itself. Pick a different end." });
    expect(await saveIntegration(db, null, { from: "new", fromNew: "A", to: "new", toNew: "B", method: "file" })).toEqual({ error: "At least one end should be one of our apps." });
    // Nothing from the refused saves was kept.
    expect(await db.externalSystem.count()).toBe(1);
    // Moving the app end: the app it left hears about it too.
    const other = await newApp("ORC", "Order Center");
    ok(await saveIntegration(db, flow.id, { from: `app:${other}`, to: `ext:${saved.toExternalId}`, method: "sftp" }));
    expect((await db.activity.findFirstOrThrow({ where: { applicationId: id, summary: { startsWith: "Integration moved" } } })).summary).toBe("Integration moved away: now Order Center → State Bank");
    expect(await db.activity.count({ where: { applicationId: other, summary: "Integration updated: Order Center → State Bank" } })).toBe(1);
  });
});
