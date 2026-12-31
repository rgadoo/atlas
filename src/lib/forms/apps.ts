/**
 * The Applications form: an app's details, who fills each role, and what it is built on.
 * Every save goes through screenChange, so the app's Field history records it.
 */
import { createHash, randomUUID } from "node:crypto";
import type { Db } from "@/lib/db";
import { sameText } from "@/lib/same-text";
import { FIELD_LABEL, screenChange } from "@/lib/changes";
import { isContactRole } from "@/lib/contacts";
import { Lifecycle, Role, Sourcing } from "@/generated/prisma/enums";
import { familyAndVersion } from "@/lib/import/cells";
import { TECH_CATEGORIES } from "./catalog";
import { assertUnmoved, attempt, choice, FormError, tags, text, ticked, uuid, type Raw } from "./common";

export const LIFECYCLES = Object.values(Lifecycle);
export const SOURCINGS = Object.values(Sourcing);
export const ROLES = Object.values(Role);
export const TIERS = [1, 2, 3, 4, 5] as const;

export const LIFECYCLE_LABEL: Record<Lifecycle, string> = { planned: "Planned", active: "Active", maintenance: "Maintenance", retiring: "Retiring", retired: "Retired" };
export const SOURCING_LABEL: Record<Sourcing, string> = { in_house: "In-house", vendor: "Vendor", saas: "SaaS" };

/** Codes typed on the form: a letter or digit first, then letters, digits, "-", "_" or ".". */
const CODE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,15}$/;

// ─── What a form was opened with ───
// Each edit form carries one of these; if it no longer matches when the form is saved, somebody else got there first.
const stamp = (parts: unknown) => createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 32);
type Details = { code: string; name: string; description: string; areaId: string; tier: number | null; lifecycle: string; sourcing: string; dataTags: string[] };
export const detailsStamp = (a: Details) => stamp([a.code, a.name, a.description, a.areaId, a.tier, a.lifecycle, a.sourcing, a.dataTags]);
export const rolesStamp = (on: { role: string; personId: string | null; positionId: string | null; isPrimary: boolean }[]) => stamp(on.map((a) => `${a.role} ${a.personId ?? a.positionId} ${a.isPrimary}`).sort());
export const stackStamp = (on: { technologyId: string; status: string }[]) => stamp(on.map((s) => `${s.status} ${s.technologyId}`).sort());

/** What the activity feed says about a save, from the fields that changed. */
const summary = (head: string, fields: string[]) => {
  const names = [...new Set(fields.map((f) => (f.startsWith("role.") ? "People" : (FIELD_LABEL[f] ?? f))))];
  return names.length ? `${head} · ${names.join(", ")}` : head;
};

/** Adds an app (id null) or saves its details. Returns its id and code. */
/** A code that may be used for this app: the right shape, not taken by another. `existing` keeps the shape it was imported with. */
export async function readCode(db: Db, raw: Raw, existing: { id: string; code: string } | null): Promise<string> {
  const code = text(raw, "code", "Code", { required: true, max: Math.max(16, existing?.code.length ?? 0) });
  if (code.toLowerCase() === "new" && code !== existing?.code) throw new FormError("Pick another code: “new” is the address of the page that adds an app.");
  if (code !== existing?.code && !CODE.test(code)) throw new FormError("Code: up to 16 letters or digits, and - _ . after the first.");
  const clash = await db.application.findFirst({ where: { code: sameText(code), ...(existing ? { NOT: { id: existing.id } } : {}) }, select: { name: true } });
  if (clash) throw new FormError(`${clash.name} already uses the code ${code}.`);
  return code;
}

export function saveApp(db: Db, id: string | null, raw: Raw) {
  return attempt(async () => {
    const existing = id ? await db.application.findUnique({ where: { id }, select: { id: true, code: true, name: true, description: true } }) : null;
    if (id && !existing) throw new FormError("This app no longer exists.");

    // Something longer that came from an import can stay as long as it is; it must not block the other boxes.
    const atMost = (max: number, now = "") => Math.max(max, now.length);
    const name = text(raw, "name", "Name", { required: true, max: atMost(120, existing?.name) });
    const code = await readCode(db, raw, existing);

    if (name.toLowerCase() !== existing?.name.toLowerCase()) {
      const twin = await db.application.findFirst({ where: { name: sameText(name), archivedAt: null, ...(id && { NOT: { id } }) }, select: { name: true, code: true } });
      if (twin) throw new FormError(`There is already an application called ${twin.name} (${twin.code}). Give this one a name that tells them apart.`);
    }

    const areaId = uuid(raw.areaId);
    const area = areaId ? await db.businessArea.findUnique({ where: { id: areaId }, select: { id: true } }) : null;
    if (!area) throw new FormError("Pick a business area.");

    const tierText = typeof raw.tier === "string" ? raw.tier : "";
    const tier = tierText ? Number(tierText) : null;
    if (tier !== null && !(TIERS as readonly number[]).includes(tier)) throw new FormError("Importance is 1 to 5, or not set.");

    const data = {
      code,
      name,
      description: text(raw, "description", "Description", { max: atMost(2000, existing?.description), multiline: true }),
      businessAreaId: area.id,
      tier,
      lifecycle: choice(raw, "lifecycle", "Lifecycle", LIFECYCLES, "active"),
      sourcing: choice(raw, "sourcing", "Built by", SOURCINGS, "in_house"),
      dataTags: tags(raw, "dataTags", "Data"),
    };
    const archive = ticked(raw, "archived");

    const appId = existing?.id ?? randomUUID();
    const { changes } = await screenChange(
      db,
      [appId],
      async (tx) => {
      if (existing) {
        const was = await tx.application.findUniqueOrThrow({ where: { id: appId } });
        assertUnmoved(raw.was, detailsStamp({ ...was, areaId: was.businessAreaId }));
        await tx.application.update({ where: { id: appId }, data: { ...data, archivedAt: archive ? (was.archivedAt ?? new Date()) : null } });
      } else {
        await tx.application.create({ data: { id: appId, ...data, archivedAt: archive ? new Date() : null } });
      }
      },
      {
        note: (ch) => {
          const about = { applicationId: appId, kind: "edit" as const, actor: "Screen edit" };
          if (!existing) return { ...about, summary: `Added to Atlas · ${name}` };
          return ch.length ? { ...about, summary: summary("Details updated", ch.map((c) => c.field)) } : null;
        },
      },
    );
    return { id: appId, code, changed: changes.length > 0 || !existing, moved: !!existing && existing.code !== code };
  });
}

/** Takes an app out of every list, page and score, or brings it back. Nothing about it is deleted. */
export function archiveApp(db: Db, id: unknown, archive: boolean) {
  return attempt(async () => {
    const key = uuid(id);
    const app = key ? await db.application.findUnique({ where: { id: key }, select: { id: true, code: true, archivedAt: true } }) : null;
    if (!app) throw new FormError("This app no longer exists.");
    if (!!app.archivedAt === archive) return { code: app.code };
    await screenChange(db, [app.id], (tx) => tx.application.update({ where: { id: app.id }, data: { archivedAt: archive ? new Date() : null } }), {
      note: () => ({ applicationId: app.id, kind: "edit", summary: archive ? "Archived" : "Back in use", actor: "Screen edit" }),
    });
    return { code: app.code };
  });
}

/** One person or open position in one role. `newPosition` opens a position with that title; `newPerson` adds someone by name. */
export type RoleEntry = { role: string; personId?: string | null; positionId?: string | null; newPosition?: string | null; newPerson?: string | null; isPrimary?: boolean };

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
export function saveRoles(db: Db, appId: string, entries: RoleEntry[], was?: unknown, only?: unknown) {
  return attempt(async () => {
    // With `only`, the other roles are left alone, so two people can each change a different one.
    if (only && !(ROLES as unknown[]).includes(only)) throw new FormError("Unknown role.");
    const one = only ? { role: only as Role } : {};
    if (only && entries.some((e) => e.role !== only)) throw new FormError("Only one role can be saved here.");
    const app = uuid(appId) ? await db.application.findUnique({ where: { id: appId }, select: { id: true } }) : null;
    if (!app) throw new FormError("This app no longer exists.");

    // Someone typed in who is already known (by name or another spelling) is that person, not a second one.
    const names = [...new Set(entries.flatMap((e) => (!e.personId && !e.positionId && typeof e.newPerson === "string" ? [e.newPerson] : [])))];
    const known = names.length ? await db.person.findMany({ select: { id: true, fullName: true, aliases: true } }) : [];
    const nameKeyOf = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();
    const newPeople = new Map<string, { id: string; fullName: string }>();
    entries = entries.map((e) => {
      if (e.personId || e.positionId || typeof e.newPerson !== "string") return e;
      const fullName = text({ t: e.newPerson }, "t", "Name", { required: true, max: 120 }).replace(/\s+/g, " ");
      const key = nameKeyOf(fullName);
      const found = known.find((p) => nameKeyOf(p.fullName) === key) ?? known.find((p) => p.aliases.some((a) => nameKeyOf(a) === key));
      if (found) return { ...e, personId: found.id };
      if (!newPeople.has(key)) newPeople.set(key, { id: randomUUID(), fullName });
      return { ...e, personId: newPeople.get(key)!.id };
    });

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
    // Where the others are backups, somebody has to be the one they back up.
    for (const role of ROLES.filter(isContactRole)) {
      const on = slots.filter((s) => s.role === role);
      if (on.length > 1 && !primary.has(role)) (on.find((s) => s.personId) ?? on[0]!).isPrimary = true;
    }

    const added = [...newPeople.values()];
    const personIds = [...new Set(slots.flatMap((s) => (s.personId && !added.some((p) => p.id === s.personId) ? [s.personId] : [])))];
    if ((await db.person.count({ where: { id: { in: personIds } } })) !== personIds.length) throw new FormError("Someone on the list was removed. Reload the page and try again.");
    const positionIds = [...new Set(slots.flatMap((s) => (s.positionId ? [s.positionId] : [])))];
    if ((await db.position.count({ where: { id: { in: positionIds } } })) !== positionIds.length) throw new FormError("A position on the list was closed. Reload the page and try again.");

    const { changes } = await screenChange(db, [app.id], async (tx) => {
      const before = await tx.assignment.findMany({ where: { applicationId: app.id, ...one }, select: { role: true, personId: true, positionId: true, isPrimary: true } });
      assertUnmoved(was, rolesStamp(before));
      if (added.length) await tx.person.createMany({ data: added });
      await tx.assignment.deleteMany({ where: { applicationId: app.id, ...one } });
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
    }, { note: (ch) => (ch.length ? { applicationId: app.id, kind: "edit", summary: "People updated", actor: "Screen edit" } : null) });
    return { changed: changes.length > 0 };
  });
}

/** A technology typed in on an app's form. `ref` ("new:1") is how the form's lists point at it. */
export type NewTech = { ref: string; name: string; category: string };

/** Reads the technologies typed in on the stack editor (sent as JSON). */
export function parseStack(json: unknown): NewTech[] {
  let list: unknown;
  try {
    list = JSON.parse(String(json || "[]"));
  } catch {
    throw new FormError("The list of technology couldn't be read. Reload the page and try again.");
  }
  if (!Array.isArray(list) || list.length > 60) throw new FormError("The list of technology couldn't be read. Reload the page and try again.");
  return list.map((t) => ({ ref: String(t?.ref ?? ""), name: String(t?.name ?? ""), category: String(t?.category ?? "") }));
}

/** Replaces what this app runs on today, and what it is moving to (one technology, or none). */
export function saveStack(db: Db, appId: string, currentIds: unknown[], targetId: unknown, added: NewTech[] = [], was?: unknown) {
  return attempt(async () => {
    const app = uuid(appId) ? await db.application.findUnique({ where: { id: appId }, select: { id: true } }) : null;
    if (!app) throw new FormError("This app no longer exists.");
    const { changes } = await screenChange(db, [app.id], async (tx) => {
      const before = await tx.applicationTechnology.findMany({ where: { applicationId: app.id }, select: { technologyId: true, status: true } });
      assertUnmoved(was, stackStamp(before));
      // Technology typed in: the one already known by that name, or a new one.
      const real = new Map<string, string>();
      for (const t of added) {
        if (![...currentIds, targetId].includes(t.ref)) continue;
        const name = text({ name: t.name.replace(/\s+/g, " ") }, "name", "Name", { required: true });
        const found = await tx.technology.findFirst({ where: { OR: [{ name: sameText(name) }, { aliases: { has: name } }] }, select: { id: true } });
        const id = found?.id ?? (await tx.technology.create({ data: { name, ...familyAndVersion(name), category: choice({ c: t.category }, "c", "Category", TECH_CATEGORIES) } })).id;
        real.set(t.ref, id);
      }
      const idOf = (x: unknown) => uuid(real.get(String(x)) ?? x);
      const current = [...new Set(currentIds.map(idOf).filter((x): x is string => !!x))];
      if (current.length > 60) throw new FormError("60 technologies at most.");
      const target = idOf(targetId);
      const wanted = [...new Set([...current, ...(target ? [target] : [])])];
      if ((await tx.technology.count({ where: { id: { in: wanted } } })) !== wanted.length) throw new FormError("A technology on the list was removed. Reload the page and try again.");

      await tx.applicationTechnology.deleteMany({ where: { applicationId: app.id, status: "current", technologyId: { notIn: current } } });
      for (const technologyId of current)
        await tx.applicationTechnology.upsert({
          where: { applicationId_technologyId_status: { applicationId: app.id, technologyId, status: "current" } },
          update: {},
          create: { applicationId: app.id, technologyId, status: "current" },
        });
      if ((before.find((b) => b.status === "target")?.technologyId ?? null) === target) return;
      await tx.applicationTechnology.deleteMany({ where: { applicationId: app.id, status: "target" } });
      if (target) await tx.applicationTechnology.create({ data: { applicationId: app.id, technologyId: target, status: "target" } });
    }, { note: (ch) => (ch.length ? { applicationId: app.id, kind: "edit", summary: ch.every((c) => c.field === "target") ? "Upgrade target changed" : "Stack updated", actor: "Screen edit" } : null) });
    return { changed: changes.length > 0 };
  });
}
