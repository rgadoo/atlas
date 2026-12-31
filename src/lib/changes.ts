/**
 * The change log: every write to an app's facts records, field by field, what it was and what it became.
 *
 * Writers don't list their changes by hand. They read the app's fields before and after writing
 * (readAppFields) and the difference is stored, so the import, the forms and later connectors all record
 * changes the same way and none can forget a field.
 */
import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";
import { capture, undoOf } from "@/lib/import/undo";
import { READINESS } from "@/lib/metrics";
import { primaryLink, ROLE_LABEL } from "@/lib/format";
import { roleLabel, type Vocab } from "@/lib/vocab";

type Tx = Prisma.TransactionClient;

/** A field's value, normalised so equal facts compare equal. Empty text and empty lists are null. */
export type FieldValue = string | number | boolean | string[] | null;
export type AppFields = Record<string, FieldValue>;
export type FieldChange = { applicationId: string; field: string; oldValue: FieldValue; newValue: FieldValue };

const ROLES = ["business_owner", "dev_manager", "support", "custodian", "principal_architect", "developer", "dba", "analyst", "other"] as const;
const LINKS = [
  { kind: "repository", label: "Repository" },
  { kind: "pipeline", label: "Build pipeline" },
  { kind: "security_profile", label: "Security scan" },
] as const;

/** Every field the log tracks. Keys never change (history and, later, spreadsheets refer to them); labels can. */
export const FIELD_LABEL: Record<string, string> = {
  code: "Code",
  name: "Name",
  description: "Description",
  business_area: "Business area",
  tier: "Tier",
  lifecycle: "Lifecycle",
  sourcing: "Built by",
  archived: "Archived",
  stack: "Stack",
  target: "Moving to",
  data_tags: "Data it holds",
  catalog_id: "Catalog ID",
  parent: "Part of",
  ...Object.fromEntries(ROLES.map((r) => [`role.${r}`, ROLE_LABEL[r] ?? r])),
  ...Object.fromEntries(LINKS.map((l) => [`link.${l.kind}`, l.label])),
};

const text = (s: string | null | undefined): FieldValue => (s && s.trim() ? s : null);
const list = (xs: string[]): FieldValue => (xs.length ? xs : null);

/** The tracked fields of each app, read inside the caller's transaction. Apps that don't exist are left out. */
export async function readAppFields(db: Db | Tx, appIds: string[]): Promise<Map<string, AppFields>> {
  const out = new Map<string, AppFields>();
  if (!appIds.length) return out;
  const apps = await db.application.findMany({
    where: { id: { in: [...new Set(appIds)] } },
    include: {
      businessArea: { select: { name: true } },
      parent: { select: { name: true } },
      assignments: { include: { person: { select: { fullName: true } }, position: { select: { title: true, status: true } } } },
      stack: { include: { technology: { select: { name: true } } } },
      sourceLinks: { where: { status: "linked" } },
      facts: { include: { field: { select: { key: true } } } },
    },
  });
  for (const a of apps) {
    const names = (status: string) => a.stack.filter((s) => s.status === status).map((s) => s.technology.name).sort((x, y) => x.localeCompare(y));
    const f: AppFields = {
      code: a.code,
      name: a.name,
      description: text(a.description),
      business_area: a.businessArea.name,
      tier: a.tier,
      lifecycle: a.lifecycle,
      sourcing: a.sourcing,
      archived: a.archivedAt !== null,
      stack: list(names("current")),
      target: list(names("target")),
      catalog_id: text(a.catalogId),
      parent: a.parent?.name ?? null,
      data_tags: list([...a.dataTags].sort((x, y) => x.localeCompare(y))),
    };
    for (const role of ROLES) {
      const entries = a.assignments
        .filter((x) => x.role === role)
        .map((x) => {
          const who = x.person ? x.person.fullName : `Open position: ${x.position?.title ?? "unnamed"}`;
          return { who: x.isPrimary ? `${who} (primary)` : who, primary: x.isPrimary };
        })
        // Order doesn't matter, only who: primary first, then by name.
        .sort((x, y) => Number(y.primary) - Number(x.primary) || x.who.localeCompare(y.who));
      f[`role.${role}`] = list(entries.map((e) => e.who));
    }
    for (const l of LINKS) f[`link.${l.kind}`] = primaryLink(a.sourceLinks, l.kind)?.externalRef ?? null;
    for (const x of a.facts) f[`x.${x.field.key}`] = x.value;
    out.set(a.id, f);
  }
  return out;
}

const same = (x: FieldValue | undefined, y: FieldValue | undefined) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null);

/**
 * What changed between two readings. An app missing from `before` is new: its filled-in fields are
 * recorded as set from empty (an app that isn't archived records nothing for "archived").
 */
export function diffFields(before: Map<string, AppFields>, after: Map<string, AppFields>): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const [applicationId, now] of after) {
    const was = before.get(applicationId);
    // The built-in fields, then any added field either reading has ("x.<key>").
    for (const field of new Set([...Object.keys(FIELD_LABEL), ...Object.keys(was ?? {}), ...Object.keys(now)])) {
      const oldValue = was ? (was[field] ?? null) : field === "archived" ? false : null;
      const newValue = now[field] ?? null;
      if (!same(oldValue, newValue)) changes.push({ applicationId, field, oldValue: was ? oldValue : null, newValue });
    }
  }
  return changes;
}

const json = (v: FieldValue) => (v === null ? Prisma.DbNull : v);

/** Stores the changes under a change set. */
export async function saveChanges(tx: Tx, changeSetId: string, changes: FieldChange[]) {
  if (!changes.length) return;
  await tx.change.createMany({
    data: changes.map((c) => ({ changeSetId, applicationId: c.applicationId, field: c.field, oldValue: json(c.oldValue), newValue: json(c.newValue) })),
  });
}

type Note = Prisma.ActivityUncheckedCreateInput;

/**
 * A save made on screen: runs `write` in one transaction and records what it changed on these apps as
 * one applied change set. Nothing is recorded when nothing changed. `note` says what the activity feed
 * shows; it is saved with the change, so the two can't disagree.
 *
 * The apps are held until the save is done, so two people saving the same app go one after the other.
 */
export async function screenChange<T>(
  db: Db,
  appIds: string[],
  write: (tx: Tx) => Promise<T>,
  { actor = "Screen edit", feedId = null, note, views }: { actor?: string; feedId?: string | null; note?: (changes: FieldChange[], result: T) => Note | Note[] | null; /** Saved questions the write reworded, for undoing it. */ views?: (result: T) => { id: string; was: string; now: string }[] } = {},
): Promise<{ result: T; changes: FieldChange[] }> {
  return db.$transaction(
    async (tx) => {
      const ids = [...new Set(appIds)];
      // Always in the same order, so two saves of several apps can't block each other.
      if (ids.length) await tx.$queryRaw`SELECT "id" FROM "application" WHERE "id" = ANY(${ids}::uuid[]) ORDER BY "id" FOR UPDATE`;
      const before = await readAppFields(tx, ids);
      const was = await capture(tx, ids);
      const result = await write(tx);
      const changes = diffFields(before, await readAppFields(tx, ids));
      if (changes.length) {
        const set = await tx.changeSet.create({ data: { source: "screen", actor, status: "applied", appliedAt: new Date(), feedId, undo: undoOf(was, await capture(tx, ids), views?.(result)) ?? Prisma.DbNull } });
        await saveChanges(tx, set.id, changes);
      }
      const said = [note?.(changes, result) ?? []].flat();
      if (said.length) await tx.activity.createMany({ data: said });
      return { result, changes };
    },
    // One fact typed for every app takes longer than the usual five seconds allow.
    { timeout: 60_000, maxWait: 10_000 },
  );
}

/** What belongs to an app without being one of its fields (src/lib/import/things.ts). */
const THING_LABEL: Record<string, string> = { integration: "Integration", document: "Document", review: "Review", note: "Note" };

/** A field's name in the site's words (Settings → Wording). */
export function fieldLabel(field: string, v: Vocab, added: ReadonlyMap<string, string> = new Map()): string {
  if (field.startsWith("x.")) return added.get(field.slice(2)) ?? field.slice(2).replace(/_/g, " ");
  if (field === "business_area") return v.businessArea;
  if (field.startsWith("role.")) return roleLabel(v, field.slice(5));
  if (field.startsWith("check.")) return READINESS.find((r) => r.key === field.slice(6))?.label ?? "Readiness";
  return THING_LABEL[field] ?? FIELD_LABEL[field] ?? field;
}

/** How a stored value reads in history. */
export function showValue(field: string, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  // Stored as "(primary)"; a developer who is one is the lead.
  if (Array.isArray(value)) return value.join(", ").replaceAll(" (primary)", value.length < 2 ? "" : field === "role.developer" ? " (lead)" : " (main)");
  if (field === "archived") return value ? "Yes" : "No";
  if (field === "lifecycle" || field === "sourcing") {
    const s = String(value).replace(/_/g, " ");
    return s === "in house" ? "In-house" : s === "saas" ? "SaaS" : s.charAt(0).toUpperCase() + s.slice(1);
  }
  return String(value);
}
