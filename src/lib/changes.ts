/**
 * The change log: every write to an app's facts records, field by field, what it was and what it became.
 *
 * Writers don't list their changes by hand. They read the app's fields before and after writing
 * (readAppFields) and the difference is stored, so the import, the forms and later connectors all record
 * changes the same way and none can forget a field.
 */
import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db";
import { primaryLink, ROLE_LABEL } from "@/lib/format";
import { roleLabel, type Vocab } from "@/lib/vocab";

type Tx = Prisma.TransactionClient;

/** A field's value, normalised so equal facts compare equal. Empty text and empty lists are null. */
export type FieldValue = string | number | boolean | string[] | null;
export type AppFields = Record<string, FieldValue>;
export type FieldChange = { applicationId: string; field: string; oldValue: FieldValue; newValue: FieldValue };

const ROLES = ["business_owner", "dev_manager", "principal_architect", "developer", "dba", "analyst", "other"] as const;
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
      assignments: { include: { person: { select: { fullName: true } }, position: { select: { title: true, status: true } } } },
      stack: { where: { status: "current" }, include: { technology: { select: { name: true } } } },
      sourceLinks: { where: { status: "linked" } },
    },
  });
  for (const a of apps) {
    const f: AppFields = {
      code: a.code,
      name: a.name,
      description: text(a.description),
      business_area: a.businessArea.name,
      tier: a.tier,
      lifecycle: a.lifecycle,
      sourcing: a.sourcing,
      archived: a.archivedAt !== null,
      stack: list(a.stack.map((s) => s.technology.name).sort((x, y) => x.localeCompare(y))),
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
    for (const field of Object.keys(FIELD_LABEL)) {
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

/**
 * A save made on screen: runs `write` in one transaction and records what it changed on these apps as
 * one applied change set. Nothing is recorded when nothing changed.
 */
export async function screenChange<T>(db: Db, appIds: string[], write: (tx: Tx) => Promise<T>, actor = "Screen edit"): Promise<{ result: T; changes: FieldChange[] }> {
  return db.$transaction(async (tx) => {
    const before = await readAppFields(tx, appIds);
    const result = await write(tx);
    const changes = diffFields(before, await readAppFields(tx, appIds));
    if (changes.length) {
      const set = await tx.changeSet.create({ data: { source: "screen", actor, status: "applied", appliedAt: new Date() } });
      await saveChanges(tx, set.id, changes);
    }
    return { result, changes };
  });
}

/** A field's name in the site's words (Admin → Vocabulary). */
export function fieldLabel(field: string, v: Vocab): string {
  if (field === "business_area") return v.businessArea;
  if (field.startsWith("role.")) return roleLabel(v, field.slice(5));
  return FIELD_LABEL[field] ?? field;
}

/** How a stored value reads in history. */
export function showValue(field: string, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.join(", ");
  if (field === "archived") return value ? "Yes" : "No";
  if (field === "lifecycle" || field === "sourcing") {
    const s = String(value).replace(/_/g, " ");
    return s === "in house" ? "In-house" : s === "saas" ? "SaaS" : s.charAt(0).toUpperCase() + s.slice(1);
  }
  return String(value);
}
