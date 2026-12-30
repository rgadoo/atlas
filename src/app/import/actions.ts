"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { clashMessage, uuid } from "@/lib/forms/common";
import { findFeed } from "@/lib/forms/feeds";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { ApplyError, applyRun } from "@/lib/import/apply";
import { guessColumns, headerKey, isField, MULTI_COLUMN, type FieldKey } from "@/lib/import/fields";
import { NEW_FIELD, readAdded, readColumnMap, readDecisions, storeColumnMap } from "@/lib/import/plan";
import { findHeaderRow, ImportFileError, likelySheet, PASTED, readPasted, readUpload, type SheetRows } from "@/lib/import/read";

export type UploadState = { error: string | null };

type Remembered = { built: Record<string, FieldKey | null>; added: Record<string, string> };

/**
 * Column choices from earlier imports, by header text, so a newer copy of a sheet needs no clicks. The same
 * source's last import decides; for headers it didn't have, the latest import of anything does.
 */
async function rememberedColumns(feedId: string | null): Promise<Remembered> {
  const latest = (where: object) => prisma.changeSet.findFirst({ where: { source: "import", status: { in: ["applied", "draft"] }, ...where }, orderBy: { updatedAt: "desc" }, select: { columnMap: true, rows: true } });
  const [any, same] = await Promise.all([latest({}), feedId ? latest({ feedId, status: "applied" }) : null]);
  const a = choicesIn(any);
  const b = choicesIn(same);
  // A header the same source ignored or matched is settled there, whatever another sheet did with it.
  const settled = new Set([...Object.keys(b.built), ...Object.keys(b.added)]);
  const others = <T,>(x: Record<string, T>) => Object.fromEntries(Object.entries(x).filter(([k]) => !settled.has(k)));
  return { built: { ...others(a.built), ...b.built }, added: { ...others(a.added), ...b.added } };
}

function choicesIn(last: { columnMap: unknown; rows: unknown } | null): Remembered {
  if (!last) return { built: {}, added: {} };
  const map = readColumnMap(last.columnMap);
  const headers = ((last.rows as SheetRows[] | null)?.[map.sheet]?.rows[map.headerRow] ?? []) as string[];
  const named = headers.map((h, i) => ({ key: headerKey(h), i })).filter((h) => h.key);
  return {
    built: Object.fromEntries(named.map((h) => [h.key, map.columns[h.i] ?? null])),
    added: Object.fromEntries(named.flatMap((h) => (map.added[h.i] ? [[h.key, map.added[h.i]!]] : []))),
  };
}

/** What each column holds: remembered choices first, then an added field with the same name, then a guess. */
async function matchColumns(headers: string[], remember: { feedId: string | null } | null) {
  const past = remember ? await rememberedColumns(remember.feedId) : { built: {}, added: {} };
  const fields = await prisma.customField.findMany({ where: { archivedAt: null }, select: { key: true, label: true } });
  const keys = new Set(fields.map((f) => f.key));
  const byLabel = new Map(fields.map((f) => [headerKey(f.label), f.key]));
  const added = headers.map((h) => {
    const k = headerKey(h);
    const key = past.added[k];
    return (key && (key === NEW_FIELD || keys.has(key)) ? key : undefined) ?? byLabel.get(k) ?? null;
  });
  const skip = Object.fromEntries(headers.flatMap((h, i) => (added[i] ? [[headerKey(h), null]] : [])));
  return { columns: guessColumns(headers, { ...past.built, ...skip }), added };
}

/** Step 1: read the file and keep it as a draft. Nothing in Atlas changes yet. */
export async function uploadImport(_: UploadState, formData: FormData): Promise<UploadState> {
  if (!(await isAdmin())) return { error: "Editing was turned off. Turn it on, then upload again." };
  const file = formData.get("file");
  const pasted = String(formData.get("pasted") ?? "");
  const paste = !!pasted.trim() && !(file instanceof File && file.name);
  if (!paste && (!(file instanceof File) || !file.name)) return { error: "Choose a spreadsheet, or paste some rows." };
  let sheets: SheetRows[];
  try {
    sheets = paste ? readPasted(pasted) : await readUpload(file as File);
  } catch (e) {
    if (e instanceof ImportFileError) return { error: e.message };
    throw e;
  }
  const chosen = uuid(formData.get("source"));
  const feed = chosen ? await prisma.dataFeed.findUnique({ where: { id: chosen } }) : null;
  const fileName = (paste ? (feed?.name ?? PASTED) : (file as File).name).slice(0, 200);
  const feedId = feed?.id ?? (formData.get("source") === "new" || paste ? null : ((await findFeed(prisma, fileName))?.id ?? null));
  const sheet = likelySheet(sheets);
  const headerRow = findHeaderRow(sheets[sheet]!.rows);
  const matched = await matchColumns(sheets[sheet]!.rows[headerRow] ?? [], { feedId });
  const run = await prisma.changeSet.create({
    data: { source: "import", feedId, actor: `Spreadsheet: ${fileName}`, fileName, rows: sheets, columnMap: storeColumnMap({ sheet, headerRow, ...matched }) },
  });
  redirect(`/import/${run.id}`);
}

const Id = z.uuid();

async function draft(id: unknown) {
  const parsed = Id.safeParse(id);
  if (!parsed.success) return null;
  const run = await prisma.changeSet.findUnique({ where: { id: parsed.data } });
  return run?.source === "import" && run.status === "draft" ? run : null;
}

/** Step 2: which sheet, which row holds the headers, and what each column is. */
export async function saveColumns(formData: FormData): Promise<void> {
  await requireAdmin("/import");
  const run = await draft(formData.get("id"));
  if (!run) return;
  const sheets = run.rows as unknown as SheetRows[];
  const old = readColumnMap(run.columnMap);
  const sheet = Math.min(Math.max(0, Number(formData.get("sheet")) || 0), sheets.length - 1);
  const rows = sheets[sheet]!.rows;
  let headerRow = Math.min(Math.max(0, Number(formData.get("headerRow")) || 0), Math.max(0, rows.length - 1));
  let columns: (FieldKey | null)[];
  let added: (string | null)[];
  if (sheet !== old.sheet) {
    // Another sheet: start again from guesses.
    headerRow = findHeaderRow(rows);
    ({ columns, added } = await matchColumns(rows[headerRow] ?? [], null));
  } else if (headerRow !== old.headerRow) {
    ({ columns, added } = await matchColumns(rows[headerRow] ?? [], null));
  } else {
    const used = new Set<FieldKey>();
    columns = (rows[headerRow] ?? []).map((_, i) => {
      const v = formData.get(`col_${i}`);
      if (!isField(v)) return null;
      if (!MULTI_COLUMN.has(v) && used.has(v)) return null;
      used.add(v);
      return v;
    });
    // "Keep the rest": every ignored column with a header becomes a field of its own.
    const keepRest = formData.get("keep") === "rest";
    added = (rows[headerRow] ?? []).map((h, i) => (columns[i] ? null : (readAdded(formData.get(`col_${i}`)) ?? (keepRest && h.trim() ? NEW_FIELD : null))));
  }
  await prisma.changeSet.update({ where: { id: run.id }, data: { columnMap: storeColumnMap({ sheet, headerRow, columns, added }) } });
  revalidatePath(`/import/${run.id}`);
}

const Answer = z.string().max(200).regex(/^(new|skip|same:[0-9a-f-]{36}|file:.{1,190}|alias:[0-9a-f-]{36}|new:[a-z_]{2,20})$/);

/** Step 3: answers about lookalike names and unknown technology. Saved, not applied. */
export async function saveDecisions(formData: FormData): Promise<void> {
  await requireAdmin("/import");
  const run = await draft(formData.get("id"));
  if (!run) return;
  const decisions = readDecisions(run.decisions);
  for (const [name, value] of formData.entries()) {
    if (typeof value !== "string" || !Answer.safeParse(value).success) continue;
    if (name.startsWith("p:") && name.length < 200) decisions.people[name.slice(2)] = value;
    if (name.startsWith("t:") && name.length < 200) decisions.tech[name.slice(2)] = value;
  }
  await prisma.changeSet.update({ where: { id: run.id }, data: { decisions } });
  revalidatePath(`/import/${run.id}`);
}

/** Step 4: write everything the review shows, in one transaction. */
export async function applyImport(formData: FormData): Promise<void> {
  await requireAdmin("/import");
  const run = await draft(formData.get("id"));
  if (!run) return;
  try {
    await applyRun(prisma, run.id);
  } catch (e) {
    const said = e instanceof ApplyError ? e.message : clashMessage(e);
    if (said) redirect(`/import/${run.id}?error=${encodeURIComponent(said)}`);
    throw e;
  }
  // New apps, people and stacks show up on every screen.
  revalidatePath("/", "layout");
  redirect(`/import/${run.id}`);
}

export async function discardImport(formData: FormData): Promise<void> {
  await requireAdmin("/import");
  const parsed = Id.safeParse(formData.get("id"));
  if (!parsed.success) return;
  await prisma.changeSet.updateMany({ where: { id: parsed.data, source: "import", status: "draft" }, data: { status: "discarded" } });
  revalidatePath("/data");
  redirect("/data");
}
