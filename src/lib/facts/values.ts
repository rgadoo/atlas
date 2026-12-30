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
/** "2026-12-31", "2026-12-31T00:00…" or "12/31/2026" → "2026-12-31"; null if it isn't a date. */
export function parseDate(s: string): string | null {
  const a = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (a) return iso(+a[1]!, +a[2]!, +a[3]!);
  const b = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  return b ? iso(+b[3]!, +b[1]!, +b[2]!) : null;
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
      return s.length > 80 ? { error: "An answer on a list can be 80 characters at most" } : { value: s, newOption: s };
    }
    case "text":
      return s.length > 300 ? { error: "Too long for short text (300 characters at most)" } : { value: s };
    case "long_text":
      return s.length > 5000 ? { error: "Too long (5,000 characters at most)" } : { value: s };
  }
}

/** The type a spreadsheet column looks like, and its answers when it is a list. */
export function guessType(cells: readonly string[]): { type: FieldType; options: string[] } {
  const filled = cells.map((c) => c.trim()).filter((c) => c && !NA.test(c));
  if (!filled.length) return { type: "text", options: [] };
  const all = (type: FieldType) => filled.every((c) => parseValue(type, [], c).error === undefined);
  // "00451" is a code: as a number it would lose its zeros.
  const code = filled.some((c) => /^-?0\d/.test(c));
  for (const type of ["yes_no", "number", "date", "link"] as const) if (all(type) && !(type === "number" && code)) return { type, options: [] };
  const distinct = new Map<string, string>();
  for (const c of filled) if (!distinct.has(squeeze(c).toLowerCase())) distinct.set(squeeze(c).toLowerCase(), squeeze(c));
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
