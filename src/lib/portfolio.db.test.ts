/**
 * Runs the real portfolio loader against sparse, messy data in a scratch database.
 * Skipped unless EDGE_DATABASE_URL names a database whose name contains "edge":
 *
 *   docker compose exec -T db psql -U atlas -c "CREATE DATABASE atlas_edge"
 *   docker compose run --rm -e DATABASE_URL=postgresql://atlas:atlas@db:5432/atlas_edge tools npx prisma migrate deploy
 *   docker compose run --rm -e EDGE_DATABASE_URL=postgresql://atlas:atlas@db:5432/atlas_edge tools npm test
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assertEdgeDatabase, loadEdgeFixture } from "../../scripts/edge-fixture";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { loadPortfolio, type AppSummary } from "./portfolio";

const url = process.env.EDGE_DATABASE_URL;
const today = new Date("2026-12-09T15:00:00Z");

describe.skipIf(!url)("loadPortfolio on messy data", () => {
  let db: PrismaClient;
  let apps: AppSummary[];
  const app = (code: string) => apps.find((a) => a.code === code)!;

  beforeAll(async () => {
    assertEdgeDatabase(url!);
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    await loadEdgeFixture(db);
    apps = await loadPortfolio(db, today);
  }, 30_000);
  afterAll(async () => db?.$disconnect());

  it("leaves out archived apps", () => {
    expect(apps.map((a) => a.code).sort()).toEqual(["ASO", "BARE", "MiXd", "STK"]);
  });

  it("an app with nothing recorded is not assessed and flagged once", () => {
    const a = app("BARE");
    expect(a.rating).toMatchObject({ score: null, band: "not_assessed" });
    expect(a.rating.factors.staffing).toBeNull();
    expect(a.flags.map((f) => f.key)).toEqual(["no-people"]);
    expect(a.activity.status).toBe("not_synced");
  });

  it("an assessment alone is not enough for a score", () => {
    expect(app("ASO").rating.band).toBe("not_assessed");
  });

  it("handles undated, swapped and end-today support dates", () => {
    const a = app("STK");
    const keys = a.flags.map((f) => f.key);
    expect(keys).toContain("unknown:Mystery Runtime");
    expect(keys).toContain("cliff:Ends Today"); // last supported day is today
    expect(keys).toContain("cliff:Odd DB"); // swapped dates: support runs to Jun 2027
    expect(keys.some((k) => k.startsWith("ended:"))).toBe(false);
    // Odd DB 25 (cliff), Ends Today 25 (cliff), Only Security Date 100; Mystery Runtime undated, left out.
    expect(a.rating.factors.tech).toBe(50);
    // Knowledge + tech only (no people, repo or security data): fewer than 3 factors, so no score.
    expect(a.rating.band).toBe("not_assessed");
  });

  it("keeps two different people with the same name apart and picks a stable lead", () => {
    const a = app("MiXd");
    const devs = a.people.filter((p) => p.role === "developer");
    expect(devs).toHaveLength(2);
    expect(new Set(devs.map((p) => p.personId)).size).toBe(2);
    expect(new Set(a.people.map((p) => p.key)).size).toBe(a.people.length);
    expect(a.lead?.personId).toBe(devs.find((p) => p.isPrimary)!.personId);
    // Maintenance apps don't score activity.
    expect(a.rating.factors.activity).toBeNull();
  });
});
