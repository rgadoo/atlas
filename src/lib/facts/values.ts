/**
 * Answers to added fields: how each type is read, checked and shown. Values are stored as text in one
 * agreed form per type, so equal answers compare equal. Plain functions, no database.
 */
export const FIELD_TYPES = ["choice", "yes_no", "text", "long_text", "number", "date", "link"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];
export const TYPE_LABEL: Record<FieldType, string> = {
  choice: "Pick one from a list",
  yes_no: "Yes or no",
  text: "Short text",
  long_text: "Longer text",
  number: "Number",
  date: "Date",
  link: "Web link",
};

/** The question was looked at and has no answer for this app. Different from "Not known" (no answer yet). */
export const NOT_APPLICABLE = "Doesn’t apply";
export const NOT_KNOWN = "Not known";
export const MAX_OPTIONS = 60;

const NA = /^(n\s*[/.]?\s*a\.?|not applicable|does\s?n[’']?o?t apply)$/i;
const YES = /^(y|yes|true|x|✓|✔)$/i;
const NO = /^(n|no|false|✗|✘)$/i;

const squeeze = (s: string) => s.replace(/\s+/g, " ").trim();
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return y >= 1990 && y <= 2100 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null;
};
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const year = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const month = (m: string) => MONTHS.indexOf(m.slice(0, 3).toLowerCase()) + 1;
/** "03/04/2019", "3.4.19" or "03-04-2019" in its parts, before deciding which is the month. */
const slashed = (s: string) => {
  const m = s.trim().match(/^(\d{1,2})([/.-])(\d{1,2})\2(\d{4}|\d{2})$/);
  return m && { first: +m[1]!, second: +m[3]!, year: year(m[4]!) };
};
export type DateOrder = "mdy" | "dmy";
/**
 * Which way round a column writes its dates. One date that can only be read one way ("31/12/2023") settles the
 * whole column. `unclear` is a date that reads two ways, `sure` is false when nothing in the column settles it.
 */
export function dateOrder(cells: readonly string[]): { order: DateOrder; sure: boolean; unclear: string | null } {
  const all = cells.flatMap((c) => slashed(c) ?? []);
  const day = all.filter((d) => d.first > 12 && d.second <= 12).length;
  const mon = all.filter((d) => d.second > 12 && d.first <= 12).length;
  const unclear = cells.find((c) => ((d) => d && d.first <= 12 && d.second <= 12 && d.first !== d.second)(slashed(c))) ?? null;
  return { order: day > mon ? "dmy" : "mdy", sure: (day > 0) !== (mon > 0), unclear: unclear?.trim() ?? null };
}
/** A cell of a date column, read the way the column writes them. */
export function inOrder(cell: string, order: DateOrder): string {
  const d = slashed(cell);
  return (d && d.first <= 12 && d.second <= 12 && (order === "dmy" ? iso(d.year, d.second, d.first) : iso(d.year, d.first, d.second))) || cell;
}

/** "2026-12-31", "12/31/2026", "12/31/26", "31-Dec-2026" or "Dec 31, 2026" → "2026-12-31"; null if it isn't a date. */
export function parseDate(s: string): string | null {
  const a = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (a) return iso(+a[1]!, +a[2]!, +a[3]!);
  const b = slashed(s);
  if (b) return b.first > 12 ? iso(b.year, b.second, b.first) : iso(b.year, b.first, b.second);
  const c = s.match(/^(\d{1,2})[- ]([a-z]{3,9})\.?[- ,]+(\d{4}|\d{2})$/i);
  if (c) return iso(year(c[3]!), month(c[2]!), +c[1]!);
  const d = s.match(/^([a-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/i);
  return d ? iso(+d[3]!, month(d[1]!), +d[2]!) : null;
}

export const isWebLink = (s: string) => {
  try {
    return ["http:", "https:"].includes(new URL(s).protocol);
  } catch {
    return false;
  }
};

export type Parsed = { value: string | null; error?: undefined; newOption?: string } | { error: string };

/** One typed or imported answer. null means blank. A choice not on the list comes back as `newOption`. */
export function parseValue(type: FieldType, options: readonly string[], raw: string): Parsed {
  const shown = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  const s = type === "long_text" ? shown.trim() : squeeze(shown);
  if (!s) return { value: null };
  if (NA.test(s)) return { value: NOT_APPLICABLE };
  switch (type) {
    case "yes_no":
      return YES.test(s) ? { value: "Yes" } : NO.test(s) ? { value: "No" } : { error: `“${s.slice(0, 40)}” isn't yes or no` };
    case "number": {
      if (s.replace(/\D/g, "").length > 15) return { error: "More than 15 digits, which only a text field can keep exactly" };
      const n = /^-?[\d,]*\.?\d+$/.test(s) ? Number(s.replace(/,/g, "")) : NaN;
      return Number.isFinite(n) ? { value: String(n) } : { error: `“${s.slice(0, 40)}” isn't a number` };
    }
    case "date": {
      const d = parseDate(s);
      return d ? { value: d } : { error: `“${s.slice(0, 40)}” isn't a date` };
    }
    case "link":
      return isWebLink(s) && s.length <= 1000 ? { value: s } : { error: `“${s.slice(0, 40)}” isn't a web link` };
    case "choice": {
      const known = options.find((o) => o.toLowerCase() === s.toLowerCase());
      if (known) return { value: known };
      const plain = yesNo(s);
      if (options.includes(plain)) return { value: plain };
      return s.length > 80 ? { error: "An answer on a list can be 80 characters at most" } : { value: s, newOption: s };
    }
    case "text":
      return s.length > 300 ? { error: "Too long for short text (300 characters at most)" } : { value: s };
    case "long_text":
      return s.length > 5000 ? { error: "Too long (5,000 characters at most)" } : { value: s };
  }
}

/** "Y", "TRUE" and "yes" are one answer when a list holds them beside others. */
const yesNo = (s: string) => (s !== "x" && s !== "X" && YES.test(s) ? "Yes" : NO.test(s) ? "No" : s);

/** The type a spreadsheet column looks like, and its answers when it is a list. */
export function guessType(cells: readonly string[]): { type: FieldType; options: string[] } {
  const filled = cells.map((c) => c.trim()).filter((c) => c && !NA.test(c));
  if (!filled.length) return { type: "text", options: [] };
  const all = (type: FieldType) => filled.every((c) => parseValue(type, [], c).error === undefined);
  // "00451" is a code: as a number it would lose its zeros.
  const code = filled.some((c) => /^-?0\d/.test(c));
  for (const type of ["yes_no", "number", "date", "link"] as const) if (all(type) && !(type === "number" && code)) return { type, options: [] };
  const distinct = new Map<string, string>();
  for (const c of filled.map((x) => yesNo(squeeze(x)))) if (!distinct.has(c.toLowerCase())) distinct.set(c.toLowerCase(), c);
  const options = [...distinct.values()].sort((a, b) => a.localeCompare(b));
  const longest = Math.max(...filled.map((c) => c.length));
  // A list repeats itself: few answers, short ones, given more than once. Sentences are remarks, even repeated ones.
  const typical = options.reduce((n, o) => n + o.length, 0) / options.length;
  if (longest <= 60 && typical <= 30 && options.length <= 15 && options.length <= filled.length / 2) return { type: "choice", options };
  return { type: longest > 300 || filled.some((c) => c.includes("\n")) ? "long_text" : "text", options: [] };
}

/** "Users sign in with MFA?" → "users_sign_in_with_mfa", avoiding keys already taken. */
export function makeKey(label: string, taken: ReadonlySet<string>): string {
  const base = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "field";
  let key = base;
  // A word every JavaScript object already has ("constructor") would be mistaken for an answer.
  for (let n = 2; taken.has(key) || key in {}; n++) key = `${base}_${n}`;
  return key;
}
