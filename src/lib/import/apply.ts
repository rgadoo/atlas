/**
 * Loads what an import compares against, and writes a reviewed plan in one transaction.
 * If anything fails, nothing is saved.
 */
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";
import { diffFields, readAppFields, saveChanges } from "@/lib/changes";
import { calendarDay } from "@/lib/scoring";
import { feedForFile } from "@/lib/forms/feeds";
import { familyAndVersion, makeCode } from "./cells";
import { readColumnMap, readDecisions, planImport, storeColumnMap, LINK_FIELDS, type AppWrite, type Assignee, type Plan, type Snapshot } from "./plan";
import type { Role } from "./fields";
import type { SheetRows } from "./read";
import { capture, type UndoRecord } from "./undo";

type Tx = Prisma.TransactionClient;

export async function loadSnapshot(db: Db | Tx): Promise<Snapshot> {
  // One after another: inside a transaction these share a single connection.
  const apps = await db.application.findMany({
    include: {
      assignments: { include: { position: true }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }, { id: "asc" }] },
      stack: { where: { status: "current" } },
      sourceLinks: { where: { status: "linked" } },
      facts: { include: { field: { select: { key: true } } } },
    },
  });
  const areas = await db.businessArea.findMany();
  const people = await db.person.findMany({ select: { id: true, fullName: true, aliases: true, email: true, phone: true }, orderBy: { createdAt: "asc" } });
  const techs = await db.technology.findMany({ select: { id: true, name: true, category: true, aliases: true } });
  // Archived fields too: their names stay taken, and a sheet that fills one brings it back.
  const fields = await db.customField.findMany({ select: { key: true, label: true, type: true, options: true }, orderBy: { sortOrder: "asc" } });
  // Names settled in earlier imports, newest last so the latest answer counts.
  const settled = await db.changeSet.findMany({ where: { source: "import", status: "applied" }, orderBy: { appliedAt: "asc" }, select: { decisions: true } });
  const learned = { apps: {} as Record<string, string>, areas: {} as Record<string, string> };
  for (const s of settled) {
    const d = readDecisions(s.decisions);
    for (const [kind, said] of [["apps", d.apps], ["areas", d.areas]] as const) for (const [k, v] of Object.entries(said ?? {})) if (v.startsWith("same:")) learned[kind][k] = v.slice(5);
  }
  return {
    learned,
    apps: apps.map((a) => ({
      id: a.id,
      code: a.code,
      name: a.name,
      description: a.description,
      tier: a.tier,
      lifecycle: a.lifecycle,
      sourcing: a.sourcing,
      areaId: a.businessAreaId,
      archived: a.archivedAt !== null,
      catalogId: a.catalogId,
      parentId: a.parentId,
      assignments: a.assignments.map((x) => ({ role: x.role, personId: x.personId, positionTitle: x.position?.title ?? null, positionOpen: x.position?.status === "open", isPrimary: x.isPrimary })),
      stack: a.stack.map((s) => s.technologyId),
      links: a.sourceLinks.map((l) => ({ kind: l.linkKind, ref: l.externalRef })),
      facts: Object.fromEntries(a.facts.map((f) => [f.field.key, f.value])),
      typed: a.facts.filter((f) => f.source === "Screen edit").map((f) => f.field.key),
    })),
    fields,
    areas,
    people,
    techs,
  };
}

/** The review for one stored import run. */
export async function planForRun(db: Db | Tx, run: { rows: unknown; columnMap: unknown; decisions: unknown }) {
  const sheets = (Array.isArray(run.rows) ? run.rows : []) as SheetRows[];
  const map = readColumnMap(run.columnMap);
  const sheet = sheets[map.sheet] ?? sheets[0];
  const plan = planImport(sheet?.rows ?? [], map, readDecisions(run.decisions), await loadSnapshot(db));
  return { sheets, map, sheet, plan };
}

const AREA_COLORS = ["#8B7CF6", "#38BDF8", "#2DD4BF", "#F472B6", "#FBBF24", "#9CA3AF", "#4ADE80", "#FB923C", "#A78BFA", "#22D3EE"];
const SOURCE_NAME = { github: "GitHub", jenkins: "Jenkins", veracode: "Veracode" } as const;

export class ApplyError extends Error {}

/** What the review warned about, kept so it can still be read after applying. */
export type RunNote = { row: number; name: string; says: string[] };
const notesOf = (plan: Plan): RunNote[] =>
  plan.rows
    .map((r) => ({ row: r.row, name: r.name, says: [...r.issues, ...(r.blanks.length ? [`Blank in the file, kept: ${r.blanks.join(", ")}`] : []), ...(r.kept.length ? [`Different in the file, Atlas kept its own: ${r.kept.join(", ")}`] : [])] }))
    .filter((n) => n.says.length)
    .slice(0, 500);

/**
 * Applies a draft import. Re-plans inside the transaction so the review can't be stale,
 * and claims the run first so a double click can't apply it twice.
 */
export async function applyRun(db: Db, runId: string, today = new Date()) {
  return db.$transaction(
    async (tx) => {
      // One import at a time, and none in the middle of somebody's save: the review below must match what is written.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7264001)`;
      await tx.$queryRaw`SELECT "id" FROM "application" ORDER BY "id" FOR UPDATE`;
      const run = await tx.changeSet.findUnique({ where: { id: runId } });
      if (!run || run.source !== "import" || run.status !== "draft") throw new ApplyError("This import was already applied or discarded.");
      const claim = await tx.changeSet.updateMany({ where: { id: runId, status: "draft" }, data: { status: "applied", appliedAt: today } });
      if (claim.count !== 1) throw new ApplyError("This import was already applied or discarded.");

      const { plan } = await planForRun(tx, run);
      if (plan.mappingIssues.length) throw new ApplyError(plan.mappingIssues[0]);
      if (plan.blocking) throw new ApplyError("Answer the questions first.");
      const { undo, ...result } = await writePlan(tx, plan, run.fileName ?? "spreadsheet", run.id, today);
      // Columns that became fields now point at them, so the next copy of this sheet fills the same ones.
      if (plan.newFields.length) {
        const map = readColumnMap(run.columnMap);
        for (const f of plan.newFields) map.added[f.column] = f.key;
        await tx.changeSet.update({ where: { id: runId }, data: { columnMap: storeColumnMap(map) } });
      }
      // The file is now a source of its own, unless the person said which one it belongs to.
      const feedId = run.feedId ?? (await feedForFile(tx, run.fileName));
      await tx.changeSet.update({ where: { id: runId }, data: { feedId, undo, counts: { ...plan.counts, ...result, notes: notesOf(plan) } } });
      return result;
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

async function writePlan(tx: Tx, plan: Plan, fileName: string, runId: string, today: Date) {
  // Opening dates are calendar days in the team's time zone.
  const day = calendarDay(today);
  // The change log: the apps this import updates, as they are before it writes anything.
  const before = await readAppFields(tx, plan.rows.flatMap((r) => ((r.status === "update" || r.status === "new") && r.write?.appId ? [r.write.appId] : [])));
  const touched: string[] = [];
  // For "Undo this import": what each app held before, and everything this import creates.
  const existing = plan.rows.flatMap((r) => (r.write?.appId ? [r.write.appId] : []));
  const was = await capture(tx, existing);
  const made: UndoRecord["made"] = { apps: [], people: [], areas: [], techs: [], fields: [], personAliases: [], techAliases: [], reach: [] };

  // Business areas
  const areas = await tx.businessArea.findMany();
  const areaCodes = new Set(areas.map((a) => a.code.toLowerCase()));
  let order = areas.reduce((m, a) => Math.max(m, a.sortOrder), -1);
  const newAreaId = new Map<string, string>();
  const ensureArea = async (name: string) => {
    const key = name.toLowerCase();
    if (newAreaId.has(key)) return newAreaId.get(key)!;
    const found = areas.find((a) => a.name.toLowerCase() === key);
    if (found) return found.id;
    const code = makeCode(name, (c) => areaCodes.has(c.toLowerCase()));
    areaCodes.add(code.toLowerCase());
    order++;
    const a = await tx.businessArea.create({ data: { name, code, color: AREA_COLORS[order % AREA_COLORS.length]!, sortOrder: order } });
    newAreaId.set(key, a.id);
    made.areas.push(a.id);
    return a.id;
  };
  for (const name of plan.newAreas) await ensureArea(name);

  // Added fields: new ones, then new answers on the lists of those that exist.
  let fieldOrder = ((await tx.customField.aggregate({ _max: { sortOrder: true } }))._max.sortOrder ?? -1) + 1;
  // Fields from one sheet are listed together, under its name.
  const sheetName = fileName.replace(/\.[a-z0-9]+$/i, "").replace(/[-_]+/g, " ").trim().slice(0, 40);
  const groupName = sheetName ? sheetName.charAt(0).toUpperCase() + sheetName.slice(1) : undefined;
  // A column that is new in a later copy goes beside the ones the sheet already fills.
  const fills = Object.keys(Object.assign({}, ...plan.rows.map((r) => r.write?.facts ?? {})));
  const beside = plan.newFields.length ? await tx.customField.findFirst({ where: { key: { in: fills } }, orderBy: { sortOrder: "asc" }, select: { groupName: true } }) : null;
  for (const f of plan.newFields) made.fields.push((await tx.customField.create({ data: { groupName: beside?.groupName ?? groupName, key: f.key, label: f.label, type: f.type, options: f.options, sortOrder: fieldOrder++ } })).id);
  for (const o of plan.newOptions) {
    const f = await tx.customField.findUnique({ where: { key: o.key }, select: { options: true } });
    if (f && !f.options.includes(o.option)) await tx.customField.update({ where: { key: o.key }, data: { options: { push: o.option } } });
  }
  const answered = [...new Set(plan.rows.flatMap((r) => Object.keys(r.write?.facts ?? {})))];
  await tx.customField.updateMany({ where: { key: { in: answered }, archivedAt: { not: null } }, data: { archivedAt: null } });
  const fieldId = new Map((await tx.customField.findMany({ where: { key: { in: answered } }, select: { id: true, key: true } })).map((f) => [f.key, f.id]));

  // Technology: new entries, then the spellings learned during review.
  const newTechId = new Map<string, string>();
  for (const t of plan.newTech) {
    const existing = await tx.technology.findUnique({ where: { name: t.name } });
    const { family, version } = familyAndVersion(t.name);
    const id = existing?.id ?? (await tx.technology.create({ data: { name: t.name, family, version, category: t.category, datesSource: "manual" } })).id;
    if (!existing) made.techs.push(id);
    newTechId.set(t.key, id);
  }
  for (const a of plan.techAliases) {
    const t = await tx.technology.findUnique({ where: { id: a.techId }, select: { aliases: true } });
    if (t && !t.aliases.some((x) => x.toLowerCase() === a.alias.toLowerCase())) {
      await tx.technology.update({ where: { id: a.techId }, data: { aliases: { push: a.alias } } });
      made.techAliases.push({ id: a.techId, alias: a.alias });
    }
  }

  // People
  const newPersonId = new Map<string, string>();
  for (const p of plan.newPeople) {
    const { id } = await tx.person.create({ data: { fullName: p.fullName } });
    newPersonId.set(p.key, id);
    made.people.push(id);
  }
  const aliases = [
    ...plan.personAliases,
    ...plan.newPersonAliases.flatMap((a) => (newPersonId.has(a.newKey) ? [{ personId: newPersonId.get(a.newKey)!, alias: a.alias }] : [])),
  ];
  for (const a of aliases) {
    const p = await tx.person.findUnique({ where: { id: a.personId }, select: { aliases: true, fullName: true } });
    if (p && p.fullName.toLowerCase() !== a.alias.toLowerCase() && !p.aliases.some((x) => x.toLowerCase() === a.alias.toLowerCase())) {
      await tx.person.update({ where: { id: a.personId }, data: { aliases: { push: a.alias } } });
      made.personAliases.push({ id: a.personId, alias: a.alias });
    }
  }
  const personId = (a: Extract<Assignee, { person: unknown }>) => ("id" in a.person ? a.person.id : newPersonId.get(a.person.newKey)!);

  for (const { person, field, value } of plan.reach) {
    const id = "id" in person ? person.id : newPersonId.get(person.newKey)!;
    await tx.person.update({ where: { id }, data: { [field]: value } });
    made.reach!.push({ id, field, value });
  }

  // Data sources the links need (normally present from the reference data).
  const sourceId: Record<string, string> = {};
  for (const l of LINK_FIELDS) {
    const s = await tx.dataSource.upsert({ where: { kind: l.source }, update: {}, create: { kind: l.source, name: SOURCE_NAME[l.source] } });
    sourceId[l.kind] = s.id;
  }

  let added = 0;
  let updated = 0;
  const idOfCode = new Map<string, string>();
  const parents: { id: string; parent: NonNullable<AppWrite["parent"]> }[] = [];
  for (const row of plan.rows) {
    // An answer the sheet repeats unchanged is still confirmed by it: its date moves on.
    if (row.status === "same" && row.write?.appId) await saveFacts(tx, row.write.appId, row.write.facts, fieldId, fileName, day);
    if (row.status !== "new" && row.status !== "update") continue;
    const w = row.write!;
    const areaId = w.area ? ("id" in w.area ? w.area.id : await ensureArea(w.area.newName)) : undefined;
    const fields = {
      code: w.code,
      name: w.name,
      ...(w.description !== undefined && { description: w.description }),
      ...(areaId && { businessAreaId: areaId }),
      ...(w.tier !== undefined && { tier: w.tier }),
      ...(w.lifecycle && { lifecycle: w.lifecycle }),
      ...(w.sourcing && { sourcing: w.sourcing }),
      ...(w.stack?.raw != null && { stackRaw: w.stack.raw }),
      ...(w.catalogId && { catalogId: w.catalogId }),
      ...(w.restore && { archivedAt: null }),
    };
    const appId = w.appId
      ? (await tx.application.update({ where: { id: w.appId }, data: fields })).id
      : (await tx.application.create({ data: { ...fields, businessAreaId: areaId ?? (await ensureArea("Unassigned")) } })).id;
    if (w.appId) updated++;
    else {
      added++;
      made.apps.push(appId);
    }
    touched.push(appId);
    idOfCode.set(w.code.toLowerCase(), appId);
    if (w.parent) parents.push({ id: appId, parent: w.parent });

    for (const [role, list] of Object.entries(w.roles) as [Role, Assignee[]][]) await setRole(tx, appId, role, list, personId, day, w.keepOthers && !w.exact.includes(role));

    if (w.stack) {
      const want = [...new Set(w.stack.techs.map((t) => ("id" in t ? t.id : newTechId.get(t.newKey)!)))];
      const scope = w.stack.scope === "all" ? {} : { technology: { category: { in: w.stack.scope } } };
      await tx.applicationTechnology.deleteMany({ where: { applicationId: appId, status: "current", technologyId: { notIn: want }, ...scope } });
      await tx.applicationTechnology.createMany({ data: want.map((technologyId) => ({ applicationId: appId, technologyId, status: "current" as const })), skipDuplicates: true });
    }

    for (const [kind, ref] of Object.entries(w.links) as [keyof typeof w.links, string][]) {
      const dataSourceId = sourceId[kind]!;
      await tx.sourceLink.updateMany({ where: { applicationId: appId, linkKind: kind, status: "linked", NOT: { externalRef: ref } }, data: { status: "rejected", isPrimary: false } });
      await tx.sourceLink.upsert({
        where: { dataSourceId_linkKind_externalRef_applicationId: { dataSourceId, linkKind: kind, externalRef: ref, applicationId: appId } },
        update: { status: "linked", isPrimary: true },
        create: { dataSourceId, linkKind: kind, externalRef: ref, applicationId: appId, status: "linked", isPrimary: true },
      });
    }

    await saveFacts(tx, appId, w.facts, fieldId, fileName, day);

    await tx.activity.create({
      data: {
        applicationId: appId,
        kind: "import",
        summary: w.appId ? `Updated from ${fileName}: ${row.changes.map((c) => c.split(":")[0]).join(", ")}` : `Added from ${fileName}`,
        actor: "Import",
        detail: { runId, row: row.row, changes: row.changes },
      },
    });
  }

  // Once every app of the file exists, since a parent may be listed below its parts.
  for (const { id, parent } of parents) await tx.application.update({ where: { id }, data: { parentId: "id" in parent ? parent.id : idOfCode.get(parent.code.toLowerCase())! } });

  await saveChanges(tx, runId, diffFields(before, await readAppFields(tx, touched)));

  await tx.activity.create({
    data: {
      kind: "import",
      summary: `${fileName} imported: ${added} new, ${updated} updated${plan.newPeople.length ? `, ${plan.newPeople.length} new people` : ""}`,
      actor: "Import",
      detail: { runId },
    },
  });
  const undo: UndoRecord = { was, now: await capture(tx, [...existing, ...made.apps]), made };
  return { added, updated, undo };
}

async function saveFacts(tx: Tx, applicationId: string, facts: Record<string, string>, fieldId: ReadonlyMap<string, string>, source: string, asOf: Date) {
  for (const [key, value] of Object.entries(facts)) {
    const id = fieldId.get(key)!;
    await tx.fieldValue.upsert({ where: { fieldId_applicationId: { fieldId: id, applicationId } }, update: { value, source, asOf }, create: { fieldId: id, applicationId, value, source, asOf } });
  }
}

/**
 * Makes one role on one app match the sheet. People are kept, added or removed;
 * open positions are matched by title so a re-import doesn't open duplicates.
 */
async function setRole(tx: Tx, applicationId: string, role: Role, list: Assignee[], personId: (a: Extract<Assignee, { person: unknown }>) => string, day: Date, keepOthers: boolean) {
  const current = await tx.assignment.findMany({ where: { applicationId, role }, include: { position: true } });
  const keep = new Set<string>();

  for (const a of list) {
    if ("person" in a) {
      const id = personId(a);
      const found = current.find((c) => c.personId === id);
      if (found) {
        keep.add(found.id);
        if (found.isPrimary !== a.primary) await tx.assignment.update({ where: { id: found.id }, data: { isPrimary: a.primary } });
      } else {
        const created = await tx.assignment.create({ data: { applicationId, role, personId: id, isPrimary: a.primary } });
        keep.add(created.id);
      }
    } else {
      const found = current.find((c) => !keep.has(c.id) && c.positionId && c.position?.status === "open" && c.position.title.toLowerCase() === a.open.toLowerCase());
      if (found) {
        keep.add(found.id);
        if (found.isPrimary !== a.primary) await tx.assignment.update({ where: { id: found.id }, data: { isPrimary: a.primary } });
      } else {
        const position = await tx.position.create({ data: { title: a.open, status: "open", openedOn: day } });
        const created = await tx.assignment.create({ data: { applicationId, role, positionId: position.id, isPrimary: a.primary } });
        keep.add(created.id);
      }
    }
  }

  for (const c of keepOthers ? [] : current) {
    if (keep.has(c.id)) continue;
    await tx.assignment.delete({ where: { id: c.id } });
    // An open position the import created for this slot goes with it once nothing points to it.
    if (c.positionId && c.position?.status === "open" && (await tx.assignment.count({ where: { positionId: c.positionId } })) === 0)
      await tx.position.delete({ where: { id: c.positionId } });
  }
}
