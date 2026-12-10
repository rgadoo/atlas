/** Turns an uploaded .xlsx or .csv file into sheets of text cells, exactly as written. */
import readXlsxFile from "read-excel-file/universal-single-thread";
import Papa from "papaparse";

export type SheetRows = { name: string; rows: string[][] };

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_ROWS = 5000;
export const MAX_COLS = 60;
/** An .xlsx is a zip; this caps what it may unpack to, so a small file can't exhaust memory. */
export const MAX_UNZIPPED = 100 * 1024 * 1024;

/** A problem with the file the person can fix; its message is shown on the Import page. */
export class ImportFileError extends Error {}

const pad = (n: number) => String(n).padStart(2, "0");

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  return String(v).replace(/\r\n?/g, "\n").trim();
}

/** Drops empty rows at the end and empty columns on the right, and enforces the size limits. */
function tidy(name: string, raw: unknown[][]): SheetRows {
  let rows = raw.map((r) => (Array.isArray(r) ? r.slice(0, MAX_COLS).map(cellText) : []));
  while (rows.length && rows[rows.length - 1]!.every((c) => !c)) rows.pop();
  if (rows.length > MAX_ROWS) throw new ImportFileError(`“${name}” has ${rows.length.toLocaleString()} rows. Atlas reads up to ${MAX_ROWS.toLocaleString()}; split the file or remove the extra rows.`);
  const width = rows.reduce((w, r) => Math.max(w, r.reduceRight((last, c, i) => (last === -1 && c ? i : last), -1) + 1), 0);
  rows = rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  return { name, rows };
}

export async function readUpload(file: File): Promise<SheetRows[]> {
  if (!file || file.size === 0) throw new ImportFileError("Choose a spreadsheet to upload.");
  if (file.size > MAX_BYTES) throw new ImportFileError("That file is bigger than 5 MB. Save only the inventory sheet, or as .csv, and try again.");
  const lower = file.name.toLowerCase();

  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = (await file.text()).replace(/^﻿/, "");
    const parsed = Papa.parse<string[]>(text, { skipEmptyLines: false });
    if (parsed.errors.some((e) => e.type === "Delimiter") && !text.includes(",")) throw new ImportFileError("That CSV file has no columns Atlas can read.");
    const sheet = tidy(file.name.replace(/\.(csv|txt)$/i, ""), parsed.data);
    if (!sheet.rows.length) throw new ImportFileError("That file is empty.");
    return [sheet];
  }

  if (lower.endsWith(".xls")) throw new ImportFileError("Old .xls files can't be read. Open it in Excel and save it as .xlsx or .csv.");
  if (!lower.endsWith(".xlsx") && !lower.endsWith(".xlsm")) throw new ImportFileError("Atlas reads .xlsx and .csv files.");

  const buf = await file.arrayBuffer();
  const unzipped = unzippedSize(buf);
  if (unzipped === null) throw new ImportFileError("That file couldn't be read as a spreadsheet. If it's password-protected, save an unprotected copy.");
  if (unzipped > MAX_UNZIPPED) throw new ImportFileError("That workbook is too big to read. Save only the inventory sheet, or as .csv, and try again.");

  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = await readXlsxFile(buf);
  } catch {
    throw new ImportFileError("That file couldn't be read as a spreadsheet. If it's password-protected, save an unprotected copy.");
  }
  const out = sheets.map((s) => tidy(s.sheet, s.data)).filter((s) => s.rows.some((r) => r.some(Boolean)));
  if (!out.length) throw new ImportFileError("Every sheet in that file is empty.");
  return out;
}

/**
 * What a zip (an .xlsx) unpacks to, summed from its central directory, or null when it
 * isn't a zip this can read (including Zip64, which no inventory needs).
 */
export function unzippedSize(buf: ArrayBuffer): number | null {
  const v = new DataView(buf);
  const end = buf.byteLength;
  // The end-of-central-directory record sits in the last 22 bytes plus up to 64 KB of comment.
  for (let i = end - 22; i >= Math.max(0, end - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) !== 0x06054b50) continue;
    const count = v.getUint16(i + 10, true);
    let at = v.getUint32(i + 16, true);
    let total = 0;
    for (let n = 0; n < count; n++) {
      if (at + 46 > end || v.getUint32(at, true) !== 0x02014b50) return null;
      const size = v.getUint32(at + 24, true);
      if (size === 0xffffffff) return null;
      total += size;
      at += 46 + v.getUint16(at + 28, true) + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    return total;
  }
  return null;
}

/**
 * Where the header row is: the first of the top 20 rows that is at least half as full as the
 * fullest one. Title rows ("App inventory, Dec 2026") above the headers are skipped.
 */
export function findHeaderRow(rows: string[][]): number {
  const top = rows.slice(0, 20).map((r) => r.filter(Boolean).length);
  const most = Math.max(0, ...top);
  const need = Math.max(2, Math.ceil(most / 2));
  const i = top.findIndex((n) => n >= need);
  return i === -1 ? 0 : i;
}

/** The sheet with the most filled rows: usually the inventory, not a notes tab. */
export function likelySheet(sheets: SheetRows[]): number {
  let best = 0;
  sheets.forEach((s, i) => {
    const filled = (x: SheetRows) => x.rows.filter((r) => r.filter(Boolean).length >= 2).length;
    if (filled(s) > filled(sheets[best]!)) best = i;
  });
  return best;
}
