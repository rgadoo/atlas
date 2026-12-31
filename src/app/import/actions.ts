"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { clashMessage, uuid } from "@/lib/forms/common";
import { findFeed } from "@/lib/forms/feeds";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { ApplyError, applyRun } from "@/lib/import/apply";
import { UndoError, undoRun } from "@/lib/import/undo";
import { applyPeople, isPeopleBook, isPeopleRun, PeopleError, planPeopleRun, undoPeople } from "@/lib/import/people";
import { calendarDay } from "@/lib/scoring";
import type { FormState } from "@/components/form-kit";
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
  const latest = async (where: object) => {
    const runs = await prisma.changeSet.findMany({ where: { source: "import", status: { in: ["applied", "draft"] }, ...where }, orderBy: { updatedAt: "desc" }, select: { id: true, columnMap: true }, take: 50 });
    // A list of people says nothing about the columns of a list of applications.
    const last = runs.find((r) => !isPeopleRun(r.columnMap));
    return last ? prisma.changeSet.findUnique({ where: { id: last.id }, select: { columnMap: true, rows: true } }) : null;
  };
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
async function matchColumns(headers: string[], remember: { feedId: string | null } | null, rows: string[][]) {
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
  const columns = guessColumns(headers, { ...past.built, ...skip }, rows);
  // What Atlas has no place for is kept as a new field, so nothing is lost by not noticing it. A column that was
  // left out of an earlier copy stays out, and so do row numbers and another tool's own access lists.
  const ignored = (h: string) => !headerKey(h) || past.built[headerKey(h)] === null || /^(no|nr|num|number|row|row no|row number|id|index|s no|sr no|sl no)$|\brecord permissions?$/.test(headerKey(h));
  return { columns, added: headers.map((h, i) => (columns[i] ? null : (added[i] ?? (ignored(h) ? null : NEW_FIELD)))) };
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
  if (isPeopleBook(sheets, calendarDay(new Date()))) {
    const fileName = (paste ? PASTED : (file as File).name).slice(0, 200);
    const run = await prisma.changeSet.create({ data: { source: "import", actor: `Spreadsheet: ${fileName}`, fileName, rows: sheets, columnMap: { people: true }, decisions: { people: {} } } });
    redirect(`/import/${run.id}`);
  }
  const chosen = uuid(formData.get("source"));
  const feed = chosen ? await prisma.dataFeed.findUnique({ where: { id: chosen } }) : null;
  const fileName = (paste ? (feed?.name ?? PASTED) : (file as File).name).slice(0, 200);
  const feedId = feed?.id ?? (formData.get("source") === "new" || paste ? null : ((await findFeed(prisma, fileName))?.id ?? null));
  const sheet = likelySheet(sheets);
  const headerRow = findHeaderRow(sheets[sheet]!.rows);
  const matched = await matchColumns(sheets[sheet]!.rows[headerRow] ?? [], { feedId }, sheets[sheet]!.rows.slice(headerRow + 1));
  // Rows left out of the last copy of this sheet are left out again, until someone says otherwise.
  const last = feedId ? await prisma.changeSet.findFirst({ where: { source: "import", status: "applied", feedId }, orderBy: { appliedAt: "desc" }, select: { decisions: true } }) : null;
  const apps = Object.fromEntries(Object.entries(readDecisions(last?.decisions).apps ?? {}).filter(([, v]) => v === "skip"));
  const run = await prisma.changeSet.create({
    data: { decisions: { people: {}, tech: {}, apps, dates: readDecisions(last?.decisions).dates ?? {} }, source: "import", feedId, actor: `Spreadsheet: ${fileName}`, fileName, rows: sheets, columnMap: storeColumnMap({ sheet, headerRow, ...matched }) },
  });
  redirect(`/import/${run.id}`);
}

const Id = z.uuid();

async function draft(id: unknown) {
  const parsed = Id.safeParse(id);
  if (!parsed.success) return null;
  const run = await prisma.changeSet.findUnique({ where: { id: parsed.data } });
  return run?.source === "import" && run.status === "draft" && !isPeopleRun(run.columnMap) ? run : null;
}

async function peopleDraft(id: unknown) {
  const parsed = Id.safeParse(id);
  if (!parsed.success) return null;
  const run = await prisma.changeSet.findUnique({ where: { id: parsed.data } });
  return run?.source === "import" && run.status === "draft" && isPeopleRun(run.columnMap) ? run : null;
}

/** Saves who the unclear names are, then puts the phones and working days into Atlas. */
export async function applyPeopleSheet(_: FormState, formData: FormData): Promise<FormState> {
  const n = _.n + 1;
  if (!(await isAdmin())) return { error: "Editing was turned off. Turn it on, then try again.", saved: false, n };
  const run = await peopleDraft(formData.get("id"));
  if (!run) return { error: "This file was already applied or discarded.", saved: false, n };
  const plan = await planPeopleRun(prisma, run);
  const people = Object.fromEntries(
    plan.questions.flatMap((q, i) => {
      const v = String(formData.get(`who_${i}`) ?? q.answer ?? "");
      return v === "skip" || q.maybe.some((m) => v === `same:${m.id}`) ? [[q.key, v]] : [];
    }),
  );
  await prisma.changeSet.updateMany({ where: { id: run.id, status: "draft" }, data: { decisions: { people } } });
  try {
    await applyPeople(prisma, run.id);
  } catch (e) {
    const said = e instanceof PeopleError ? e.message : clashMessage(e);
    if (said) return { error: said, saved: false, n };
    throw e;
  }
  revalidatePath("/", "layout");
  redirect(`/import/${run.id}`);
}

/** Atlas took a list of applications for a list of people: read it the other way. */
export async function readAsApps(formData: FormData): Promise<void> {
  await requireAdmin("/import");
  const run = await peopleDraft(formData.get("id"));
  if (!run) return;
  const sheets = run.rows as unknown as SheetRows[];
  const sheet = likelySheet(sheets);
  const headerRow = findHeaderRow(sheets[sheet]!.rows);
  const matched = await matchColumns(sheets[sheet]!.rows[headerRow] ?? [], { feedId: null }, sheets[sheet]!.rows.slice(headerRow + 1));
  await prisma.changeSet.updateMany({ where: { id: run.id, status: "draft" }, data: { decisions: { people: {}, tech: {} }, columnMap: storeColumnMap({ sheet, headerRow, ...matched }) } });
  redirect(`/import/${run.id}`);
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
    ({ columns, added } = await matchColumns(rows[headerRow] ?? [], null, rows.slice(headerRow + 1)));
  } else if (headerRow !== old.headerRow) {
    ({ columns, added } = await matchColumns(rows[headerRow] ?? [], null, rows.slice(headerRow + 1)));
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

const Answer = z.string().max(200).regex(/^(new|skip|same:[0-9a-f-]{36}|file:.{1,190}|alias:[0-9a-f-]{36}|new:[a-z_]{2,20}|row:\d{1,7}|type:[a-z_]{2,20}|keep|remove|auto|file|mdy|dmy)$/);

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
    for (const [prefix, kind] of [["a:", "apps"], ["b:", "areas"], ["r:", "rows"], ["f:", "types"], ["k:", "keeps"]] as const) {
      if (!name.startsWith(prefix) || name.length >= 200) continue;
      const of = (decisions[kind] ??= {});
      if (value === "auto") delete of[name.slice(2)];
      else of[name.slice(2)] = value;
    }
    if (name.startsWith("d:") && name.length < 200 && (value === "mdy" || value === "dmy")) (decisions.dates ??= {})[name.slice(2)] = value;
    if (name === "overwrite" && (value === "keep" || value === "file")) decisions.overwrite = value;
    if (name === "removals" && (value === "keep" || value === "remove")) decisions.removals = value;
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

/** Puts back what an applied import changed. */
export async function undoImport(_: FormState, formData: FormData): Promise<FormState> {
  const n = _.n + 1;
  if (!(await isAdmin())) return { error: "Editing was turned off. Turn it on, then try again.", saved: false, n };
  const parsed = Id.safeParse(formData.get("id"));
  if (!parsed.success) return { error: "This import no longer exists.", saved: false, n };
  try {
    const run = await prisma.changeSet.findUnique({ where: { id: parsed.data }, select: { columnMap: true } });
    await (isPeopleRun(run?.columnMap) ? undoPeople : undoRun)(prisma, parsed.data);
  } catch (e) {
    const said = e instanceof UndoError || e instanceof PeopleError ? e.message : clashMessage(e);
    if (said) return { error: said, saved: false, n };
    throw e;
  }
  revalidatePath("/", "layout");
  return { error: null, saved: true, n };
}

export async function discardImport(formData: FormData): Promise<void> {
  await requireAdmin("/import");
  const parsed = Id.safeParse(formData.get("id"));
  if (!parsed.success) return;
  await prisma.changeSet.updateMany({ where: { id: parsed.data, source: "import", status: "draft" }, data: { status: "discarded" } });
  revalidatePath("/data");
  redirect("/data");
}
