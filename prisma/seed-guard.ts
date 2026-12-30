import type { Db } from "../src/lib/db";

/** The names the sample portfolio uses. Anything else in the database is somebody's own. */
export type SampleNames = { apps: string[]; areas: string[]; teams: string[]; technologies: string[]; externals: string[]; positions: string[] };

/**
 * What the database holds, so the seed never wipes real data:
 * - empty: nothing in it
 * - sample: a finished sample load (marker on the "manual" data source)
 * - partial-sample: nothing but sample records, and no finished marker (an interrupted
 *   load, or a sample loaded before the marker existed)
 * - real: anything a person added: a record that isn't one of the sample's own, a document, a fact,
 *   a saved question, a source, an import, or a change made on screen
 */
export async function databaseState(db: Db, sample: SampleNames): Promise<"empty" | "sample" | "partial-sample" | "real"> {
  const own = await Promise.all([
    db.application.count({ where: { code: { notIn: sample.apps } } }),
    db.person.count({ where: { OR: [{ email: null }, { NOT: { email: { endsWith: "@example.org" } } }] } }),
    db.businessArea.count({ where: { code: { notIn: sample.areas } } }),
    db.team.count({ where: { name: { notIn: sample.teams } } }),
    db.technology.count({ where: { name: { notIn: sample.technologies } } }),
    db.externalSystem.count({ where: { name: { notIn: sample.externals } } }),
    db.position.count({ where: { title: { notIn: sample.positions } } }),
    db.document.count(),
    db.customField.count(),
    db.savedView.count(),
    db.dataFeed.count(),
    db.changeSet.count(),
  ]);
  if (own.some((n) => n > 0)) return "real";
  const some = await Promise.all([db.application.count(), db.person.count(), db.businessArea.count(), db.team.count(), db.technology.count(), db.externalSystem.count(), db.dataSource.count(), db.position.count()]);
  if (some.every((n) => n === 0)) return "empty";
  const manual = await db.dataSource.findUnique({ where: { kind: "manual" } });
  return (manual?.settings as { sample?: string } | null)?.sample === "complete" ? "sample" : "partial-sample";
}
