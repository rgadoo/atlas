/**
 * Undo for what belongs to an app but isn't one of its fields: integrations, documents, reviews, readiness
 * answers and notes. Each save keeps the whole row as it was and as it became, next to the app fields that
 * undo.ts keeps, and shows in the app's history like any other change.
 */
import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;
type Row = { [column: string]: Prisma.InputJsonValue | null };
export type ThingKind = "integration" | "document" | "assessment" | "signal" | "note";
/** One saved row. `was` is null when the save added it, `now` is null when the save removed it. */
export type Thing = { kind: ThingKind; id: string; label: string; was: Row | null; now: Row | null };

/** As it reads back from the database's JSON, without the time of the last write. */
const plain = (row: object | null): Row | null => {
  if (!row) return null;
  const copy = JSON.parse(JSON.stringify(row)) as Row;
  delete copy.updatedAt;
  return copy;
};
const flat = (row: Row | null) => JSON.stringify(row && Object.entries(row).sort(([a], [b]) => (a < b ? -1 : 1)));

/** The few calls every one of these tables answers the same way. */
type Table = {
  findUnique(a: { where: { id: string } }): Promise<object | null>;
  create(a: { data: Row }): Promise<object>;
  update(a: { where: { id: string }; data: Row }): Promise<object>;
  delete(a: { where: { id: string } }): Promise<object>;
};
const table = (tx: Tx, kind: ThingKind) => ({ integration: tx.integration, document: tx.document, assessment: tx.assessment, signal: tx.signal, note: tx.note })[kind] as unknown as Table;

/** Records one save so it shows in the history of these apps and can be undone. Nothing is recorded when nothing changed. */
export async function recordThing(tx: Tx, t: { kind: ThingKind; id: string; label: string; field: string; apps: (string | null | undefined)[]; was: object | null; now: object | null; oldText: string | null; newText: string | null }) {
  const thing: Thing = { kind: t.kind, id: t.id, label: t.label, was: plain(t.was), now: plain(t.now) };
  if (flat(thing.was) === flat(thing.now)) return;
  const undo = { was: {}, now: {}, made: { apps: [], people: [], areas: [], techs: [], fields: [], personAliases: [], techAliases: [] }, things: [thing] };
  await tx.changeSet.create({
    data: {
      source: "screen",
      actor: "Screen edit",
      status: "applied",
      appliedAt: new Date(),
      undo,
      changes: { create: [...new Set(t.apps.filter((a): a is string => !!a))].map((applicationId) => ({ applicationId, field: t.field, oldValue: t.oldText ?? undefined, newValue: t.newText ?? undefined })) },
    },
  });
}

/** Puts back each row that is still as the save left it. Returns how many, and what was left alone. */
export async function restoreThings(tx: Tx, things: Thing[]): Promise<{ restored: number; kept: string[] }> {
  const kept: string[] = [];
  for (const t of things) {
    const rows = table(tx, t.kind);
    const have = plain(await rows.findUnique({ where: { id: t.id } }));
    if (flat(have) !== flat(t.now)) {
      kept.push(`${t.label}: changed since`);
      continue;
    }
    if (!t.was) await rows.delete({ where: { id: t.id } });
    else if (!t.now) await rows.create({ data: t.was });
    else await rows.update({ where: { id: t.id }, data: t.was });
  }
  return { restored: things.length - kept.length, kept };
}
