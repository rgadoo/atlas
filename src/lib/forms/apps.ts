/**
 * The Applications form: an app's details, who fills each role, and what it is built on.
 * Every save goes through screenChange, so the app's Field history records it.
 */
import { randomUUID } from "node:crypto";
import type { Db } from "@/lib/db";
import { FIELD_LABEL, screenChange } from "@/lib/changes";
import { Lifecycle, Role, Sourcing } from "@/generated/prisma/enums";
import { attempt, choice, FormError, tags, text, ticked, uuid, type Raw } from "./common";

export const LIFECYCLES = Object.values(Lifecycle);
export const SOURCINGS = Object.values(Sourcing);
export const ROLES = Object.values(Role);
export const TIERS = [1, 2, 3, 4, 5] as const;

export const LIFECYCLE_LABEL: Record<Lifecycle, string> = { planned: "Planned", active: "Active", maintenance: "Maintenance", retiring: "Retiring", retired: "Retired" };
export const SOURCING_LABEL: Record<Sourcing, string> = { in_house: "In-house", vendor: "Vendor", saas: "SaaS" };

/** Codes typed on the form: a letter or digit first, then letters, digits, "-", "_" or ".". */
const CODE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,15}$/;

/** What the activity feed says about a save, from the fields that changed. */
const summary = (head: string, fields: string[]) => {
  const names = [...new Set(fields.map((f) => (f.startsWith("role.") ? "People" : (FIELD_LABEL[f] ?? f))))];
  return names.length ? `${head} · ${names.join(", ")}` : head;
};

/** Adds an app (id null) or saves its details. Returns its id and code. */
export function saveApp(db: Db, id: string | null, raw: Raw) {
  return attempt(async () => {
    const existing = id ? await db.application.findUnique({ where: { id }, select: { id: true, code: true } }) : null;
    if (id && !existing) throw new FormError("This app no longer exists.");

    const name = text(raw, "name", "Name", { required: true });
    const code = text(raw, "code", "Code", { required: true, max: 16 });
    // A code imported in another shape can stay as it is; a new or changed one follows the rule.
    if (code !== existing?.code && !CODE.test(code)) throw new FormError("Code: up to 16 letters or digits, and - _ . after the first.");
    const clash = await db.application.findFirst({ where: { code: { equals: code, mode: "insensitive" }, ...(existing ? { NOT: { id: existing.id } } : {}) }, select: { name: true } });
    if (clash) throw new FormError(`${clash.name} already uses the code ${code}.`);

    const areaId = uuid(raw.areaId);
    const area = areaId ? await db.businessArea.findUnique({ where: { id: areaId }, select: { id: true } }) : null;
    if (!area) throw new FormError("Pick a business area.");

    const tierText = typeof raw.tier === "string" ? raw.tier : "";
    const tier = tierText ? Number(tierText) : null;
    if (tier !== null && !(TIERS as readonly number[]).includes(tier)) throw new FormError("Tier is 1 to 5, or not set.");

    const data = {
      code,
      name,
      description: text(raw, "description", "Description", { max: 2000, multiline: true }),
      businessAreaId: area.id,
      tier,
      lifecycle: choice(raw, "lifecycle", "Lifecycle", LIFECYCLES, "active"),
      sourcing: choice(raw, "sourcing", "Built by", SOURCINGS, "in_house"),
      dataTags: tags(raw, "dataTags", "Data"),
    };
    const archive = ticked(raw, "archived");

    const appId = existing?.id ?? randomUUID();
    const { changes } = await screenChange(db, [appId], async (tx) => {
      if (existing) {
        const was = await tx.application.findUniqueOrThrow({ where: { id: appId }, select: { archivedAt: true } });
        await tx.application.update({ where: { id: appId }, data: { ...data, archivedAt: archive ? (was.archivedAt ?? new Date()) : null } });
      } else {
        await tx.application.create({ data: { id: appId, ...data, archivedAt: archive ? new Date() : null } });
      }
    });
    if (!existing) await db.activity.create({ data: { applicationId: appId, kind: "edit", summary: `Added to Atlas · ${name}`, actor: "Screen edit" } });
    else if (changes.length) await db.activity.create({ data: { applicationId: appId, kind: "edit", summary: summary("Details updated", changes.map((c) => c.field)), actor: "Screen edit" } });
    return { id: appId, code, changed: changes.length > 0 || !existing };
  });
}

/** One person or open position in one role. `newPosition` opens a position with that title. */
export type RoleEntry = { role: string; personId?: string | null; positionId?: string | null; newPosition?: string | null; isPrimary?: boolean };

/** Reads the roles editor's list (sent as JSON). */
export function parseRoles(json: unknown): RoleEntry[] {
  let list: unknown;
  try {
    list = JSON.parse(String(json ?? "[]"));
  } catch {
    throw new FormError("The list of people couldn't be read. Reload the page and try again.");
  }
  if (!Array.isArray(list) || list.length > 200) throw new FormError("The list of people couldn't be read. Reload the page and try again.");
  return list.map((e) => (e && typeof e === "object" ? (e as RoleEntry) : ({} as RoleEntry)));
}

/**
 * Replaces who fills each role on this app. At most one primary per role (the first ticked). An open
 * position nobody points to any more is closed, as the import does.
 */
export function saveRoles(db: Db, appId: string, entries: RoleEntry[]) {
  return attempt(async () => {
    const app = uuid(appId) ? await db.application.findUnique({ where: { id: appId }, select: { id: true } }) : null;
    if (!app) throw new FormError("This app no longer exists.");

    type Slot = { role: Role; personId: string | null; positionId: string | null; newPosition: string | null; isPrimary: boolean };
    const slots: Slot[] = [];
    const seen = new Set<string>();
    const primary = new Set<string>();
    for (const e of entries) {
      if (!(ROLES as string[]).includes(e.role)) throw new FormError("Unknown role.");
      const role = e.role as Role;
      const personId = uuid(e.personId);
      const positionId = personId ? null : uuid(e.positionId);
      const newPosition = personId || positionId ? null : text({ t: e.newPosition }, "t", "Position title", { max: 120 });
      if (!personId && !positionId && !newPosition) throw new FormError("Give the new open position a title.");
      const key = `${role}:${personId ?? positionId ?? `new:${newPosition!.toLowerCase()}`}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const isPrimary = !!e.isPrimary && !primary.has(role);
      if (isPrimary) primary.add(role);
      slots.push({ role, personId, positionId, newPosition, isPrimary });
    }

    const personIds = [...new Set(slots.flatMap((s) => (s.personId ? [s.personId] : [])))];
    if ((await db.person.count({ where: { id: { in: personIds } } })) !== personIds.length) throw new FormError("Someone on the list was removed. Reload the page and try again.");
    const positionIds = [...new Set(slots.flatMap((s) => (s.positionId ? [s.positionId] : [])))];
    if ((await db.position.count({ where: { id: { in: positionIds } } })) !== positionIds.length) throw new FormError("A position on the list was closed. Reload the page and try again.");

    const { changes } = await screenChange(db, [app.id], async (tx) => {
      const before = await tx.assignment.findMany({ where: { applicationId: app.id }, select: { positionId: true } });
      await tx.assignment.deleteMany({ where: { applicationId: app.id } });
      const opened = new Map<string, string>();
      for (const s of slots) {
        let positionId = s.positionId;
        if (s.newPosition) {
          const key = s.newPosition.toLowerCase();
          positionId = opened.get(key) ?? (await tx.position.create({ data: { title: s.newPosition, status: "open", openedOn: new Date() } })).id;
          opened.set(key, positionId);
        }
        await tx.assignment.create({ data: { applicationId: app.id, role: s.role, personId: s.personId, positionId, isPrimary: s.isPrimary } });
      }
      for (const p of new Set(before.flatMap((b) => (b.positionId ? [b.positionId] : []))))
        if ((await tx.assignment.count({ where: { positionId: p } })) === 0) await tx.position.deleteMany({ where: { id: p, status: "open" } });
    });
    if (changes.length) await db.activity.create({ data: { applicationId: app.id, kind: "edit", summary: "People updated", actor: "Screen edit" } });
    return { changed: changes.length > 0 };
  });
}

/** Replaces what this app runs on today, and what it is moving to (one technology, or none). */
export function saveStack(db: Db, appId: string, currentIds: unknown[], targetId: unknown) {
  return attempt(async () => {
    const app = uuid(appId) ? await db.application.findUnique({ where: { id: appId }, select: { id: true } }) : null;
    if (!app) throw new FormError("This app no longer exists.");
    const current = [...new Set(currentIds.map(uuid).filter((x): x is string => !!x))];
    if (current.length > 60) throw new FormError("60 technologies at most.");
    const target = uuid(targetId);
    const wanted = [...new Set([...current, ...(target ? [target] : [])])];
    if ((await db.technology.count({ where: { id: { in: wanted } } })) !== wanted.length) throw new FormError("A technology on the list was removed. Reload the page and try again.");

    const { changes, result: targetChanged } = await screenChange(db, [app.id], async (tx) => {
      const was = await tx.applicationTechnology.findFirst({ where: { applicationId: app.id, status: "target" }, select: { technologyId: true } });
      await tx.applicationTechnology.deleteMany({ where: { applicationId: app.id, status: "current", technologyId: { notIn: current } } });
      for (const technologyId of current)
        await tx.applicationTechnology.upsert({
          where: { applicationId_technologyId_status: { applicationId: app.id, technologyId, status: "current" } },
          update: {},
          create: { applicationId: app.id, technologyId, status: "current" },
        });
      if ((was?.technologyId ?? null) === target) return false;
      await tx.applicationTechnology.deleteMany({ where: { applicationId: app.id, status: "target" } });
      if (target) await tx.applicationTechnology.create({ data: { applicationId: app.id, technologyId: target, status: "target" } });
      return true;
    });
    if (changes.length || targetChanged) await db.activity.create({ data: { applicationId: app.id, kind: "edit", summary: targetChanged && !changes.length ? "Upgrade target changed" : "Stack updated", actor: "Screen edit" } });
    return { changed: changes.length > 0 || targetChanged };
  });
}
