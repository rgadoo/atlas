/** Saving notes and documents, typed or uploaded. */
import type { Db } from "@/lib/db";
import { DOC_KINDS, MAX_DOC_CHARS, MAX_DOC_FILES } from "@/lib/documents";
import { recordThing } from "@/lib/import/things";
import { calendarDay } from "@/lib/scoring";
import { attempt, choice, day, FormError, text, ticked, uuid, type Raw } from "./common";

const clean = (s: string) => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();

async function appId(db: Db, v: unknown): Promise<string | null> {
  if (!v) return null;
  const id = uuid(v);
  if (!id || !(await db.application.findUnique({ where: { id }, select: { id: true } }))) throw new FormError("That app no longer exists. Reload the page.");
  return id;
}

/** Adds one document (id null) or saves changes to one. */
export function saveDocument(db: Db, id: string | null, raw: Raw, now = new Date()) {
  return attempt(async () => {
    const existing = id ? await db.document.findUnique({ where: { id } }) : null;
    if (id && !existing) throw new FormError("This document no longer exists.");
    const body = clean(typeof raw.body === "string" ? raw.body : "");
    if (!body) throw new FormError("Write or paste something first.");
    if (body.length > MAX_DOC_CHARS) throw new FormError("This is too long for one document. Split it into parts.");
    const firstLine = body.split("\n")[0]!.replace(/^#+\s*|[*_`]/g, "").trim();
    const data = {
      applicationId: await appId(db, raw.applicationId),
      title: text(raw, "title", "Title", { max: 200 }) || firstLine.slice(0, 80) || "Note",
      body,
      kind: choice(raw, "kind", "Kind", DOC_KINDS, "note"),
      status: ticked(raw, "confirmed") ? ("confirmed" as const) : ("draft" as const),
      describesOn: day(raw, "describesOn", "Date") ?? calendarDay(now),
      author: text(raw, "author", "Written by", { max: 80 }),
    };
    const says = (d: { title: string; status: string; body: string }) => `${d.title} · ${d.status} · ${d.body.length.toLocaleString("en-US")} characters`;
    const doc = existing
      ? await db.$transaction(async (tx) => {
          const now = await tx.document.update({ where: { id: existing.id }, data });
          await recordThing(tx, { kind: "document", id: now.id, label: now.title, field: "document", apps: [existing.applicationId, now.applicationId], was: existing, now, oldText: says(existing), newText: says(now) });
          return now;
        })
      : await db.document.create({ data });
    if (!existing && doc.applicationId) await db.activity.create({ data: { applicationId: doc.applicationId, kind: "note", summary: `Added “${doc.title.slice(0, 120)}”`, actor: doc.author || "Screen edit" } });
    return { id: doc.id };
  });
}

/**
 * Saves uploaded files as drafts. A newer copy of a file (same path, same app) replaces the earlier one,
 * which is kept as an earlier version. One that didn't change is left alone, with any title or app given to it since.
 */
export function saveFiles(db: Db, json: unknown, raw: Raw, now = new Date()) {
  return attempt(async () => {
    let list: unknown;
    try {
      list = JSON.parse(String(json ?? "[]"));
    } catch {
      list = null;
    }
    if (!Array.isArray(list) || !list.length) throw new FormError("Choose some files first.");
    if (list.length > MAX_DOC_FILES) throw new FormError(`${MAX_DOC_FILES} files at a time.`);
    const describesOn = day(raw, "describesOn", "Date") ?? calendarDay(now);
    const author = text(raw, "author", "Written by", { max: 80 });
    const kind = choice(raw, "kind", "Kind", DOC_KINDS, "evaluation");
    const files: { sourceFile: string; title: string; body: string; applicationId: string | null }[] = [];
    for (const item of list) {
      const f = (item && typeof item === "object" ? item : {}) as Raw;
      const sourceFile = text(f, "path", "File name", { required: true, max: 400 });
      const body = clean(typeof f.body === "string" ? f.body : "");
      if (!body) continue;
      if (body.length > MAX_DOC_CHARS) throw new FormError(`${sourceFile} is too long for one document.`);
      files.push({ sourceFile, body, title: text(f, "title", "Title", { max: 200 }) || sourceFile, applicationId: await appId(db, f.applicationId) });
    }
    if (!files.length) throw new FormError("Those files are empty.");
    return db.$transaction(
      async (tx) => {
        const n = { added: 0, replaced: 0, same: 0 };
        for (const f of files) {
          // Many apps have a README.md, so the path alone doesn't say which document this is.
          const alike = await tx.document.findMany({ where: { sourceFile: f.sourceFile, archivedAt: null }, orderBy: { createdAt: "desc" } });
          const old = alike.find((d) => d.applicationId === f.applicationId) ?? (alike.length === 1 && (!f.applicationId || !alike[0]!.applicationId) ? alike[0] : undefined);
          if (old?.body === f.body && (old.applicationId || !f.applicationId)) {
            n.same++;
            continue;
          }
          if (old) await tx.document.update({ where: { id: old.id }, data: { archivedAt: now } });
          await tx.document.create({ data: { ...f, applicationId: f.applicationId ?? old?.applicationId ?? null, kind, describesOn, author } });
          if (old) n.replaced++;
          else n.added++;
        }
        if (n.added + n.replaced) await tx.activity.create({ data: { kind: "note", summary: `${n.added + n.replaced} documents uploaded`, actor: author || "Upload" } });
        return n;
      },
      { timeout: 60_000 },
    );
  });
}

/** Takes a document off every list, or brings it back. Nothing is erased. */
export function archiveDocument(db: Db, id: unknown, archive: boolean) {
  return attempt(async () => {
    const key = uuid(id);
    const r = key ? await db.document.updateMany({ where: { id: key }, data: { archivedAt: archive ? new Date() : null } }) : { count: 0 };
    if (!r.count) throw new FormError("This document no longer exists.");
    return {};
  });
}
