/**
 * Loads deliberately sparse and awkward apps into a scratch database, to check
 * every screen copes with the messy data a first real import produces.
 *
 *   docker compose exec -T db psql -U atlas -c "CREATE DATABASE atlas_edge"
 *   docker compose run --rm -e DATABASE_URL=postgresql://atlas:atlas@db:5432/atlas_edge tools \
 *     sh -c "npx prisma migrate deploy && npx tsx scripts/edge-fixture.ts"
 *
 * Refuses to run unless the database name contains "edge", so it can never touch real data.
 */
import "dotenv/config";
import { createPrisma, type Db } from "../src/lib/db";

/** Throws unless the URL names a scratch database (its name contains "edge"). */
export function assertEdgeDatabase(url: string) {
  const dbName = new URL(url).pathname.slice(1);
  if (!dbName.includes("edge")) throw new Error(`Refusing to write to "${dbName}": use a database whose name contains "edge".`);
}

/** Wipes the scratch database and loads the edge cases. Also used by src/lib/portfolio.db.test.ts. */
export async function loadEdgeFixture(db: Db) {
  await db.$executeRawUnsafe(
    "TRUNCATE business_area, team, person, position, assignment, application, assessment, note, technology, application_technology, external_system, integration, data_source, source_link, signal, activity, change, change_set CASCADE",
  );

  const area = await db.businessArea.create({ data: { code: "EDG", name: "Edge cases with a rather long business area name", color: "#888888" } });
  const area2 = await db.businessArea.create({ data: { code: "EMP", name: "Area with no apps", color: "#446688" } });
  void area2;
  const app = (code: string, name: string, extra: object = {}) => db.application.create({ data: { code, name, businessAreaId: area.id, ...extra } });

  // 1. Nothing at all: no tier, stack, people, assessment, links.
  const bare = await app("BARE", "Bare App");
  await db.note.create({ data: { applicationId: bare.id, kind: "question", body: "Who owns this?", author: "Edge" } });

  // 2. Assessment only: 1 factor plus staffing 0, so fewer than 3 factors.
  const assessed = await app("ASO", "Assessed Only", { tier: 2 });
  await db.assessment.create({ data: { applicationId: assessed.id, assessedOn: new Date("2026-11-01"), assessedBy: "Edge", knowledgeScore: 40 } });

  // 3. Undated and inverted technology dates; a target with no dates.
  const t = await Promise.all([
    db.technology.create({ data: { name: "Mystery Runtime", family: "Mystery", category: "runtime" } }),
    db.technology.create({ data: { name: "Odd DB", family: "Odd", category: "database", supportEnd: new Date("2027-06-01"), securityEnd: new Date("2026-01-01") } }),
    db.technology.create({ data: { name: "Only Security Date", family: "OSD", category: "os", securityEnd: new Date("2028-01-01") } }),
    db.technology.create({ data: { name: "Undated Target", family: "Mystery", category: "runtime" } }),
    db.technology.create({ data: { name: "Ends Today", family: "ET", category: "framework", supportEnd: new Date("2026-12-09") } }),
  ]);
  const stack = await app("STK", "Undated Stack", { tier: 1 });
  await db.assessment.create({ data: { applicationId: stack.id, assessedOn: new Date("2026-11-01"), assessedBy: "Edge", knowledgeScore: 90 } });
  await db.applicationTechnology.createMany({
    data: [
      { applicationId: stack.id, technologyId: t[0].id, status: "current" },
      { applicationId: stack.id, technologyId: t[1].id, status: "current" },
      { applicationId: stack.id, technologyId: t[2].id, status: "current" },
      { applicationId: stack.id, technologyId: t[4].id, status: "current" },
      { applicationId: stack.id, technologyId: t[3].id, status: "target" },
    ],
  });

  // 4. Long names, mixed-case code, two different people with the same name.
  const team = await db.team.create({ data: { name: "Team With An Unusually Long Name For Layout Testing" } });
  const p1 = await db.person.create({ data: { fullName: "Alex Kim", teamId: team.id } });
  const p2 = await db.person.create({ data: { fullName: "Alex Kim" } });
  const p3 = await db.person.create({ data: { fullName: "Maximiliana Bartholomew-Featherstonehaugh", jobTitle: "Principal Enterprise Integration Architect" } });
  const long = await app("MiXd", "Integrated Enterprise Case Management And Reporting Information System Portal", {
    tier: 3,
    description: "A very long description ".repeat(12).trim(),
    lifecycle: "maintenance",
  });
  await db.assessment.create({ data: { applicationId: long.id, assessedOn: new Date("2026-11-01"), assessedBy: "Edge", knowledgeScore: 70 } });
  await db.assignment.createMany({
    data: [
      { applicationId: long.id, role: "developer", personId: p1.id, isPrimary: true },
      { applicationId: long.id, role: "developer", personId: p2.id },
      { applicationId: long.id, role: "principal_architect", personId: p3.id },
      { applicationId: long.id, role: "business_owner", personId: p3.id },
    ],
  });

  // 5. Archived app: should not appear anywhere.
  await app("ARC", "Archived App", { archivedAt: new Date("2026-01-01") });

  // 6. Linked repository with no signals yet; integration between two outside systems and one app.
  const gh = await db.dataSource.create({ data: { kind: "github", name: "GitHub", status: "connected", secretEnv: "GITHUB_TOKEN" } });
  await db.sourceLink.create({ data: { applicationId: bare.id, dataSourceId: gh.id, linkKind: "repository", externalRef: "org/bare", status: "linked" } });
  const [x1, x2] = await Promise.all([
    db.externalSystem.create({ data: { name: "Outside A" } }),
    db.externalSystem.create({ data: { name: "Outside B" } }),
  ]);
  await db.integration.create({ data: { fromExternalId: x1.id, toExternalId: x2.id, method: "other" } });
  await db.integration.create({ data: { fromApplicationId: long.id, toApplicationId: long.id, method: "database_link", frequency: "Hourly" } });

  // 7. Open position with no team and no apps.
  await db.position.create({ data: { title: "Associate Developer" } });

}

async function main() {
  assertEdgeDatabase(process.env.DATABASE_URL ?? "");
  const db = createPrisma();
  await loadEdgeFixture(db);
  console.log("Edge fixture loaded.");
  await db.$disconnect();
}

// Run only when executed directly, not when imported by the test.
if (process.argv[1]?.endsWith("edge-fixture.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
