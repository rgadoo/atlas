/** One value of one app, saved by itself: what clicking a value on an app's page does. */
import type { Db } from "@/lib/db";
import { screenChange } from "@/lib/changes";
import { sameText } from "@/lib/same-text";
import { applyLinks, LINK_KINDS, type LinkField } from "@/lib/links";
import { saveAnswers, TYPED } from "./answers";
import { readCode } from "./apps";
import { attempt, FormError, MOVED, tags, text, uuid } from "./common";
import { saveFacts } from "./facts";

type Typed = { value: string; was?: string; confirm?: boolean };
type Result = { code: string; moved: boolean; changed: boolean };

/**
 * `key` is the fact's key: name, code, data, repository, pipeline, security, catalog, parent, one of TYPED, or x.<added field>.
 * `was` is what the page showed; if Atlas holds something else by now, nothing is saved. `confirm` moves the
 * date of an added field's answer that is still right.
 */
export function saveValue(db: Db, appId: unknown, key: string, { value, was: sent, confirm }: Typed) {
  // Browsers send line breaks in a form their own way.
  const was = sent?.replace(/\r\n/g, "\n");
  return attempt(async (): Promise<Result> => {
    const id = uuid(appId);
    const app = id ? await db.application.findUnique({ where: { id }, select: { id: true, code: true, name: true, archivedAt: true } }) : null;
    if (!app || app.archivedAt) throw new FormError("This app no longer exists.");
    const done = (changed: boolean, code = app.code): Result => ({ code, moved: code !== app.code, changed });

    if (key.startsWith("x.")) {
      const f = key.slice(2);
      if (!(await db.customField.findFirst({ where: { key: f, archivedAt: null }, select: { id: true } }))) throw new FormError("This fact is no longer kept. Reload the page.");
      const r = await saveFacts(db, app.id, { [key]: value, ...(was === undefined ? {} : { was: JSON.stringify({ [f]: was }) }), ...(confirm ? { confirm: "on" } : {}) });
      if (r.error !== undefined) throw new FormError(r.error);
      return done(r.changed);
    }
    if (LINK_KINDS.some((k) => k.field === key)) {
      const r = await applyLinks(db, app.id, { [key as LinkField]: value }, was === undefined ? {} : { [key as LinkField]: was });
      if ("error" in r) throw new FormError(r.error);
      return done(r.changes.length > 0);
    }
    if (TYPED.some((t) => t.key === key)) {
      const r = await saveAnswers(db, key, [{ id: app.id, value, ...(was === undefined ? {} : { was }) }], "");
      // The grid says which app a problem is on; here there is only one.
      if (r.error !== undefined) throw new FormError(r.error.startsWith(`${app.name}: `) ? r.error.slice(app.name.length + 2).replace(/^./, (c) => c.toUpperCase()) : r.error);
      return done(r.changed > 0);
    }

    const raw = { [key]: value };
    const catalogId = key === "catalog" ? text(raw, "catalog", "Catalog ID", { max: 60 }) || null : null;
    if (catalogId) {
      const clash = await db.application.findFirst({ where: { catalogId: sameText(catalogId), NOT: { id: app.id } }, select: { name: true } });
      if (clash) throw new FormError(`${clash.name} already has the catalog ID ${catalogId}.`);
    }
    const parentId = key === "parent" && value ? uuid(value) : null;
    if (key === "parent" && value) await checkParent(db, app.id, parentId);
    const data =
      key === "name" ? { name: text(raw, "name", "Name", { required: true, max: Math.max(120, app.name.length) }) }
      : key === "code" ? { code: await readCode(db, raw, app) }
      : key === "data" ? { dataTags: tags(raw, "data", "Data") }
      : key === "catalog" ? { catalogId }
      : key === "parent" ? { parentId }
      : null;
    if (!data) throw new FormError("This can't be changed here.");
    const label = { name: "Name", code: "Code", data: "Data it holds", catalog: "Catalog ID", parent: "Part of" }[key];
    const { changes } = await screenChange(
      db,
      [app.id],
      async (tx) => {
        const now = await tx.application.findUniqueOrThrow({ where: { id: app.id }, select: { name: true, code: true, dataTags: true, catalogId: true, parentId: true, parent: { select: { archivedAt: true } } } });
        const has = key === "data" ? now.dataTags.join(", ") : key === "catalog" ? (now.catalogId ?? "") : key === "parent" ? (now.parent?.archivedAt ? "" : (now.parentId ?? "")) /* the page hides an archived one */ : now[key as "name" | "code"];
        if (was !== undefined && was !== has) throw new FormError(MOVED);
        await tx.application.update({ where: { id: app.id }, data });
      },
      { note: (ch) => (ch.length ? { applicationId: app.id, kind: "edit", summary: `Updated · ${label}`, actor: "Screen edit" } : null) },
    );
    return done(changes.length > 0, "code" in data && data.code ? data.code : app.code);
  });
}

/** An app can't be part of itself, or of something that is already part of it. */
async function checkParent(db: Db, id: string, parentId: string | null) {
  const over = new Map((await db.application.findMany({ select: { id: true, parentId: true } })).map((a) => [a.id, a.parentId]));
  if (!parentId || !over.has(parentId)) throw new FormError("Pick one from the list.");
  const past = new Set<string>();
  for (let at: string | null | undefined = parentId; at && !past.has(at); at = over.get(at)) {
    if (at === id) throw new FormError(parentId === id ? "An application can't be part of itself." : "That one is already part of this one, so it can't be the other way round too.");
    past.add(at);
  }
}
