/**
 * The lists apps refer to: people and open positions, technologies, business areas and integrations.
 * A rename that shows on apps (a person's name, a technology, an area) is recorded in those apps'
 * Field history through screenChange.
 */
import type { Db } from "@/lib/db";
import { sameText } from "@/lib/same-text";
import type { Prisma } from "@/generated/prisma/client";
import { screenChange } from "@/lib/changes";
import { familyAndVersion } from "@/lib/import/cells";
import { IntegrationMethod, TechCategory } from "@/generated/prisma/enums";
import { recordThing } from "@/lib/import/things";
import { attempt, choice, day, FormError, tags, text, ticked, uuid, type Raw } from "./common";

type Tx = Prisma.TransactionClient;

export const TECH_CATEGORIES = Object.values(TechCategory);
export const TECH_CATEGORY_LABEL: Record<TechCategory, string> = {
  runtime: "Runtime",
  framework: "Framework",
  data_access: "Data access",
  database: "Database",
  os: "Operating system",
  hosting: "Hosting",
  language: "Language",
  tool: "Tool",
};
export const METHODS = Object.values(IntegrationMethod);
export const METHOD_LABEL: Record<IntegrationMethod, string> = { rest_api: "REST API", file: "File", sftp: "SFTP", database_link: "DB link", message_queue: "Queue", other: "Other" };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^[\d+()./ x-]*(ext\.? ?\d+)?$/i;
const AREA_CODE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,11}$/;
const COLOR = /^#[0-9a-fA-F]{6}$/;

/** The team with this name (any case), made if it doesn't exist; null for an empty name. */
async function teamId(tx: Db | Tx, name: string): Promise<string | null> {
  if (!name) return null;
  const found = await tx.team.findFirst({ where: { name: sameText(name) }, select: { id: true } });
  return found?.id ?? (await tx.team.create({ data: { name } })).id;
}

const appsOf = async (db: Db, where: Prisma.ApplicationWhereInput) => (await db.application.findMany({ where, select: { id: true } })).map((a) => a.id);

// ───────────────────────────── People ─────────────────────────────

export function savePerson(db: Db, id: string | null, raw: Raw) {
  return attempt(async () => {
    const existing = id ? await db.person.findUnique({ where: { id }, select: { id: true } }) : null;
    if (id && !existing) throw new FormError("This person was removed.");
    const fullName = text(raw, "fullName", "Name", { required: true });
    const emailText = text(raw, "email", "Email", { max: 200 });
    if (emailText && !EMAIL.test(emailText)) throw new FormError("That email address doesn't look right.");
    const email = emailText ? emailText.toLowerCase() : null;
    if (email) {
      const clash = await db.person.findFirst({ where: { email: sameText(email), ...(existing ? { NOT: { id: existing.id } } : {}) }, select: { fullName: true } });
      if (clash) throw new FormError(`${clash.fullName} already has that email address.`);
    }
    const phone = text(raw, "phone", "Phone", { max: 40 }) || null;
    if (phone && (!PHONE.test(phone) || phone.replace(/\D/g, "").length < 4)) throw new FormError("That phone number doesn't look right. Use digits, and “ext” for an extension.");
    const team = text(raw, "team", "Team");
    const data = { fullName, email, phone, jobTitle: text(raw, "jobTitle", "Job title") || null, aliases: tags(raw, "aliases", "Other names"), isActive: !ticked(raw, "inactive") };

    const apps = existing ? await appsOf(db, { assignments: { some: { personId: existing.id } } }) : [];
    const { result } = await screenChange(db, apps, async (tx) => {
      const t = await teamId(tx, team);
      if (existing) return tx.person.update({ where: { id: existing.id }, data: { ...data, teamId: t } });
      return tx.person.create({ data: { ...data, teamId: t } });
    });
    return { id: result.id };
  });
}

/** Removes someone who isn't on any app. Anyone still on an app is marked inactive instead. */
export function deletePerson(db: Db, id: string) {
  return attempt(async () => {
    const p = uuid(id) ? await db.person.findUnique({ where: { id }, include: { _count: { select: { assignments: true } } } }) : null;
    if (!p) throw new FormError("This person was already removed.");
    if (p._count.assignments) throw new FormError(`${p.fullName} is still on ${p._count.assignments === 1 ? "an app" : `${p._count.assignments} apps`}. Take them off first, or tick "No longer here" instead.`);
    await db.$transaction([db.position.updateMany({ where: { filledByPersonId: p.id }, data: { filledByPersonId: null } }), db.person.delete({ where: { id: p.id } })]);
    return { name: p.fullName };
  });
}

// ─────────────────────────── Open positions ───────────────────────────

export function renamePosition(db: Db, id: string, raw: Raw) {
  return attempt(async () => {
    const pos = uuid(id) ? await db.position.findUnique({ where: { id } }) : null;
    if (!pos || pos.status !== "open") throw new FormError("This position is no longer open.");
    const title = text(raw, "title", "Title", { required: true });
    await screenChange(db, await appsOf(db, { assignments: { some: { positionId: pos.id } } }), (tx) => tx.position.update({ where: { id: pos.id }, data: { title } }));
    return { id: pos.id };
  });
}

/** Someone took the position: they take its place on every app, and the position is marked filled. */
export function fillPosition(db: Db, id: string, personIdRaw: unknown) {
  return attempt(async () => {
    const pos = uuid(id) ? await db.position.findUnique({ where: { id } }) : null;
    if (!pos || pos.status !== "open") throw new FormError("This position is no longer open.");
    const personId = uuid(personIdRaw);
    const person = personId ? await db.person.findUnique({ where: { id: personId }, select: { id: true, fullName: true } }) : null;
    if (!person) throw new FormError("Pick who filled it.");
    const apps = await appsOf(db, { assignments: { some: { positionId: pos.id } } });
    await screenChange(db, apps, async (tx) => {
      // Claimed first: when two people fill it at once, only one of them does.
      const mine = await tx.position.updateMany({ where: { id: pos.id, status: "open" }, data: { status: "filled", filledByPersonId: person.id } });
      if (!mine.count) throw new FormError("Someone else just filled this position. Reload the page to see who.");
      for (const a of await tx.assignment.findMany({ where: { positionId: pos.id } })) {
        const already = await tx.assignment.findFirst({ where: { applicationId: a.applicationId, role: a.role, personId: person.id } });
        if (already) {
          // Already in that role on that app: keep one row, primary if either was.
          if (a.isPrimary && !already.isPrimary) await tx.assignment.update({ where: { id: already.id }, data: { isPrimary: true } });
          await tx.assignment.delete({ where: { id: a.id } });
        } else await tx.assignment.update({ where: { id: a.id }, data: { personId: person.id, positionId: null } });
      }
    }, { note: () => apps.map((applicationId) => ({ applicationId, kind: "edit" as const, summary: `${person.fullName} filled the open ${pos.title} position`, actor: "Screen edit" })) });
    return { name: person.fullName };
  });
}

/** The position won't be filled: it comes off every app. */
export function closePosition(db: Db, id: string) {
  return attempt(async () => {
    const pos = uuid(id) ? await db.position.findUnique({ where: { id } }) : null;
    if (!pos) throw new FormError("This position was already closed.");
    await screenChange(db, await appsOf(db, { assignments: { some: { positionId: pos.id } } }), async (tx) => {
      await tx.assignment.deleteMany({ where: { positionId: pos.id } });
      await tx.position.delete({ where: { id: pos.id } });
    });
    return { title: pos.title };
  });
}

// ──────────────────────────── Technology ────────────────────────────

export function saveTechnology(db: Db, id: string | null, raw: Raw, today = new Date()) {
  return attempt(async () => {
    const existing = id ? await db.technology.findUnique({ where: { id } }) : null;
    if (id && !existing) throw new FormError("This technology was removed.");
    const name = text(raw, "name", "Name", { required: true });
    const clash = await db.technology.findFirst({ where: { name: sameText(name), ...(existing ? { NOT: { id: existing.id } } : {}) }, select: { id: true } });
    if (clash) throw new FormError(`${name} is already in the list.`);
    const guess = familyAndVersion(name);
    const supportEnd = day(raw, "supportEnd", "End of support");
    const securityEnd = day(raw, "securityEnd", "End of security fixes");
    if (supportEnd && securityEnd && securityEnd < supportEnd) throw new FormError("Security fixes usually end after (or with) regular support. Check the two dates.");
    const datesChanged = !existing || (existing.supportEnd?.getTime() ?? null) !== (supportEnd?.getTime() ?? null) || (existing.securityEnd?.getTime() ?? null) !== (securityEnd?.getTime() ?? null);
    const data = {
      name,
      family: text(raw, "family", "Product") || guess.family,
      version: text(raw, "version", "Version", { max: 40 }) || guess.version,
      category: choice(raw, "category", "Category", TECH_CATEGORIES),
      vendor: text(raw, "vendor", "Vendor") || null,
      supportEnd,
      securityEnd,
      isLts: ticked(raw, "isLts"),
      supportNote: text(raw, "supportNote", "Note", { max: 500, multiline: true }) || null,
      aliases: tags(raw, "aliases", "Other names"),
      // Dates typed here are ours; a later endoflife.date check may replace dates it knows.
      ...(datesChanged && (supportEnd || securityEnd) ? { datesSource: "manual" as const, datesCheckedOn: today } : {}),
    };
    const apps = existing ? await appsOf(db, { stack: { some: { technologyId: existing.id } } }) : [];
    const { result } = await screenChange(db, apps, (tx) => (existing ? tx.technology.update({ where: { id: existing.id }, data }) : tx.technology.create({ data })));
    return { id: result.id };
  });
}

export function deleteTechnology(db: Db, id: string) {
  return attempt(async () => {
    const t = uuid(id) ? await db.technology.findUnique({ where: { id }, include: { _count: { select: { usedBy: true } } } }) : null;
    if (!t) throw new FormError("This technology was already removed.");
    if (t._count.usedBy) throw new FormError(`${t._count.usedBy === 1 ? "An app still uses" : `${t._count.usedBy} apps still use`} ${t.name}. Take it off their stack first.`);
    await db.technology.delete({ where: { id: t.id } });
    return { name: t.name };
  });
}

// ─────────────────────────── Business areas ───────────────────────────

export function saveArea(db: Db, id: string | null, raw: Raw) {
  return attempt(async () => {
    const existing = id ? await db.businessArea.findUnique({ where: { id }, select: { id: true, code: true } }) : null;
    if (id && !existing) throw new FormError("This area was removed.");
    const name = text(raw, "name", "Name", { required: true, max: 60 });
    const code = text(raw, "code", "Code", { required: true, max: 12 });
    if (code !== existing?.code && !AREA_CODE.test(code)) throw new FormError("Code: up to 12 letters or digits, and - _ . after the first.");
    const others = existing ? { NOT: { id: existing.id } } : {};
    if (await db.businessArea.findFirst({ where: { name: sameText(name), ...others } })) throw new FormError(`There is already an area called ${name}.`);
    if (await db.businessArea.findFirst({ where: { code: sameText(code), ...others } })) throw new FormError(`Another area already uses the code ${code}.`);
    const color = text(raw, "color", "Color", { max: 7 }) || "#8B93A1";
    if (!COLOR.test(color)) throw new FormError("Color should look like #3B82F6.");
    const orderText = text(raw, "sortOrder", "Order", { max: 4 });
    const sortOrder = orderText ? Number(orderText) : existing ? undefined : ((await db.businessArea.aggregate({ _max: { sortOrder: true } }))._max.sortOrder ?? 0) + 1;
    if (sortOrder !== undefined && (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 999)) throw new FormError("Order is a whole number from 0 to 999.");
    const data = { name, code, color, ...(sortOrder !== undefined ? { sortOrder } : {}) };
    const apps = existing ? await appsOf(db, { businessAreaId: existing.id }) : [];
    const { result } = await screenChange(db, apps, (tx) => (existing ? tx.businessArea.update({ where: { id: existing.id }, data }) : tx.businessArea.create({ data })));
    return { id: result.id };
  });
}

export function deleteArea(db: Db, id: string) {
  return attempt(async () => {
    const a = uuid(id) ? await db.businessArea.findUnique({ where: { id }, include: { _count: { select: { applications: true } } } }) : null;
    if (!a) throw new FormError("This area was already removed.");
    if (a._count.applications) throw new FormError(`${a._count.applications === 1 ? "An app" : `${a._count.applications} apps`} (archived ones included) still belong to ${a.name}. Move them to another area first.`);
    await db.$transaction([db.team.updateMany({ where: { businessAreaId: a.id }, data: { businessAreaId: null } }), db.businessArea.delete({ where: { id: a.id } })]);
    return { name: a.name };
  });
}

// ──────────────────────────── Integrations ────────────────────────────

/**
 * One end of a flow from the form: "app:<id>", "ext:<id>", or "new" with a name typed in `<side>New`
 * (an outside system, made if no system has that name yet).
 */
async function end(tx: Db | Tx, raw: Raw, side: "from" | "to"): Promise<{ appId: string | null; extId: string | null; label: string }> {
  const label = side === "from" ? "Sends from" : "Sends to";
  const v = typeof raw[side] === "string" ? (raw[side] as string) : "";
  if (v.startsWith("app:")) {
    const id = uuid(v.slice(4));
    const app = id ? await tx.application.findUnique({ where: { id }, select: { id: true, name: true } }) : null;
    if (!app) throw new FormError(`${label}: that app no longer exists.`);
    return { appId: app.id, extId: null, label: app.name };
  }
  if (v.startsWith("ext:")) {
    const id = uuid(v.slice(4));
    const ext = id ? await tx.externalSystem.findUnique({ where: { id }, select: { id: true, name: true } }) : null;
    if (!ext) throw new FormError(`${label}: that outside system was removed.`);
    return { appId: null, extId: ext.id, label: ext.name };
  }
  if (v === "new") {
    const name = text(raw, `${side}New`, `${label} (outside system name)`, { required: true });
    const found = await tx.externalSystem.findFirst({ where: { name: sameText(name) }, select: { id: true, name: true } });
    const ext = found ?? (await tx.externalSystem.create({ data: { name } }));
    return { appId: null, extId: ext.id, label: ext.name };
  }
  throw new FormError(`Pick where it ${side === "from" ? "comes from" : "goes to"}.`);
}

const ENDS = { fromApplication: { select: { name: true } }, toApplication: { select: { name: true } }, fromExternal: { select: { name: true } }, toExternal: { select: { name: true } } } as const;
type Flow = Prisma.IntegrationGetPayload<{ include: typeof ENDS }>;
/** The row itself, without the names looked up beside it. */
const rowOf = (f: Flow) => Object.fromEntries(Object.entries(f).filter(([k]) => !(k in ENDS)));
const flowText = (f: Flow) => [`${f.fromApplication?.name ?? f.fromExternal?.name} → ${f.toApplication?.name ?? f.toExternal?.name}`, METHOD_LABEL[f.method], f.frequency, f.dataTags.join(", "), f.description].filter(Boolean).join(" · ");

export function saveIntegration(db: Db, id: string | null, raw: Raw) {
  return attempt(async () => {
    const existing = id ? await db.integration.findUnique({ where: { id }, include: ENDS }) : null;
    if (id && !existing) throw new FormError("This integration was removed.");
    const method = choice(raw, "method", "Method", METHODS);
    const frequency = text(raw, "frequency", "How often", { max: 60 });
    const description = text(raw, "description", "Description", { max: 1000, multiline: true });
    const dataTags = tags(raw, "dataTags", "Data");
    const team = text(raw, "ownerTeam", "Owning team");
    return db.$transaction(async (tx) => {
      const from = await end(tx, raw, "from");
      const to = await end(tx, raw, "to");
      if (!from.appId && !to.appId) throw new FormError("At least one end should be one of our apps.");
      if ((from.appId && from.appId === to.appId) || (from.extId && from.extId === to.extId)) throw new FormError("It can't send to itself. Pick a different end.");
      const data = {
        fromApplicationId: from.appId,
        fromExternalId: from.extId,
        toApplicationId: to.appId,
        toExternalId: to.extId,
        method,
        frequency,
        description,
        dataTags,
        ownerTeamId: await teamId(tx, team),
      };
      const saved = existing ? await tx.integration.update({ where: { id: existing.id }, data }) : await tx.integration.create({ data });
      const after = await tx.integration.findUniqueOrThrow({ where: { id: saved.id }, include: ENDS });
      await recordThing(tx, { kind: "integration", id: saved.id, label: `${from.label} → ${to.label}`, field: "integration", apps: [existing?.fromApplicationId, existing?.toApplicationId, from.appId, to.appId], was: existing && rowOf(existing), now: rowOf(after), oldText: existing && flowText(existing), newText: flowText(after) });
      const what = `${existing ? "Integration updated" : "Integration added"}: ${from.label} → ${to.label}`;
      const ends = new Set([from.appId, to.appId].filter((x): x is string => !!x));
      for (const applicationId of ends) await tx.activity.create({ data: { applicationId, kind: "edit", summary: what, actor: "Screen edit" } });
      // An app that was an end before and isn't now: the flow left its Integrations tab.
      for (const applicationId of new Set([existing?.fromApplicationId, existing?.toApplicationId].filter((x): x is string => !!x && !ends.has(x))))
        await tx.activity.create({ data: { applicationId, kind: "edit", summary: `Integration moved away: now ${from.label} → ${to.label}`, actor: "Screen edit" } });
      return { id: saved.id };
    });
  });
}

export function deleteIntegration(db: Db, id: string) {
  return attempt(async () => {
    const f = uuid(id) ? await db.integration.findUnique({ where: { id }, include: ENDS }) : null;
    if (!f) throw new FormError("This integration was already removed.");
    const label = `${f.fromApplication?.name ?? f.fromExternal?.name} → ${f.toApplication?.name ?? f.toExternal?.name}`;
    await db.$transaction(async (tx) => {
      await tx.integration.delete({ where: { id: f.id } });
      await recordThing(tx, { kind: "integration", id: f.id, label, field: "integration", apps: [f.fromApplicationId, f.toApplicationId], was: rowOf(f), now: null, oldText: flowText(f), newText: null });
      for (const applicationId of new Set([f.fromApplicationId, f.toApplicationId].filter((x): x is string => !!x)))
        await tx.activity.create({ data: { applicationId, kind: "edit", summary: `Integration removed: ${label}`, actor: "Screen edit" } });
    });
    return { label };
  });
}
