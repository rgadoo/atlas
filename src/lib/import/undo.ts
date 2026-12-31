/**
 * "Undo this import", and undoing one save made on screen. When an import is applied it stores what each app held before and after it, piece by
 * piece. Undoing puts back the pieces that still hold what the import left. A piece somebody has changed since
 * stays as they made it, and what an import created goes only when nothing else uses it.
 */
import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";
import { restoreThings, type Thing } from "./things";
import { diffFields, readAppFields, saveChanges, type FieldValue } from "@/lib/changes";

type Tx = Prisma.TransactionClient;
type Json = Prisma.InputJsonValue;
/** App id → piece name ("tier", "role.developer", "stack", "links.repository", "fact.<field id>") → what it holds. */
export type Pieces = Record<string, Record<string, Json | null>>;
export type UndoRecord = {
  was: Pieces;
  now: Pieces;
  made: { apps: string[]; people: string[]; areas: string[]; techs: string[]; fields: string[]; personAliases: { id: string; alias: string }[]; techAliases: { id: string; alias: string }[]; /** Emails and phone numbers given to people who had none. */ reach?: { id: string; field: "email" | "phone"; value: string }[] };
  /** Integrations, documents, reviews, readiness answers and notes (things.ts). */
  things?: Thing[];
  /** Saved questions the save reworded. */
  views?: { id: string; was: string; now: string }[];
};
type Slot = { personId: string | null; position: { id: string; title: string; open: boolean; openedOn: string | null } | null; isPrimary: boolean };
type LinkPiece = { id: string; status: "suggested" | "linked" | "rejected"; isPrimary: boolean };
type FactPiece = { value: string; source: string; asOf: string };

const ROLES = ["business_owner", "dev_manager", "support", "custodian", "principal_architect", "developer", "dba", "analyst", "other"] as const;
const STACKS = ["current", "target"] as const;
const KINDS = ["repository", "pipeline", "security_profile"] as const;
const BASIC = ["code", "name", "description", "businessAreaId", "tier", "lifecycle", "stackRaw", "sourcing", "dataTags", "catalogId", "parentId"] as const;
const sorted = <T,>(xs: T[]) => xs.map((x) => ({ x, k: JSON.stringify(x) })).sort((a, b) => (a.k < b.k ? -1 : 1)).map((o) => o.x);
/** JSON from the database comes back with its keys in another order. */
const flat = (v: unknown): string => JSON.stringify(v ?? null, (_, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
const equal = (a: unknown, b: unknown) => flat(a) === flat(b);
/** The same as an older record, which doesn't have the pieces Atlas has learned to keep since: those must still be empty. */
const equalTo = (have: Record<string, Json | null>, then: Record<string, Json | null> | undefined) =>
  !!then && equal(Object.fromEntries(Object.entries(have).filter(([k, v]) => k in then || !(v === null || (Array.isArray(v) && !v.length)))), then);

/** Everything an import can change on these apps. */
export async function capture(tx: Tx, ids: string[]): Promise<Pieces> {
  if (!ids.length) return {};
  const apps = await tx.application.findMany({ where: { id: { in: ids } }, include: { assignments: { include: { position: true } }, stack: true, sourceLinks: true, facts: true } });
  return Object.fromEntries(
    apps.map((a) => {
      const p: Record<string, Json | null> = { archivedAt: a.archivedAt?.toISOString() ?? null };
      for (const k of BASIC) p[k] = a[k];
      for (const role of ROLES)
        p[`role.${role}`] = sorted(
          a.assignments.filter((x) => x.role === role).map((x): Slot => ({ personId: x.personId, position: x.position && { id: x.position.id, title: x.position.title, open: x.position.status === "open", openedOn: x.position.openedOn?.toISOString() ?? null }, isPrimary: x.isPrimary })),
        );
      for (const status of STACKS) p[`stack.${status}`] = sorted(a.stack.filter((s) => s.status === status).map((s) => ({ id: s.technologyId, note: s.note })));
      for (const kind of KINDS) p[`links.${kind}`] = sorted(a.sourceLinks.filter((l) => l.linkKind === kind).map((l): LinkPiece => ({ id: l.id, status: l.status, isPrimary: l.isPrimary })));
      for (const f of a.facts) p[`fact.${f.fieldId}`] = { value: f.value, source: f.source, asOf: f.asOf.toISOString() } satisfies FactPiece;
      return [a.id, p];
    }),
  );
}

/**
 * What one save made on screen needs to be undone: the apps it changed. Null when undoing would put nothing back:
 * a new app (it is archived instead), or a change to a person, technology or area that apps only point to.
 */
export function undoOf(was: Pieces, now: Pieces, views?: UndoRecord["views"]): UndoRecord | null {
  const changed = Object.keys(now).filter((id) => !equal(was[id], now[id]));
  if (!changed.length || changed.some((id) => !was[id])) return null;
  const only = (p: Pieces) => Object.fromEntries(changed.map((id) => [id, p[id] ?? {}]));
  return { was: only(was), now: only(now), made: { apps: [], people: [], areas: [], techs: [], fields: [], personAliases: [], techAliases: [] }, ...(views?.length ? { views } : {}) };
}

export class UndoError extends Error {}
export type Undone = { restored: number; removed: number; kept: string[] };

export async function undoRun(db: Db, runId: string, today = new Date()): Promise<Undone> {
  return db.$transaction(
    async (tx) => {
      // The same lock as applying, so an undo and an import never overlap.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(7264001)`;
      await tx.$queryRaw`SELECT "id" FROM "application" ORDER BY "id" FOR UPDATE`;
      const run = await tx.changeSet.findUnique({ where: { id: runId } });
      const thing = run?.source === "import" ? "import" : "change";
      if (!run || run.status !== "applied") throw new UndoError(`This ${thing} was already undone.`);
      if (!run.undo) throw new UndoError(`This ${thing} was made before Atlas could undo one.`);
      const { was, now, made, things = [], views = [] } = run.undo as unknown as UndoRecord;
      if (run.source !== "import" && !things.length && !Object.values(was).some((p) => Object.keys(p).length)) throw new UndoError("There is nothing here to put back. An application that was added can be archived instead.");
      await tx.changeSet.update({ where: { id: runId }, data: { status: "undone" } });

      const kept: string[] = [];
      const old = Object.keys(was);
      const current = await capture(tx, Object.keys(now));
      const before = await readAppFields(tx, old);
      const touched = new Set<string>();

      /**
       * A later save that built on what this one left would, when undone, bring this one's values back. It is told
       * what was there before this one instead, so undoing both in any order ends where it began.
       */
      const later = await tx.changeSet.findMany({ where: { status: "applied", appliedAt: { gt: run.appliedAt ?? today }, NOT: [{ id: runId }, { undo: { equals: Prisma.DbNull } }], changes: { some: { applicationId: { in: [...Object.keys(now), ...things.flatMap((t) => [t.now?.applicationId, t.was?.applicationId, t.now?.fromApplicationId, t.now?.toApplicationId].filter((x): x is string => typeof x === "string"))] } } } }, orderBy: { appliedAt: "asc" }, select: { id: true, actor: true, source: true, fileName: true, undo: true } });
      const edited = new Set<string>();
      const handOn = async (id: string, keys: string[]) => {
        const by = new Set<string>();
        for (const k of keys)
          for (const s of later) {
            const u = s.undo as unknown as UndoRecord;
            const [a, b] = [u.was[id], u.now[id]];
            if (!a || equal(a[k], b?.[k]) || !equal(a[k], now[id]?.[k])) continue;
            if (k in was[id]!) a[k] = was[id]![k]!;
            else delete a[k];
            edited.add(s.id);
            by.add(s.source === "import" ? (s.fileName ?? "a later import") : "an edit on screen");
            break;
          }
        return [...by];
      };

      for (const id of old) {
        const have = current[id];
        if (!have) continue;
        const name = String(have.name);
        const changed = [...new Set([...Object.keys(was[id]!), ...Object.keys(now[id] ?? {})])].filter((k) => !equal(was[id]![k], now[id]?.[k]));
        const free = changed.filter((k) => equal(have[k], now[id]?.[k]));
        const held = changed.filter((k) => !free.includes(k));
        if (held.length) {
          const by = await handOn(id, held);
          kept.push(`${name}: ${held.length === 1 ? "one thing" : `${held.length} things`} changed since${by.length ? ` by ${by.join(" and ")}` : ""}`);
        }
        if (!free.length) continue;
        touched.add(id);
        await restore(tx, id, was[id]!, new Set(free), kept);
      }

      for (const t of things)
        for (const s of later) {
          const next = (s.undo as unknown as UndoRecord).things?.find((x) => x.id === t.id && equal(x.was, t.now));
          if (!next) continue;
          next.was = t.was;
          edited.add(s.id);
          break;
        }
      for (const q of views) await tx.savedView.updateMany({ where: { id: q.id, query: q.now }, data: { query: q.was } });
      const rows = await restoreThings(tx, things);
      kept.push(...rows.kept);
      // Said in the history the other way round.
      const back = rows.restored ? await tx.change.findMany({ where: { changeSetId: runId }, select: { applicationId: true, field: true, oldValue: true, newValue: true } }) : [];

      // Apps the import added, unless somebody has worked on them since.
      let removed = 0;
      // The parts of a system come before the system itself: one that stays keeps what it is part of.
      const depth = (id: string) => {
        const past = new Set<string>();
        for (let at: unknown = id; typeof at === "string" && !past.has(at); at = current[at]?.parentId) past.add(at);
        return past.size;
      };
      for (const id of [...made.apps].sort((a, b) => depth(b) - depth(a))) {
        const have = current[id];
        if (!have) continue;
        const app = await tx.application.findUniqueOrThrow({
          where: { id },
          select: {
            name: true,
            changes: { where: { changeSetId: { not: runId } }, take: 1, select: { id: true } },
            _count: { select: { notes: true, documents: true, assessments: true, integrationsFrom: true, integrationsTo: true, signals: { where: { dataSource: { kind: { not: "atlas" } } } } } },
          },
        });
        const holds = await tx.application.count({ where: { parentId: id } });
        if (!equalTo(have, now[id]) || holds || app.changes.length || Object.values(app._count).some((n) => n > 0)) {
          kept.push(`${app.name}: added by the import and worked on since`);
          continue;
        }
        const slots = await tx.assignment.findMany({ where: { applicationId: id, positionId: { not: null } }, select: { positionId: true } });
        await tx.application.delete({ where: { id } });
        await dropPositions(tx, slots.map((s) => s.positionId!));
        removed++;
      }

      for (const a of made.personAliases) {
        const p = await tx.person.findUnique({ where: { id: a.id }, select: { aliases: true } });
        if (p) await tx.person.update({ where: { id: a.id }, data: { aliases: p.aliases.filter((x) => x !== a.alias) } });
      }
      for (const a of made.techAliases) {
        const t = await tx.technology.findUnique({ where: { id: a.id }, select: { aliases: true } });
        if (t) await tx.technology.update({ where: { id: a.id }, data: { aliases: t.aliases.filter((x) => x !== a.alias) } });
      }
      for (const r of made.reach ?? []) await tx.person.updateMany({ where: { id: r.id, [r.field]: r.value }, data: { [r.field]: null } });
      // What was made only for these apps, and that nothing uses now.
      await tx.person.deleteMany({ where: { id: { in: made.people }, assignments: { none: {} }, filled: { none: {} }, email: null, phone: null, jobTitle: null, teamId: null, workDays: { none: {} } } });
      await tx.technology.deleteMany({ where: { id: { in: made.techs }, usedBy: { none: {} } } });
      await tx.businessArea.deleteMany({ where: { id: { in: made.areas }, applications: { none: {} }, teams: { none: {} } } });
      await tx.customField.deleteMany({ where: { id: { in: made.fields }, values: { none: {} } } });

      // Something this one made that a later one still uses goes when that one is undone.
      const heir = later.find((s) => edited.has(s.id) && s.source === "import");
      if (heir) {
        const to = (heir.undo as unknown as UndoRecord).made;
        for (const k of ["people", "techs", "areas", "fields"] as const) to[k] = [...new Set([...to[k], ...made[k]])];
      }
      for (const s of later) if (edited.has(s.id)) await tx.changeSet.update({ where: { id: s.id }, data: { undo: s.undo as Prisma.InputJsonValue } });

      const changes = diffFields(before, await readAppFields(tx, [...touched]));
      if (changes.length || back.length) {
        const set = await tx.changeSet.create({ data: { source: "screen", actor: run.source === "import" ? `Undo of ${run.fileName ?? "an import"}` : "Undo", status: "applied", appliedAt: today } });
        await saveChanges(tx, set.id, [...changes, ...back.map((c) => ({ applicationId: c.applicationId, field: c.field, oldValue: c.newValue as FieldValue, newValue: c.oldValue as FieldValue }))]);
      }
      if (run.source === "import") await tx.activity.create({ data: { kind: "import", summary: `Import of ${run.fileName ?? "a spreadsheet"} undone`, actor: "Import" } });
      const result = { restored: touched.size + rows.restored, removed, kept };
      await tx.changeSet.update({ where: { id: runId }, data: { counts: { ...(run.counts as object), undone: result } } });
      return result;
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
}

async function dropPositions(tx: Tx, ids: string[]) {
  await tx.position.deleteMany({ where: { id: { in: ids }, status: "open", assignments: { none: {} } } });
}

async function restore(tx: Tx, id: string, was: Record<string, Json | null>, free: ReadonlySet<string>, kept: string[]) {
  const data: Prisma.ApplicationUncheckedUpdateInput = {};
  for (const k of BASIC) if (free.has(k)) Object.assign(data, { [k]: was[k] ?? null });
  if (free.has("archivedAt")) data.archivedAt = was.archivedAt ? new Date(String(was.archivedAt)) : null;
  if (data.code && (await tx.application.findFirst({ where: { code: String(data.code), NOT: { id } }, select: { id: true } }))) {
    delete data.code;
    kept.push(`${String(was.name)}: its old code is used by another app now`);
  }
  if (data.catalogId) {
    const holder = await tx.application.findFirst({ where: { catalogId: String(data.catalogId), NOT: { id } }, select: { id: true } });
    if (holder) {
      delete data.catalogId;
      kept.push(`${String(was.name)}: its old catalog ID is used by another app now`);
    }
  }
  if (data.parentId && !(await tx.application.findUnique({ where: { id: String(data.parentId) }, select: { id: true } }))) data.parentId = null;
  if (Object.keys(data).length) await tx.application.update({ where: { id }, data });

  for (const role of ROLES) {
    if (!free.has(`role.${role}`)) continue;
    const slots = (was[`role.${role}`] ?? []) as unknown as Slot[];
    const gone = await tx.assignment.findMany({ where: { applicationId: id, role, positionId: { not: null } }, select: { positionId: true } });
    await tx.assignment.deleteMany({ where: { applicationId: id, role } });
    for (const s of slots) {
      let positionId: string | null = null;
      if (s.position) {
        // The import may have removed the opening; it comes back as it was.
        const p = s.position;
        const then = { title: p.title, status: p.open ? ("open" as const) : ("filled" as const) };
        // Open again means nobody has it.
        positionId = (await tx.position.upsert({ where: { id: p.id }, update: { ...then, ...(p.open ? { filledByPersonId: null } : {}) }, create: { id: p.id, ...then, openedOn: p.openedOn ? new Date(p.openedOn) : null } })).id;
      }
      if (s.personId && !(await tx.person.findUnique({ where: { id: s.personId }, select: { id: true } }))) continue;
      await tx.assignment.create({ data: { applicationId: id, role, personId: s.personId, positionId, isPrimary: s.isPrimary } });
    }
    await dropPositions(tx, gone.map((g) => g.positionId!));
  }
  for (const status of STACKS) {
    if (!free.has(`stack.${status}`)) continue;
    const want = was[`stack.${status}`] as unknown as { id: string; note: string | null }[];
    const there = new Set((await tx.technology.findMany({ where: { id: { in: want.map((w) => w.id) } }, select: { id: true } })).map((t) => t.id));
    await tx.applicationTechnology.deleteMany({ where: { applicationId: id, status } });
    await tx.applicationTechnology.createMany({ data: want.filter((w) => there.has(w.id)).map((w) => ({ applicationId: id, technologyId: w.id, note: w.note, status })) });
  }
  for (const kind of KINDS) {
    if (!free.has(`links.${kind}`)) continue;
    const links = was[`links.${kind}`] as unknown as LinkPiece[];
    await tx.sourceLink.deleteMany({ where: { applicationId: id, linkKind: kind, id: { notIn: links.map((l) => l.id) } } });
    for (const l of links) await tx.sourceLink.updateMany({ where: { id: l.id }, data: { status: l.status, isPrimary: l.isPrimary } });
  }
  for (const k of free) {
    if (!k.startsWith("fact.")) continue;
    const fieldId = k.slice(5);
    const f = was[k] as unknown as FactPiece | undefined;
    if (!f) await tx.fieldValue.deleteMany({ where: { applicationId: id, fieldId } });
    else {
      const field = await tx.customField.findUnique({ where: { id: fieldId }, select: { type: true, options: true } });
      if (!field) continue;
      // The answer may have been taken off the list since; without it, the next save of the form would drop it.
      if (field.type === "choice" && !field.options.includes(f.value)) await tx.customField.update({ where: { id: fieldId }, data: { options: [...field.options, f.value] } });
      const data = { value: f.value, source: f.source, asOf: new Date(f.asOf) };
      await tx.fieldValue.upsert({ where: { fieldId_applicationId: { fieldId, applicationId: id } }, update: data, create: { fieldId, applicationId: id, ...data } });
    }
  }
}
