/** The places data comes from, as people name them: adding, changing, and matching a file to one. */
import type { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";
import { sameText } from "@/lib/same-text";
import { PASTED } from "@/lib/import/read";
import { attempt, choice, FormError, text, uuid, type Raw } from "./common";

export const FEED_KINDS = ["spreadsheet", "system", "person", "document", "other"] as const;
export type FeedKind = (typeof FEED_KINDS)[number];
export const FEED_KIND_LABEL: Record<FeedKind, string> = { spreadsheet: "Spreadsheet", system: "Another system", person: "A person or team", document: "Document or wiki page", other: "Something else" };
export const feedKindLabel = (k: string) => FEED_KIND_LABEL[k as FeedKind] ?? FEED_KIND_LABEL.other;
export const REFRESH = [
  { days: 7, label: "Every week" },
  { days: 30, label: "Every month" },
  { days: 90, label: "Every 3 months" },
  { days: 180, label: "Every 6 months" },
  { days: 365, label: "Every year" },
];

/** "security-tracker.xlsx" → "security tracker". The upgrade to this version names earlier files the same way. */
export const feedName = (fileName: string) =>
  fileName
    .replace(/\.[A-Za-z0-9]+$/, "")
    .replace(/[-_\s]+/g, " ")
    .trim()
    .slice(0, 80)
    .trim();

/** A file's name without what people add to a newer copy: a version, a date, "final", "copy". */
export const copyOf = (name: string) => {
  let s = name.toLowerCase().trim();
  for (let was = ""; was !== s; ) {
    was = s;
    s = s.replace(/[\s._-]*(\(\d+\)|\b(v|ver|version|rev)\.?\s*\d+(\.\d+)*|\b(copy|final|latest|updated|new|draft)|\b\d{4}[ .-]\d{1,2}([ .-]\d{1,2})?|\b\d{1,2}[ .-]\d{1,2}[ .-]\d{2,4}|\b\d{6,8})$/, "").trim();
  }
  return s;
};

/** The source with this file's name, or the one it is a newer copy of, or null. */
export async function findFeed(db: Db | Prisma.TransactionClient, fileName: string | null) {
  const name = feedName(fileName ?? "");
  if (!name) return null;
  const same = await db.dataFeed.findFirst({ where: { name: sameText(name) } });
  if (same || name === PASTED) return same;
  // "security-tracker-v2.xlsx", "Security tracker (3).xlsx" and "security tracker 2026-12-01.xlsx" are newer copies of one file.
  const base = copyOf(name);
  const alike = base.length >= 4 ? (await db.dataFeed.findMany()).filter((f) => copyOf(f.name) === base) : [];
  return alike.length === 1 ? alike[0]! : null;
}

/** The source an applied file belongs to, made on its first import. Rows pasted without a name have none. */
export async function feedForFile(tx: Prisma.TransactionClient, fileName: string | null): Promise<string | null> {
  const name = feedName(fileName ?? "");
  if (!name || name === PASTED) return null;
  return ((await findFeed(tx, fileName)) ?? (await tx.dataFeed.create({ data: { name } }))).id;
}

/** Overdue once the time people said it should be refreshed in has passed since the last data. */
export const isDue = (f: { refreshDays: number | null }, last: Date | null, now: Date) => f.refreshDays !== null && (!last || now.getTime() - last.getTime() > f.refreshDays * 86_400_000);

export function saveFeed(db: Db, id: string | null, raw: Raw) {
  return attempt(async () => {
    const name = text(raw, "name", "Name", { required: true, max: 80 });
    if (id && !(await db.dataFeed.findUnique({ where: { id }, select: { id: true } }))) throw new FormError("This source was removed.");
    if (await db.dataFeed.findFirst({ where: { name: sameText(name), ...(id ? { NOT: { id } } : {}) } })) throw new FormError(`There is already a source called ${name}.`);
    const every = text(raw, "refreshDays", "How often", { max: 4 });
    const refreshDays = every ? Number(every) : null;
    if (refreshDays !== null && !(Number.isInteger(refreshDays) && refreshDays > 0 && refreshDays <= 3650)) throw new FormError("Pick how often from the list.");
    const data = {
      name,
      kind: choice(raw, "kind", "Kind", FEED_KINDS, "spreadsheet"),
      location: text(raw, "location", "Where it is", { max: 500 }),
      contact: text(raw, "contact", "Who to ask", { max: 200 }),
      notes: text(raw, "notes", "Notes", { max: 1000, multiline: true }),
      refreshDays,
    };
    return { id: (id ? await db.dataFeed.update({ where: { id }, data }) : await db.dataFeed.create({ data })).id };
  });
}

/** Forgets a source. Everything it filled in, and its imports, stay. */
export function deleteFeed(db: Db, id: unknown) {
  return attempt(async () => {
    const key = uuid(id);
    if (!key || !(await db.dataFeed.deleteMany({ where: { id: key } })).count) throw new FormError("This source was already removed.");
    return {};
  });
}
