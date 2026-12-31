/**
 * Who to contact in the sample portfolio: support, custodians, backups and phone numbers, with gaps left on
 * purpose, as in real life. All names and numbers are made up. It only fills what is empty.
 */
import type { PrismaClient } from "../src/generated/prisma/client";

const SUPPORT: Record<string, string[]> = { FIN: ["Dana Fox", "Luis Ortega"], OPS: ["Ines Marsh", "Paul Adeyemi"], CUS: ["Tara Quinlan", "Luis Ortega"], SAL: ["Paul Adeyemi", "Ines Marsh"], CMP: ["Tara Quinlan", "Dana Fox"], SHR: ["Luis Ortega", "Paul Adeyemi"] };
const CUSTODIANS = ["Helen Zhou", "Igor Banks"];
const STANDS_IN: Record<string, string> = { FIN: "Kevin Duarte", OPS: "Sofia Reyes", CUS: "Uma Patel", SAL: "Ian Fletcher", CMP: "Uma Patel", SHR: "Ian Fletcher" };
const PART_OF: Record<string, string> = { IVA: "BHB", ORO: "ORC", PTI: "WMS", CMT: "SCH" };

export async function addSampleContacts(db: PrismaClient) {
  const person: Record<string, string> = {};
  for (const [names, jobTitle] of [[[...new Set(Object.values(SUPPORT).flat())], "Support Specialist"], [CUSTODIANS, "System Custodian"]] as const)
    for (const fullName of names) {
      const email = `${fullName.toLowerCase().replace(" ", ".")}@example.org`;
      person[fullName] = (await db.person.upsert({ where: { email }, update: {}, create: { fullName, jobTitle, email } })).id;
    }
  for (const p of await db.person.findMany({ select: { id: true, fullName: true } })) person[p.fullName] ??= p.id;

  const apps = await db.application.findMany({ where: { archivedAt: null }, include: { businessArea: true, assignments: true }, orderBy: { code: "asc" } });
  const id = Object.fromEntries(apps.map((a) => [a.code, a.id]));
  for (const [i, a] of apps.entries()) {
    const area = a.businessArea.code;
    const has = (role: string) => a.assignments.filter((x) => x.role === role);
    const add = (role: "support" | "custodian" | "dev_manager", name: string | undefined, isPrimary: boolean) =>
      name && person[name] && !has(role).some((x) => x.personId === person[name]) ? db.assignment.create({ data: { applicationId: a.id, role, personId: person[name]!, isPrimary } }) : null;
    const known = a.code === "BHB";
    // One app in seven has nobody named for support, and one in three has no backup.
    if (SUPPORT[area] && !has("support").length && (known || i % 7 !== 3)) {
      await add("support", SUPPORT[area][0], true);
      if (known || i % 3 !== 1) await add("support", SUPPORT[area][1], false);
    }
    if (!has("custodian").length && (known || i % 4 !== 2)) {
      await add("custodian", CUSTODIANS[i % 2], true);
      if (known || i % 2 === 0) await add("custodian", CUSTODIANS[(i + 1) % 2], false);
    }
    if (has("dev_manager").length === 1 && (known || i % 2 === 0)) {
      await db.assignment.update({ where: { id: has("dev_manager")[0]!.id }, data: { isPrimary: true } });
      await add("dev_manager", STANDS_IN[area], false);
    }
    const parent = PART_OF[a.code] && id[PART_OF[a.code]!];
    await db.application.update({ where: { id: a.id }, data: { catalogId: a.catalogId ?? `SYS-${1001 + i}`, parentId: a.parentId ?? parent ?? null } });
  }

  const reached = await db.person.findMany({ where: { phone: null, assignments: { some: { role: { in: ["support", "custodian", "dev_manager", "business_owner"] } } } }, orderBy: { fullName: "asc" }, select: { id: true } });
  for (const [i, p] of reached.entries()) await db.person.update({ where: { id: p.id }, data: { phone: `555-555-01${String(i).padStart(2, "0")}` } });
}
