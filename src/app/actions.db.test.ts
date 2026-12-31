/**
 * The save actions end to end: a form goes in, the database and the next address come out.
 * Skipped unless EDGE_DATABASE_URL is set; see src/lib/portfolio.db.test.ts for the commands.
 */
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { assertEdgeDatabase } from "../../scripts/edge-fixture";
import { makeToken } from "@/lib/admin-token";
import { readColumnMap } from "@/lib/import/plan";
import type { FormState } from "@/components/form-kit";

// Before anything is imported: the app's own database client must open the scratch database, never the real one.
const url = vi.hoisted(() => {
  const u = process.env.EDGE_DATABASE_URL;
  process.env.DATABASE_URL = u ?? "postgresql://none:none@localhost:1/none";
  return u;
});
const KEY = "a-test-key";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: makeToken(KEY, Date.now()) }), set: () => {}, delete: () => {} }), headers: async () => new Headers() }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`→ ${to}`);
  },
  notFound: () => {
    throw new Error("not found");
  },
}));

const START: FormState = { error: null, saved: false, n: 0 };
const form = (o: Record<string, string | File>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.set(k, v);
  return fd;
};
/** The address an action sends people to, or what it answered. */
const goes = (p: Promise<unknown>) => p.then((r) => r, (e: Error) => { if (e.message.startsWith("→ ")) return e.message.slice(2); throw e; });

describe.skipIf(!url)("save actions", () => {
  let db: (typeof import("@/lib/db"))["prisma"];
  let area: string;
  let app: string;

  beforeAll(async () => {
    assertEdgeDatabase(url!);
    vi.stubEnv("ATLAS_ADMIN_KEY", KEY);
    db = (await import("@/lib/db")).prisma;
  });
  afterAll(async () => db?.$disconnect());
  beforeEach(async () => {
    const [open] = await db.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    if (!open?.name.includes("edge")) throw new Error(`Refusing to clear ${open?.name}.`);
    await db.$executeRawUnsafe(
      `TRUNCATE TABLE setting, data_feed, signal, source_link, data_source, activity, change, change_set, note, assessment, integration, external_system, application_technology, technology, field_value, custom_field, saved_view, document, assignment, position, application, person, team, business_area RESTART IDENTITY CASCADE`,
    );
    area = (await db.businessArea.create({ data: { name: "Finance", code: "FIN" } })).id;
    app = (await db.application.create({ data: { code: "EXD", name: "Expense Desk", businessAreaId: area } })).id;
  });

  const upload = async (o: Record<string, string | File>) => {
    const { uploadImport } = await import("./import/actions");
    const to = await goes(uploadImport({ error: null }, form(o)));
    if (typeof to !== "string") throw new Error(JSON.stringify(to));
    return to.split("/").pop()!;
  };
  const apply = async (id: string) => goes((await import("./import/actions")).applyImport(form({ id })));
  const added = async (id: string) => readColumnMap((await db.changeSet.findUniqueOrThrow({ where: { id } })).columnMap).added;
  const keepAll = async (id: string) => (await import("./import/actions")).saveColumns(form({ id, sheet: "0", headerRow: "0", col_0: "name", keep: "rest" }));

  it("pastes rows, keeps a column as a fact, and remembers it for that source even after another sheet", async () => {
    const vendors = await db.dataFeed.create({ data: { name: "Vendors" } });
    const first = await upload({ pasted: "App name\tCover\nExpense Desk\tDays", source: vendors.id });
    await keepAll(first);
    expect(await apply(first)).toBe(`/import/${first}`);
    const field = await db.customField.findFirstOrThrow();
    expect((await db.fieldValue.findFirstOrThrow()).value).toBe("Days");

    const other = await upload({ file: new File(["App name,Budget\nExpense Desk,12\n"], "costs.csv") });
    await keepAll(other);
    await apply(other);

    const again = await upload({ pasted: "App name\tCover\nExpense Desk\tNights", source: vendors.id });
    expect(Object.values(await added(again))).toContain(field.key);
    await apply(again);
    expect((await db.fieldValue.findFirstOrThrow({ where: { fieldId: field.id } })).value).toBe("Nights");
    expect(await db.changeSet.count({ where: { feedId: vendors.id, status: "applied" } })).toBe(2);
  });

  it("applies an import once however often it is sent, and not after it is discarded", async () => {
    const { discardImport } = await import("./import/actions");
    const id = await upload({ pasted: "App name\tTier\nExpense Desk\t2" });
    await Promise.all([apply(id), apply(id)]);
    expect(await db.changeSet.count({ where: { status: "applied" } })).toBe(1);
    expect(await db.activity.count({ where: { applicationId: app } })).toBe(1);
    const gone = await upload({ pasted: "App name\tTier\nExpense Desk\t3" });
    expect(await goes(discardImport(form({ id: gone })))).toBe("/data");
    await apply(gone);
    expect((await db.application.findUniqueOrThrow({ where: { id: app } })).tier).toBe(2);
  });

  it("explains a file it can't read instead of failing", async () => {
    const { uploadImport } = await import("./import/actions");
    for (const f of [new File(["not a workbook"], "x.xlsx"), new File([""], "x.csv"), new File(["hello"], "x.pdf")]) expect(await goes(uploadImport({ error: null }, form({ file: f })))).toHaveProperty("error", expect.any(String));
    expect(await goes(uploadImport({ error: null }, form({})))).toHaveProperty("error", expect.stringContaining("Choose"));
  });

  it("sends people back where they were after a save, and never to another site", async () => {
    const { savePersonAction, deletePersonAction } = await import("./people/actions");
    const to = String(await goes(savePersonAction(START, form({ fullName: "Sam Ortiz", back: "//evil.example" }))));
    const { id } = await db.person.findFirstOrThrow();
    expect(to).toBe(`/people/${id}?saved=added`);
    expect(await goes(savePersonAction(START, form({ id, fullName: "Sam Ortiz", back: "/applications/EXD/people" })))).toBe("/applications/EXD/people?saved=1");
    expect(await goes(savePersonAction(START, form({ fullName: "" })))).toHaveProperty("error", expect.any(String));
    expect(await goes(deletePersonAction(START, form({ id })))).toBe("/people?saved=removed");
  });

  it("saves typed answers and says when nothing changed", async () => {
    const { saveAnswersAction } = await import("./data/actions");
    const send = (value: string) => goes(saveAnswersAction(START, form({ field: "tier", answers: JSON.stringify([{ id: app, value }]), back: "/data/type?field=tier" })));
    expect(await send("1")).toBe("/data/type?field=tier&saved=1");
    expect(await send("1")).toBe("/data/type?field=tier&saved=same");
    expect(await send("9")).toHaveProperty("error", expect.stringContaining("Expense Desk"));
    for (const answers of ["", "{", "{}", "[null]", '[{"id":5}]']) expect(await goes(saveAnswersAction(START, form({ field: "tier", answers }))), answers).toHaveProperty("error");
  });

  it("answers odd ids with a message, not a crash", async () => {
    const bad = "not-an-id";
    const actions = { ...(await import("./people/actions")), ...(await import("./technology/actions")), ...(await import("./integrations/actions")), ...(await import("./documents/actions")), ...(await import("./applications/_forms/actions")), ...(await import("./admin/areas/actions")), ...(await import("./admin/fields/actions")), ...(await import("./data/actions")) };
    for (const [name, act] of Object.entries(actions))
      for (const id of [bad, "00000000-0000-4000-8000-000000000000", "\u0000"]) {
        const r = await goes((act as (s: FormState, f: FormData) => Promise<unknown>)(START, form({ id, appId: id, personId: id, name: "\u0000", title: "\u0000", field: id, from: "\u0000" })));
        expect(typeof r === "string" || typeof (r as FormState).error === "string", `${name} with ${JSON.stringify(id)} answered ${JSON.stringify(r)}`).toBe(true);
      }
  });

  it("downloads the answer to a question, with formulas made harmless", async () => {
    await db.application.update({ where: { id: app }, data: { description: "=HYPERLINK(\"http://evil.example\")" } });
    const { GET } = await import("./find/export/route");
    const res = await GET(new NextRequest("http://localhost/find/export?cols=description,tier"));
    const text = await res.text();
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="applications-\d{4}-\d\d-\d\d\.csv"$/);
    expect(text).toContain(`"'=HYPERLINK(""http://evil.example"")"`);
    expect(text).toContain(`"Not known"`);
  });

  it("saves the wording, a question and a link decision, and keeps what was there when one is refused", async () => {
    const { saveVocab } = await import("./admin/vocabulary/actions");
    expect(await saveVocab(START, form({ application: "System", applications: "Systems" }))).toMatchObject({ saved: true, error: null });
    expect((await db.setting.findUniqueOrThrow({ where: { key: "vocabulary" } })).value).toMatchObject({ application: "System" });
    expect((await saveVocab(START, form({ application: "x".repeat(500) }))).error).toBeTruthy();
    expect((await db.setting.findUniqueOrThrow({ where: { key: "vocabulary" } })).value).toMatchObject({ application: "System" });

    const { saveViewAction, deleteViewAction } = await import("./find/actions");
    const view = { name: "Critical", query: "f=tier~is~1", back: "/find?f=tier~is~1" };
    expect(await goes(saveViewAction(START, form(view)))).toBe("/find?f=tier%7Eis%7E1&saved=1");
    expect(await goes(saveViewAction(START, form(view)))).toMatchObject({ error: "There is already a saved question called Critical." });
    expect(await goes(deleteViewAction(START, form({ id: (await db.savedView.findFirstOrThrow()).id })))).toBe("/find");
    expect(await db.savedView.count()).toBe(0);

    const { setLinkStatus } = await import("./data/links/actions");
    const source = await db.dataSource.create({ data: { kind: "github", name: "GitHub" } });
    const link = await db.sourceLink.create({ data: { applicationId: app, dataSourceId: source.id, linkKind: "repository", externalRef: "org/expense", status: "suggested" } });
    await setLinkStatus(form({ id: link.id, status: "linked" }));
    // Someone else's later "no" from an old page changes nothing.
    await setLinkStatus(form({ id: link.id, status: "rejected" }));
    expect((await db.sourceLink.findFirstOrThrow()).status).toBe("linked");
    expect(await db.change.count({ where: { field: "link.repository" } })).toBe(1);
  });

  it("saves an app from its form and refuses the save of someone who opened it earlier", async () => {
    const { saveAppAction, saveRolesAction, saveStackAction } = await import("./applications/_forms/actions");
    const { detailsStamp, rolesStamp } = await import("@/lib/forms/apps");
    const row = await db.application.findUniqueOrThrow({ where: { id: app } });
    const was = detailsStamp({ ...row, areaId: row.businessAreaId });
    const details = { id: app, code: "EXD", name: "Expenses", areaId: area, lifecycle: "active", sourcing: "in_house", tier: "5", was };
    expect(await goes(saveAppAction(START, form(details)))).toBe("/applications/EXD?saved=1");
    expect(await goes(saveAppAction(START, form(details)))).toMatchObject({ error: expect.stringContaining("Someone else changed this") });
    const people = { appId: app, entries: JSON.stringify([{ role: "developer", newPerson: "Dana Nguyen" }]), was: rolesStamp([]), back: "/applications/EXD/people" };
    expect(await goes(saveRolesAction(START, form(people)))).toBe("/applications/EXD/people?saved=1");
    expect(await goes(saveRolesAction(START, form(people)))).toMatchObject({ error: expect.stringContaining("Someone else changed this") });
    expect(await goes(saveStackAction(START, form({ appId: app, added: "not a list", back: "/" })))).toMatchObject({ error: expect.stringContaining("couldn't be read") });
  });

  it("a value changed on the app's page stays there, unless the address itself changed", async () => {
    const { saveValueAction, saveRolesAction, saveAppAction } = await import("./applications/_forms/actions");
    const one = (o: Record<string, string>) => goes(saveValueAction(START, form({ appId: app, stay: "1", ...o })));
    const stayed = { error: null, saved: true, n: 1 };
    expect(await one({ key: "name", value: "Expenses", was: "Expense Desk" })).toEqual(stayed);
    expect(await one({ key: "name", value: "Mine", was: "Expense Desk" })).toMatchObject({ error: expect.stringContaining("Someone else changed this") });
    expect(await goes(saveRolesAction(START, form({ appId: app, only: "dba", entries: JSON.stringify([{ role: "dba", newPerson: "Dana Nguyen" }]), stay: "1" })))).toEqual(stayed);
    const all = { id: app, name: "Expenses", areaId: area, lifecycle: "active", sourcing: "in_house", stay: "1" };
    expect(await goes(saveAppAction(START, form({ ...all, code: "EXD" })))).toEqual(stayed);
    expect(await goes(saveAppAction(START, form({ ...all, code: "EX2" })))).toBe("/applications/EX2?saved=1");
    expect(await one({ key: "code", value: "EX3", was: "EX2" })).toBe("/applications/EX3?saved=1");
  });

  it("a document written on an app's page belongs to it and leaves you there", async () => {
    const { saveDocumentAction, archiveDocumentAction } = await import("./documents/actions");
    expect(await goes(saveDocumentAction(START, form({ applicationId: app, title: "Plan", body: "Words", kind: "note", describesOn: "2026-12-01", stay: "1" })))).toMatchObject({ error: null, saved: true });
    const doc = await db.document.findFirstOrThrow();
    expect(doc.applicationId).toBe(app);
    const back = `/applications/EXD/notes/${doc.id}`;
    expect(await goes(saveDocumentAction(START, form({ id: doc.id, applicationId: app, title: "Plan", body: "More", kind: "note", describesOn: "2026-12-01", back })))).toBe(`${back}?saved=1`);
    expect(await goes(archiveDocumentAction(START, form({ id: doc.id, back: "/applications/EXD/notes" })))).toBe("/applications/EXD/notes?saved=removed");
  });
});
