/**
 * Added fields, saved questions, documents and importing new columns, against a scratch database.
 * Skipped unless EDGE_DATABASE_URL is set; see src/lib/portfolio.db.test.ts for the commands.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { undoRun } from "@/lib/import/undo";
import { assertEdgeDatabase } from "../../../scripts/edge-fixture";
import { applyRun, planForRun } from "@/lib/import/apply";
import { addedChoice, NEW_FIELD, readColumnMap } from "@/lib/import/plan";
import { factFields } from "@/lib/facts/fields";
import { DEFAULT_VOCAB } from "@/lib/vocab";
import { loadPortfolio } from "@/lib/portfolio";
import { archiveDocument, saveDocument, saveFiles } from "./documents";
import { archiveField, combineAnswers, saveFacts, saveField, saveView } from "./facts";

const url = process.env.EDGE_DATABASE_URL;

describe.skipIf(!url)("added fields and documents", () => {
  let db: PrismaClient;
  let app: string;
  let other: string;
  const ok = <T extends object>(r: T): Exclude<T, { error: string }> => {
    if ("error" in r && typeof r.error === "string") throw new Error(r.error);
    return r as Exclude<T, { error: string }>;
  };
  const values = async (key: string) => Object.fromEntries((await db.fieldValue.findMany({ where: { field: { key } }, include: { application: true } })).map((v) => [v.application.code, v.value]));
  const field = (label: string, extra: object = {}) => saveField(db, null, { label, type: "choice", options: "VPN with MFA\nVPN w MFA\nOwn password", ...extra });

  beforeAll(() => {
    assertEdgeDatabase(url!);
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => db?.$disconnect());
  beforeEach(async () => {
    await db.$executeRawUnsafe(`TRUNCATE TABLE signal, source_link, data_source, activity, change, change_set, note, assessment, integration, external_system, application_technology, technology, field_value, custom_field, saved_view, document, assignment, position, application, person, team, business_area RESTART IDENTITY CASCADE`);
    const area = await db.businessArea.create({ data: { name: "Finance", code: "FIN" } });
    app = (await db.application.create({ data: { code: "EXD", name: "Expense Desk", businessAreaId: area.id } })).id;
    other = (await db.application.create({ data: { code: "PAY", name: "Payroll Bridge", businessAreaId: area.id } })).id;
  });

  it("records answers with their date and history, and clears them", async () => {
    ok(await field("Users sign in with"));
    ok(await saveFacts(db, app, { "x.users_sign_in_with": "Own password" }, new Date("2026-12-01T12:00:00Z")));
    const [a] = (await loadPortfolio(db, new Date(), { code: "EXD" }))!;
    expect(a!.facts.users_sign_in_with).toMatchObject({ value: "Own password", source: "Screen edit", asOf: new Date("2026-12-01") });
    // Unchanged answers keep their date unless someone says they checked.
    ok(await saveFacts(db, app, { "x.users_sign_in_with": "Own password" }, new Date("2026-12-20T12:00:00Z")));
    expect((await db.fieldValue.findFirstOrThrow()).asOf).toEqual(new Date("2026-12-01"));
    ok(await saveFacts(db, app, { "x.users_sign_in_with": "Own password", confirm: "on" }, new Date("2026-12-20T12:00:00Z")));
    expect((await db.fieldValue.findFirstOrThrow()).asOf).toEqual(new Date("2026-12-20"));
    ok(await saveFacts(db, app, { "x.users_sign_in_with": "" }));
    expect(await values("users_sign_in_with")).toEqual({});
    expect((await db.change.findMany({ orderBy: { createdAt: "asc" } })).map((c) => [c.field, c.oldValue, c.newValue])).toEqual([
      ["x.users_sign_in_with", null, "Own password"],
      ["x.users_sign_in_with", "Own password", null],
    ]);
  });

  it("refuses answers that aren't on the list, twin names and dropped answers in use", async () => {
    const f = ok(await field("Sign in"));
    expect(await saveFacts(db, app, { "x.sign_in": "Carrier pigeon" })).toHaveProperty("error");
    expect(await field("SIGN IN")).toHaveProperty("error");
    ok(await saveFacts(db, app, { "x.sign_in": "Own password" }));
    expect(await saveField(db, f.id, { label: "Sign in", options: "VPN with MFA\nVPN w MFA" })).toHaveProperty("error");
    ok(await saveField(db, f.id, { label: "How users sign in", type: "number", options: "Own password\nVPN with MFA" }));
    expect(await db.customField.findFirstOrThrow()).toMatchObject({ key: "sign_in", type: "choice", label: "How users sign in", options: ["Own password", "VPN with MFA"] });
  });

  it("combines two spellings everywhere, saved questions included", async () => {
    const f = ok(await field("Sign in"));
    ok(await saveFacts(db, app, { "x.sign_in": "VPN w MFA" }));
    ok(await saveFacts(db, other, { "x.sign_in": "VPN with MFA" }));
    const fields = factFields(DEFAULT_VOCAB, await db.customField.findMany());
    ok(await saveView(db, null, { name: "On the VPN", query: "f=x.sign_in~is~VPN%2520w%2520MFA&f=gone~is~1", pinned: "on" }, fields));
    expect(ok(await combineAnswers(db, f.id, { from: "VPN w MFA", to: "vpn with mfa" })).apps).toBe(1);
    expect(await values("sign_in")).toEqual({ EXD: "VPN with MFA", PAY: "VPN with MFA" });
    expect((await db.customField.findFirstOrThrow()).options).toEqual(["VPN with MFA", "Own password"]);
    const view = await db.savedView.findFirstOrThrow();
    expect([new URLSearchParams(view.query).getAll("f"), view.pinned]).toEqual([["x.sign_in~is~VPN%20with%20MFA"], true]);

    // Undone: the old answer is back on the app, on the list and in the question.
    await undoRun(db, (await db.changeSet.findFirstOrThrow({ orderBy: { appliedAt: "desc" } })).id);
    expect(await values("sign_in")).toEqual({ EXD: "VPN w MFA", PAY: "VPN with MFA" });
    expect((await db.customField.findFirstOrThrow()).options).toContain("VPN w MFA");
    expect((await db.savedView.findFirstOrThrow()).query).toContain("w%2520MFA");
  });

  it("hides an archived field without losing its answers", async () => {
    const f = ok(await field("Sign in"));
    ok(await saveFacts(db, app, { "x.sign_in": "Own password" }));
    ok(await archiveField(db, f.id, true));
    expect((await loadPortfolio(db, new Date(), { code: "EXD" }))[0]!.facts).toEqual({});
    ok(await archiveField(db, f.id, false));
    expect((await loadPortfolio(db, new Date(), { code: "EXD" }))[0]!.facts.sign_in!.value).toBe("Own password");
  });

  const HEAD = ["Application Name", "Admin access MFA", "Vendor access", "Notes"];
  const upload = (rows: string[][], columns: (string | null)[]) => db.changeSet.create({ data: { source: "import", fileName: "security.xlsx", rows: [{ name: "Sheet1", rows: [HEAD, ...rows] }], columnMap: { sheet: 0, headerRow: 0, columns } } });
  const fresh = ["name", ...[1, 2, 3].map(() => addedChoice(NEW_FIELD))];

  it("turns a new spreadsheet's columns into fields, then fills the same ones next time", async () => {
    const first = await upload([["Expense Desk", "VPN with MFA", "No", "Cleanup in progress"], ["Payroll Bridge", "VPN with MFA", "NA", ""]], fresh);
    expect((await planForRun(db, first)).plan.newFields.map((f) => [f.label, f.type])).toEqual([["Admin access MFA", "choice"], ["Vendor access", "yes_no"], ["Notes", "text"]]);
    await applyRun(db, first.id, new Date("2026-12-01T12:00:00Z"));
    expect(await values("vendor_access")).toEqual({ EXD: "No", PAY: "Doesn’t apply" });
    expect(await values("notes")).toEqual({ EXD: "Cleanup in progress" });
    const map = readColumnMap((await db.changeSet.findUniqueOrThrow({ where: { id: first.id } })).columnMap);
    expect([map.columns, map.added]).toEqual([["name", null, null, null], [null, "admin_access_mfa", "vendor_access", "notes"]]);
    expect(await db.change.count({ where: { field: "x.vendor_access" } })).toBe(2);

    // Later: a new spelling, a wrong value, a blank that must not erase, and an untouched row that is still confirmed.
    const again = await upload([["Expense Desk", "vpn w mfa", "SaaS", ""], ["Payroll Bridge", "VPN with MFA", "NA", ""]], fresh);
    const { plan } = await planForRun(db, again);
    expect([plan.newFields, plan.newOptions, plan.rows.map((r) => r.status)]).toEqual([[], [{ key: "admin_access_mfa", option: "vpn w mfa" }], ["update", "same"]]);
    expect(plan.rows[0]!.issues[0]).toContain("Vendor access");
    await applyRun(db, again.id, new Date("2026-12-20T12:00:00Z"));
    expect(await values("admin_access_mfa")).toEqual({ EXD: "vpn w mfa", PAY: "VPN with MFA" });
    expect(await values("notes")).toEqual({ EXD: "Cleanup in progress" });
    expect(await db.customField.count()).toBe(3);
    expect((await db.fieldValue.findFirstOrThrow({ where: { applicationId: other, field: { key: "admin_access_mfa" } } })).asOf).toEqual(new Date("2026-12-20"));
  });

  it("keeps documents, replacing a re-uploaded file but not its history", async () => {
    const files = (body: string) => JSON.stringify([{ path: "eval/EXD.md", title: "Expense Desk", body, applicationId: app }, { path: "eval/risks.md", title: "Risks", body: "# Risks", applicationId: "" }]);
    expect(ok(await saveFiles(db, files("one"), {}))).toMatchObject({ added: 2, replaced: 0 });
    expect(ok(await saveFiles(db, files("two"), {}))).toMatchObject({ added: 0, replaced: 1, same: 1 });
    expect((await db.document.findMany({ where: { sourceFile: "eval/EXD.md" }, orderBy: { createdAt: "asc" } })).map((d) => [d.body, !!d.archivedAt, d.status])).toEqual([["one", true, "draft"], ["two", false, "draft"]]);
    const note = ok(await saveDocument(db, null, { body: "## Met with the team\r\nDetails", applicationId: app, confirmed: "on" }));
    expect(await db.document.findUniqueOrThrow({ where: { id: note.id } })).toMatchObject({ title: "Met with the team", body: "## Met with the team\nDetails", status: "confirmed", kind: "note" });
    expect(await saveDocument(db, null, { body: "  " })).toHaveProperty("error");
    ok(await archiveDocument(db, note.id, true));
    expect(await db.document.count({ where: { archivedAt: null } })).toBe(2);
  });
});
