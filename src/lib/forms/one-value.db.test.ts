/**
 * Changing one thing at a time on an app's page. Skipped unless EDGE_DATABASE_URL is set; see
 * src/lib/portfolio.db.test.ts for the commands.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { READINESS, readinessMetric } from "@/lib/metrics";
import { assertEdgeDatabase } from "../../../scripts/edge-fixture";
import { undoRun } from "@/lib/import/undo";
import { relinked } from "@/lib/portfolio";
import { rolesStamp, saveApp, saveRoles } from "./apps";
import { saveIntegration } from "./catalog";
import { saveDocument } from "./documents";
import { MOVED } from "./common";
import { saveValue } from "./one-value";
import { removeNote, reviewStamp, saveCheck, saveNote, saveReview } from "./review";

const url = process.env.EDGE_DATABASE_URL;
const NOBODY = "00000000-0000-4000-8000-000000000000";

describe.skipIf(!url)("one value at a time", () => {
  let db: PrismaClient;
  let app: string;
  let other: string;
  const row = () => db.application.findUniqueOrThrow({ where: { id: app }, include: { businessArea: true, facts: true, sourceLinks: { where: { status: "linked" } } } });
  const save = (key: string, value: string, was?: string, confirm?: boolean) => saveValue(db, app, key, { value, was, confirm });

  beforeAll(() => {
    assertEdgeDatabase(url!);
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => db?.$disconnect());
  beforeEach(async () => {
    await db.$executeRawUnsafe(`TRUNCATE TABLE setting, document, integration, external_system, data_feed, signal, source_link, data_source, activity, change, change_set, note, assessment, field_value, custom_field, assignment, position, application, person, team, business_area RESTART IDENTITY CASCADE`);
    const area = await db.businessArea.create({ data: { name: "Finance", code: "FIN" } });
    other = (await db.businessArea.create({ data: { name: "Sales", code: "SAL" } })).id;
    app = (await db.application.create({ data: { code: "EXD", name: "Expense Desk", description: "Old", tier: 2, dataTags: ["PII"], businessAreaId: area.id } })).id;
    await db.application.create({ data: { code: "BHB", name: "Billing Hub", businessAreaId: area.id } });
  });

  it("saves every kind of value, each as one entry in the history", async () => {
    await db.customField.create({ data: { key: "backup", label: "Backup", groupName: "Safety", type: "yes_no", options: [] } });
    const all: [string, string, string, string][] = [
      ["name", "Expenses", "Expense Desk", "name"],
      ["description", "What it does\r\nand for whom", "Old", "description"],
      ["area", other, (await row()).businessAreaId, "business_area"],
      ["tier", "", "2", "tier"],
      ["lifecycle", "retiring", "active", "lifecycle"],
      ["sourcing", "vendor", "in_house", "sourcing"],
      ["data", "PII, Payments, pii", "PII", "data_tags"],
      ["repository", "https://github.com/acme/exd", "", "link.repository"],
      ["pipeline", "exd/main", "", "link.pipeline"],
      ["security", "EXD profile", "", "link.security_profile"],
      ["x.backup", "yes", "", "x.backup"],
    ];
    for (const [key, value, was] of all) expect(await save(key, value, was), key).toEqual({ code: "EXD", moved: false, changed: true });
    expect((await db.change.findMany({ orderBy: { createdAt: "asc" } })).map((c) => c.field)).toEqual(all.map((a) => a[3]));
    const now = await row();
    expect(now).toMatchObject({ name: "Expenses", description: "What it does\nand for whom", tier: null, lifecycle: "retiring", sourcing: "vendor", dataTags: ["PII", "Payments"], businessArea: { name: "Sales" } });
    expect(now.sourceLinks.map((l) => l.externalRef).sort()).toEqual(["EXD profile", "acme/exd", "exd/main"]);
    expect(now.facts[0]!.value).toBe("Yes");
  });

  it("a new code says the page moved, and must be free", async () => {
    expect(await save("code", "bhb")).toEqual({ error: expect.stringContaining("Billing Hub already uses the code") });
    expect(await save("code", "new")).toEqual({ error: expect.stringContaining("Pick another code") });
    expect(await save("code", "EX2", "EXD")).toEqual({ code: "EX2", moved: true, changed: true });
    expect(await save("code", "EX2", "EX2")).toEqual({ code: "EX2", moved: false, changed: false });
  });

  it("changes one link and leaves the others linked", async () => {
    await save("repository", "acme/exd");
    await save("pipeline", "exd/main");
    await save("pipeline", "", "exd/main");
    expect((await row()).sourceLinks.map((l) => l.externalRef)).toEqual(["acme/exd"]);
  });

  it("stops when somebody else changed the same value, and only then", async () => {
    await db.customField.create({ data: { key: "owner", label: "Owner", groupName: "Safety", type: "text", options: [] } });
    for (const [key, theirs, mine, was] of [["name", "Theirs", "Mine", "Expense Desk"], ["data", "A", "B", "PII"], ["tier", "1", "3", "2"], ["pipeline", "a", "b", ""], ["x.owner", "Ana", "Ben", ""]] as const) {
      await save(key, theirs, was);
      expect(await save(key, mine, was), key).toEqual({ error: expect.stringContaining(MOVED) });
    }
    expect(await save("description", "Mine", "Old")).toMatchObject({ changed: true });
  });

  it("reads a browser's line breaks as the same text", async () => {
    await db.customField.create({ data: { key: "how", label: "How", groupName: "Safety", type: "long_text", options: [] } });
    await save("x.how", "One\r\nTwo", "");
    expect(await save("x.how", "One\r\nTwo\r\nThree", "One\r\nTwo")).toMatchObject({ changed: true });
  });

  it("brings back a cleared answer, and takes a system that was archived as none", async () => {
    await db.customField.create({ data: { key: "owner", label: "Owner", groupName: "Safety", type: "text", options: [] } });
    await save("x.owner", "Ana", "");
    await save("x.owner", "", "Ana");
    const last = await db.changeSet.findFirstOrThrow({ orderBy: { appliedAt: "desc" } });
    await undoRun(db, last.id);
    expect((await row()).facts.map((f) => f.value)).toEqual(["Ana"]);

    const parent = await db.application.findUniqueOrThrow({ where: { code: "BHB" } });
    await save("parent", parent.id, "");
    await db.application.update({ where: { id: parent.id }, data: { archivedAt: new Date() } });
    const next = await db.application.create({ data: { code: "NXT", name: "Next Hub", businessAreaId: other } });
    expect(await save("parent", next.id, "")).toMatchObject({ changed: true });
  });

  it("keeps an answer that is still right, with today's date", async () => {
    const field = await db.customField.create({ data: { key: "owner", label: "Owner", groupName: "Safety", type: "text", options: [] } });
    await db.fieldValue.create({ data: { fieldId: field.id, applicationId: app, value: "Ana", source: "old.xlsx", asOf: new Date("2026-01-01") } });
    expect(await save("x.owner", "Ana", "Ana")).toMatchObject({ changed: false });
    expect((await row()).facts[0]!.source).toBe("old.xlsx");
    expect(await save("x.owner", "Ana", "Ana", true)).toMatchObject({ changed: true });
    expect((await row()).facts[0]!.asOf.getTime()).toBeGreaterThan(new Date("2026-01-01").getTime());
  });

  it("says what is wrong without naming the app, and changes nothing", async () => {
    expect(await save("name", " ")).toEqual({ error: "Name can't be empty." });
    expect(await save("tier", "9")).toEqual({ error: "Pick one of the answers on the list." });
    expect(await save("lifecycle", "")).toEqual({ error: "Pick one of the answers on the list." });
    expect(await save("repository", "not a repo")).toEqual({ error: expect.stringContaining("org/repo") });
    expect(await save("x.gone", "1")).toEqual({ error: expect.stringContaining("no longer kept") });
    expect(await save("archivedAt", "2026-01-01")).toEqual({ error: "This can't be changed here." });
    expect(await saveValue(db, NOBODY, "name", { value: "X" })).toEqual({ error: "This app no longer exists." });
    expect(await db.change.count()).toBe(0);
  });

  it("two people can each change a different role; the same role is protected", async () => {
    const [ana, ben] = [await db.person.create({ data: { fullName: "Ana" } }), await db.person.create({ data: { fullName: "Ben" } })];
    const none = rolesStamp([]);
    expect(await saveRoles(db, app, [{ role: "dba", personId: ana.id }], none, "dba")).toEqual({ changed: true });
    expect(await saveRoles(db, app, [{ role: "developer", personId: ben.id }], none, "developer")).toEqual({ changed: true });
    expect((await db.assignment.findMany()).map((a) => a.role).sort()).toEqual(["dba", "developer"]);
    expect(await saveRoles(db, app, [{ role: "dba", personId: ben.id }], none, "dba")).toEqual({ error: MOVED });
    expect(await saveRoles(db, app, [{ role: "analyst", personId: ben.id }], undefined, "dba")).toEqual({ error: "Only one role can be saved here." });
    expect(await saveRoles(db, app, [], undefined, "boss")).toEqual({ error: "Unknown role." });
    expect(await saveRoles(db, app, [], undefined, "dba")).toEqual({ changed: true });
    expect((await db.assignment.findMany()).map((a) => a.role)).toEqual(["developer"]);
  });

  it("a review on the same day corrects the last one; a later one keeps it", async () => {
    const today = new Date("2026-12-30T10:00:00Z");
    const r = { assessedOn: "2026-12-01", knowledgeScore: "40", timeDecision: "invest", assessedBy: "Ana", summary: "" };
    expect(await saveReview(db, app, { ...r, was: "none" }, today)).toEqual({});
    expect(await saveReview(db, app, { ...r, was: "none", knowledgeScore: "50" }, today)).toEqual({ error: MOVED });
    const was = reviewStamp(await db.assessment.findFirst());
    expect(await saveReview(db, app, { ...r, was, knowledgeScore: "50" }, today)).toEqual({});
    expect(await db.assessment.count()).toBe(1);
    expect(await saveReview(db, app, { ...r, assessedOn: "2026-12-30", timeDecision: "" }, today)).toEqual({});
    expect(await db.assessment.count()).toBe(2);
    expect(await saveReview(db, app, r, today)).toEqual({ error: expect.stringContaining("already a later review") });
    for (const bad of [{ assessedOn: "" }, { assessedOn: "2027-06-01" }, { knowledgeScore: "101" }, { knowledgeScore: "x" }, { timeDecision: "sell" }]) expect(await saveReview(db, app, { ...r, assessedOn: "2026-12-30", ...bad }, today), JSON.stringify(bad)).toHaveProperty("error", expect.any(String));
  });

  it("the newest checklist answer counts, and the older ones stay", async () => {
    const item = READINESS[0].key;
    expect(await saveCheck(db, app, { item, status: "risk", note: "" }, new Date("2026-12-01"))).toEqual({});
    expect(await saveCheck(db, app, { item, status: "ok", note: "Done in March" }, new Date("2026-12-02"))).toEqual({});
    expect((await db.signal.findMany({ orderBy: { capturedAt: "asc" } })).map((s) => [s.metric, s.status, s.valueText])).toEqual([[readinessMetric(item), "risk", "missing"], [readinessMetric(item), "ok", "Done in March"]]);
    expect(await saveCheck(db, app, { item: "nope", status: "ok" })).toHaveProperty("error");
    expect(await saveCheck(db, app, { item, status: "great" })).toHaveProperty("error");
  });

  it("adds, changes and removes a short note, only on its own app", async () => {
    expect(await saveNote(db, app, { kind: "risk", body: "One\nTwo" })).toEqual({});
    const n = await db.note.findFirstOrThrow();
    expect(await saveNote(db, app, { id: n.id, kind: "question", body: "Who?", was: "risk|One\nTwo" })).toEqual({});
    expect(await saveNote(db, app, { id: n.id, kind: "risk", body: "Mine", was: "risk|One\nTwo" })).toEqual({ error: MOVED });
    expect(await saveNote(db, app, { kind: "risk", body: "" })).toHaveProperty("error");
    const billing = (await db.application.findUniqueOrThrow({ where: { code: "BHB" } })).id;
    expect(await removeNote(db, billing, n.id)).toHaveProperty("error");
    expect(await removeNote(db, app, n.id)).toEqual({});
    expect(await removeNote(db, app, n.id)).toHaveProperty("error");
    expect(await db.note.count()).toBe(0);
  });

  const lastSet = async () => (await db.changeSet.findFirstOrThrow({ where: { status: "applied", NOT: { actor: "Undo" } }, orderBy: { appliedAt: "desc" } })).id;

  it("undoes reviews, readiness answers, notes and integrations, and says so in the history", async () => {
    const today = new Date("2026-12-09T12:00:00Z");
    const review = { assessedOn: "2026-12-01", knowledgeScore: "60", timeDecision: "invest", assessedBy: "Ana", summary: "Fine" };
    expect(await saveReview(db, app, review, today)).toEqual({});
    expect(await saveReview(db, app, { ...review, summary: "Oops" }, today)).toEqual({});
    expect((await undoRun(db, await lastSet())).kept).toEqual([]);
    expect(await db.assessment.findMany()).toMatchObject([{ summary: "Fine", knowledgeScore: 60 }]);

    const item = READINESS[0]!.key;
    await saveCheck(db, app, { item, status: "ok", note: "" });
    await saveCheck(db, app, { item, status: "risk", note: "" });
    await undoRun(db, await lastSet());
    expect((await db.signal.findMany({ where: { metric: readinessMetric(item) } })).map((s) => s.status)).toEqual(["ok"]);

    await saveNote(db, app, { kind: "risk", body: "Keep me" });
    const note = await db.note.findFirstOrThrow();
    await removeNote(db, app, note.id);
    await undoRun(db, await lastSet());
    expect(await db.note.findMany()).toMatchObject([{ id: note.id, body: "Keep me", createdAt: note.createdAt }]);

    const to = (await db.application.findFirstOrThrow({ where: { code: "BHB" } })).id;
    const flow = { from: `app:${app}`, to: `app:${to}`, method: "file", frequency: "Daily", dataTags: "PII", description: "", ownerTeam: "" };
    const made = await saveIntegration(db, null, flow);
    if (made.error !== undefined) throw new Error(made.error);
    await saveIntegration(db, made.id, { ...flow, frequency: "Hourly" });
    const edit = await lastSet();
    // Both ends show it, and undoing puts it back on both.
    expect(await db.change.count({ where: { changeSetId: edit, field: "integration" } })).toBe(2);
    await undoRun(db, edit);
    expect(await db.integration.findMany()).toMatchObject([{ id: made.id, frequency: "Daily" }]);
    expect(await db.change.count({ where: { changeSet: { actor: "Undo" }, field: "integration" } })).toBe(2);
  });

  it("puts a document back, not over a later edit, and undoing both ends where it began", async () => {
    const doc = { title: "Evaluation", body: "The long original", kind: "evaluation", applicationId: app };
    const r = await saveDocument(db, null, doc);
    if (r.error !== undefined) throw new Error(r.error);
    await saveDocument(db, r.id, { ...doc, body: "One line" });
    const first = await lastSet();
    await saveDocument(db, r.id, { ...doc, body: "Another line" });
    expect((await undoRun(db, first)).kept).toEqual(["Evaluation: changed since"]);
    expect((await db.document.findUniqueOrThrow({ where: { id: r.id } })).body).toBe("Another line");
    await undoRun(db, await lastSet());
    expect((await db.document.findUniqueOrThrow({ where: { id: r.id } })).body).toBe("The long original");
  });

  it("brings a repository's results back when the old link comes back", async () => {
    await save("repository", "acme/old");
    const reported = new Date(Date.now() + 1);
    await new Promise((done) => setTimeout(done, 20));
    expect((await relinked(db, app))(app, "github", reported)).toBe(true);
    await save("repository", "acme/new");
    expect((await relinked(db, app))(app, "github", reported)).toBe(false);
    await undoRun(db, await lastSet());
    expect((await relinked(db, app))(app, "github", reported)).toBe(true);
  });

  it("asks for a different name when another application already has it", async () => {
    const areaId = other;
    expect(await saveApp(db, null, { name: "billing hub", code: "BH2", areaId })).toEqual({ error: expect.stringContaining("Billing Hub (BHB)") });
  });

  it("keeps catalog IDs unique, and parents out of circles", async () => {
    const bhb = (await db.application.findUniqueOrThrow({ where: { code: "BHB" } })).id;
    await save("catalog", "SYS-7", "");
    expect(await saveValue(db, bhb, "catalog", { value: "sys-7", was: "" })).toEqual({ error: expect.stringContaining("Expense Desk already has the catalog ID sys-7.") });
    await save("parent", bhb, "");
    expect(await row()).toMatchObject({ catalogId: "SYS-7", parentId: bhb });
    expect(await saveValue(db, bhb, "parent", { value: app, was: "" })).toEqual({ error: expect.stringContaining("already part of this one") });
    expect(await save("parent", app, bhb)).toEqual({ error: expect.stringContaining("part of itself") });
    await save("parent", "", bhb);
    expect((await row()).parentId).toBeNull();
  });

  it("always has a main person where the others are backups", async () => {
    const [ana, ben] = await Promise.all(["Ana Reyes", "Ben Shaw"].map((fullName) => db.person.create({ data: { fullName } })));
    const entry = (personId: string) => ({ role: "support", personId, positionId: null, isPrimary: false });
    expect(await saveRoles(db, app, [entry(ana!.id), entry(ben!.id)], undefined, "support")).toEqual({ changed: true });
    const on = await db.assignment.findMany({ where: { applicationId: app, role: "support" } });
    expect(on.map((a) => [a.personId, a.isPrimary]).sort()).toEqual([[ana!.id, true], [ben!.id, false]].sort());
  });
});
