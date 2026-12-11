/**
 * The "Edit links" save, against a scratch database (name must contain "edge").
 * Skipped unless EDGE_DATABASE_URL is set; see src/lib/portfolio.db.test.ts for the commands.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { assertEdgeDatabase } from "../../scripts/edge-fixture";
import { applyLinks, shownLinks, type LinkValues } from "./links";

const url = process.env.EDGE_DATABASE_URL;

describe.skipIf(!url)("saving links by hand", () => {
  let db: PrismaClient;
  let appId: string;
  let github: string;

  const linked = async () =>
    (await db.sourceLink.findMany({ where: { applicationId: appId }, orderBy: { createdAt: "asc" } })).map((l) => [l.linkKind, l.externalRef, l.status, l.isPrimary]);
  const shown = async () => shownLinks(await db.sourceLink.findMany({ where: { applicationId: appId, status: "linked" }, include: { dataSource: true } }));
  const save = async (change: Partial<LinkValues>) => applyLinks(db, appId, { ...(await shown()), ...change });

  beforeAll(async () => {
    assertEdgeDatabase(url!);
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
  });
  afterAll(async () => db?.$disconnect());

  beforeEach(async () => {
    await db.$executeRawUnsafe(`TRUNCATE TABLE signal, source_link, data_source, activity, change, change_set, application, business_area RESTART IDENTITY CASCADE`);
    const area = await db.businessArea.create({ data: { name: "Finance", code: "FIN" } });
    appId = (await db.application.create({ data: { code: "BHB", name: "Billing Hub", businessAreaId: area.id } })).id;
    // No GitHub org configured, as on a fresh install.
    github = (await db.dataSource.create({ data: { kind: "github", name: "GitHub" } })).id;
  });

  it("links a repository given as a github.com address, stored as org/repo, and records it", async () => {
    expect(await save({ repository: "https://github.com/acme/billing-hub.git" })).toEqual({ changes: ["Repository: acme/billing-hub"] });
    expect(await linked()).toEqual([["repository", "acme/billing-hub", "linked", true]]);
    expect((await db.activity.findFirstOrThrow({ where: { applicationId: appId } })).summary).toBe("Links updated · Repository: acme/billing-hub");
    const set = await db.changeSet.findFirstOrThrow({ include: { changes: true } });
    expect([set.source, set.actor, set.status]).toEqual(["screen", "Screen edit", "applied"]);
    expect(set.changes.map((c) => [c.field, c.oldValue, c.newValue])).toEqual([["link.repository", null, "acme/billing-hub"]]);
  });

  it("changes nothing when the form is saved as shown", async () => {
    await save({ repository: "acme/billing-hub", pipeline: "finance/billing-hub" });
    expect(await save({})).toEqual({ changes: [] });
    expect(await db.activity.count()).toBe(1);
    expect(await db.changeSet.count()).toBe(1);
  });

  it("never blocks other links on an imported repository the form can't parse", async () => {
    // An import stored the bare name, and no GitHub org is set: the form shows "billing-hub".
    await db.sourceLink.create({ data: { applicationId: appId, dataSourceId: github, linkKind: "repository", externalRef: "billing-hub", status: "linked", isPrimary: true } });
    expect((await shown()).repository).toBe("billing-hub");
    expect(await save({ pipeline: "finance/billing-hub" })).toEqual({ changes: ["Build pipeline: finance/billing-hub"] });
    expect(await linked()).toContainEqual(["repository", "billing-hub", "linked", true]);
  });

  it("leaves an imported github.com address alone when saving other links", async () => {
    await db.sourceLink.create({ data: { applicationId: appId, dataSourceId: github, linkKind: "repository", externalRef: "https://github.com/acme/billing-hub", status: "linked", isPrimary: true } });
    expect((await shown()).repository).toBe("acme/billing-hub");
    expect(await save({ security: "Billing Hub" })).toEqual({ changes: ["Security scan: Billing Hub"] });
    expect(await linked()).toContainEqual(["repository", "https://github.com/acme/billing-hub", "linked", true]);
  });

  it("replaces a link, keeping the old one as rejected, and unlinks an emptied box", async () => {
    await save({ repository: "acme/old" });
    expect(await save({ repository: "acme/new" })).toEqual({ changes: ["Repository: acme/new"] });
    expect(await linked()).toEqual([
      ["repository", "acme/old", "rejected", false],
      ["repository", "acme/new", "linked", true],
    ]);
    expect(await save({ repository: "" })).toEqual({ changes: ["Repository removed"] });
    expect((await linked()).filter((l) => l[2] === "linked")).toEqual([]);
  });

  it("rejects a bad repository and writes nothing", async () => {
    expect(await save({ repository: "not a repo", pipeline: "finance/job" })).toEqual({ error: "Repository should look like org/repo or a github.com link." });
    expect(await save({ pipeline: "x".repeat(201) })).toEqual({ error: "Build pipeline is too long (200 characters at most)." });
    expect(await save({ security: "a\u0007b" })).toEqual({ error: "Security scan has characters that can't be saved." });
    expect(await linked()).toEqual([]);
    expect(await db.activity.count()).toBe(0);
  });

  it("refuses an archived or unknown app", async () => {
    await db.application.update({ where: { id: appId }, data: { archivedAt: new Date() } });
    expect(await save({ repository: "acme/x" })).toEqual({ error: "This app no longer exists." });
    expect(await applyLinks(db, "not-an-id", { repository: "acme/x", pipeline: "", security: "" })).toEqual({ error: "This app no longer exists." });
  });
});
