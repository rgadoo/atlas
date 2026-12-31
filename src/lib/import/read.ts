/** Turns an uploaded .xlsx or .csv file into sheets of text cells, exactly as written. */
import readXlsxFile from "read-excel-file/universal-single-thread";
import Papa from "papaparse";
import { inflateRawSync } from "node:zlib";
import { MAX_UPLOAD_BYTES as MAX_BYTES } from "./limits";

export type SheetRows = { name: string; rows: string[][] };

export const MAX_ROWS = 5000;
export const MAX_COLS = 60;
/** An .xlsx is a zip; this caps what it may unpack to, so a small file can't exhaust memory. */
export const MAX_UNZIPPED = 100 * 1024 * 1024;

/** The reader builds every cell between A1 and the farthest one, so one stray cell far away can fill the memory. */
export const MAX_GRID = 2_000_000;
/** Longer than any answer Atlas keeps; what is over the limit of its own field is pointed out in the review. */
export const MAX_CELL = 10_000;

/** What rows pasted without a name are called. They don't become a source of their own. */
export const PASTED = "Pasted rows";

/** A problem with the file the person can fix; its message is shown on the Import page. */
export class ImportFileError extends Error {}

const pad = (n: number) => String(n).padStart(2, "0");

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  // Codes that no screen shows and the database refuses, and halves of broken emoji.
  return String(v).slice(0, MAX_CELL).toWellFormed().replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
}

/** Drops empty rows at the end and empty columns on the right, and enforces the size limits. */
function tidy(name: string, raw: unknown[][]): SheetRows {
  let rows = raw.map((r) => (Array.isArray(r) ? r.slice(0, MAX_COLS).map(cellText) : []));
  while (rows.length && rows[rows.length - 1]!.every((c) => !c)) rows.pop();
  if (rows.length > MAX_ROWS) throw new ImportFileError(`“${name}” has ${rows.length.toLocaleString()} rows. Atlas reads up to ${MAX_ROWS.toLocaleString()}; split the file or remove the extra rows.`);
  const width = rows.reduce((w, r) => Math.max(w, r.reduceRight((last, c, i) => (last === -1 && c ? i : last), -1) + 1), 0);
  rows = rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
  return { name: cellText(name), rows };
}

/** Rows copied from a spreadsheet and pasted into a box: cells are split by tabs, or by commas as in a CSV. */
export function readPasted(text: string): SheetRows[] {
  if (text.length > MAX_BYTES) throw new ImportFileError("That is too much to paste. Upload the spreadsheet instead.");
  const parsed = Papa.parse<string[]>(text.replace(/^\s*\n/, ""), { skipEmptyLines: true, delimiter: text.includes("\t") ? "\t" : "," });
  const sheet = tidy(PASTED, parsed.data);
  if (sheet.rows.length < 2) throw new ImportFileError("Paste at least two rows, starting with the row of column names.");
  return [sheet];
}

export async function readUpload(file: File): Promise<SheetRows[]> {
  if (!file) throw new ImportFileError("Choose a spreadsheet to upload.");
  if (file.size === 0) throw new ImportFileError("That file is empty.");
  if (file.size > MAX_BYTES) throw new ImportFileError("That file is bigger than 5 MB. Save only the inventory sheet, or as .csv, and try again.");
  const lower = file.name.toLowerCase();

  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = decode(await file.arrayBuffer());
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

  checkSheets(buf);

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

/** A text file as Excel may have saved it: UTF-8, "Unicode text" (UTF-16), or the older Windows letters. */
export function decode(buf: ArrayBuffer): string {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder("utf-16le").decode(buf);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder("utf-16be").decode(buf);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1252").decode(buf);
  }
}

type Entry = { name: string; size: number; packed: number; method: number; at: number };

/** The files in a zip (an .xlsx), from its central directory; null when it isn't one this can read (Zip64 included). */
function entries(buf: ArrayBuffer): Entry[] | null {
  const v = new DataView(buf);
  const end = buf.byteLength;
  // The end-of-central-directory record sits in the last 22 bytes plus up to 64 KB of comment.
  for (let i = end - 22; i >= Math.max(0, end - 22 - 0xffff); i--) {
    if (v.getUint32(i, true) !== 0x06054b50) continue;
    const count = v.getUint16(i + 10, true);
    let at = v.getUint32(i + 16, true);
    const out: Entry[] = [];
    for (let n = 0; n < count; n++) {
      if (at + 46 > end || v.getUint32(at, true) !== 0x02014b50) return null;
      const size = v.getUint32(at + 24, true);
      if (size === 0xffffffff) return null;
      const nameLength = v.getUint16(at + 28, true);
      out.push({ name: new TextDecoder().decode(buf.slice(at + 46, at + 46 + nameLength)), size, packed: v.getUint32(at + 20, true), method: v.getUint16(at + 10, true), at: v.getUint32(at + 42, true) });
      at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
    }
    return out;
  }
  return null;
}

/** What a zip says it unpacks to, or null when it can't be read. */
export const unzippedSize = (buf: ArrayBuffer): number | null => entries(buf)?.reduce((n, e) => n + e.size, 0) ?? null;

const columnNumber = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);

/** Refuses a workbook whose sheets reach so far out, or unpack to so much more than they say, that reading it could stop Atlas. */
function checkSheets(buf: ArrayBuffer): void {
  const v = new DataView(buf);
  for (const e of entries(buf) ?? []) {
    if (!/\.xml$/i.test(e.name)) continue;
    let xml: string;
    try {
      const from = e.at + 30 + v.getUint16(e.at + 26, true) + v.getUint16(e.at + 28, true);
      const packed = new Uint8Array(buf, from, e.packed);
      xml = e.method === 0 ? new TextDecoder().decode(packed) : inflateRawSync(packed, { maxOutputLength: Math.max(1, e.size) }).toString("utf8");
    } catch {
      throw new ImportFileError("That file couldn't be read as a spreadsheet. If it's password-protected, save an unprotected copy.");
    }
    if (!/worksheets\//i.test(e.name)) continue;
    let rows = 0;
    let cols = 0;
    for (const m of xml.matchAll(/<(?:\w+:)?(?:c|row)\s[^>]*?\br="([A-Z]{0,3})(\d{1,7})"/g)) {
      rows = Math.max(rows, Number(m[2]));
      cols = Math.max(cols, columnNumber(m[1]!));
    }
    if (rows * Math.max(cols, 1) > MAX_GRID)
      throw new ImportFileError(`One sheet reaches down to row ${rows.toLocaleString("en-US")} and across ${cols.toLocaleString("en-US")} columns. Delete the empty rows and columns after the table, or copy only the table into a new file.`);
  }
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
