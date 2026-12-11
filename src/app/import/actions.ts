"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { ApplyError, applyRun } from "@/lib/import/apply";
import { guessColumns, headerKey, isField, MULTI_COLUMN, type FieldKey } from "@/lib/import/fields";
import { readColumnMap, readDecisions } from "@/lib/import/plan";
import { findHeaderRow, ImportFileError, likelySheet, readUpload, type SheetRows } from "@/lib/import/read";

export type UploadState = { error: string | null };

/** Column choices from the latest import, by header text, so a re-upload of the same sheet needs no clicks. */
async function rememberedColumns(): Promise<Record<string, FieldKey | null>> {
  const last = await prisma.changeSet.findFirst({ where: { source: "import", status: { in: ["applied", "draft"] } }, orderBy: { updatedAt: "desc" } });
  if (!last) return {};
  const map = readColumnMap(last.columnMap);
  const headers = ((last.rows as SheetRows[] | null)?.[map.sheet]?.rows[map.headerRow] ?? []) as string[];
  return Object.fromEntries(headers.map((h, i) => [headerKey(h), map.columns[i] ?? null]).filter(([k]) => k));
}

/** Step 1: read the file and keep it as a draft. Nothing in Atlas changes yet. */
export async function uploadImport(_: UploadState, formData: FormData): Promise<UploadState> {
  if (!(await isAdmin())) return { error: "The admin area is locked. Unlock it to import, then upload again." };
  const file = formData.get("file");
  if (!(file instanceof File) || !file.name) return { error: "Choose a spreadsheet to upload." };
  let sheets: SheetRows[];
  try {
    sheets = await readUpload(file);
  } catch (e) {
    if (e instanceof ImportFileError) return { error: e.message };
    throw e;
  }
  const sheet = likelySheet(sheets);
  const headerRow = findHeaderRow(sheets[sheet]!.rows);
  const columns = guessColumns(sheets[sheet]!.rows[headerRow] ?? [], await rememberedColumns());
  const run = await prisma.changeSet.create({
    data: { source: "import", actor: `Spreadsheet: ${file.name.slice(0, 200)}`, fileName: file.name.slice(0, 200), rows: sheets, columnMap: { sheet, headerRow, columns } },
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
  if (sheet !== old.sheet) {
    // Another sheet: start again from guesses.
    headerRow = findHeaderRow(rows);
    columns = guessColumns(rows[headerRow] ?? []);
  } else if (headerRow !== old.headerRow) {
    columns = guessColumns(rows[headerRow] ?? []);
  } else {
    const used = new Set<FieldKey>();
    columns = (rows[headerRow] ?? []).map((_, i) => {
      const v = formData.get(`col_${i}`);
      if (!isField(v)) return null;
      if (!MULTI_COLUMN.has(v) && used.has(v)) return null;
      used.add(v);
      return v;
    });
  }
  await prisma.changeSet.update({ where: { id: run.id }, data: { columnMap: { sheet, headerRow, columns } } });
  revalidatePath(`/import/${run.id}`);
}

const Answer = z.string().max(80).regex(/^(new|skip|same:[0-9a-f-]{36}|file:.{1,120}|alias:[0-9a-f-]{36}|new:[a-z_]{2,20})$/);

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
    if (e instanceof ApplyError) redirect(`/import/${run.id}?error=${encodeURIComponent(e.message)}`);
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
  revalidatePath("/import");
  redirect("/import");
}
