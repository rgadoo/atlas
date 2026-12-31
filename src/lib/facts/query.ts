/**
 * Asking questions of the portfolio. A Question is filters, columns, grouping and order. It lives in the
 * page's address, so any answer can be bookmarked, sent to someone, saved or exported.
 * Everything here works on plain rows and field descriptions; it knows nothing about particular fields.
 */
import { NOT_APPLICABLE, NOT_KNOWN } from "./values";

export type FactKind = "text" | "long" | "number" | "date" | "link";
/** One fact Atlas can show, filter, group, sort and export. */
export interface FactField {
  key: string;
  label: string;
  group: string;
  kind: FactKind;
  help?: string;
  /** Values in their natural order (e.g. a field's options); others sort by themselves. */
  order?: string[];
}
/** One app's facts: field key → its values. No values = not known. */
export interface FactRow {
  id: string;
  code: string;
  name: string;
  values: Record<string, string[]>;
}

export const OPS = ["is", "not", "has", "min", "max", "empty", "filled"] as const;
export type Op = (typeof OPS)[number];
export interface Filter {
  field: string;
  op: Op;
  /** "" stands for "Not known". */
  values: string[];
}
export interface Question {
  q: string;
  filters: Filter[];
  columns: string[];
  group: string | null;
  sort: string | null;
  desc: boolean;
}

/** The answer when Atlas looked and there is nothing, unlike "Not known". */
export const NONE = "None";
/** "Has something": known, and not None. */
export const HAS_SOMETHING = "not~None%7C";

export const DEFAULT_COLUMNS = ["area", "tier", "role.support", "role.dev_manager", "role.business_owner", "support"];
export const EMPTY: Question = { q: "", filters: [], columns: DEFAULT_COLUMNS, group: null, sort: null, desc: false };
const MAX_FILTERS = 20;
const NEEDS_VALUES: ReadonlySet<Op> = new Set(["is", "not", "has", "min", "max"]);

// ───────────────────────────── Address ─────────────────────────────

const enc = (s: string) => encodeURIComponent(s).replace(/~/g, "%7E").replace(/\|/g, "%7C");
const dec = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** The question as an address, always written the same way, so equal questions have equal addresses. */
export function toQuery(x: Question): string {
  const p = new URLSearchParams();
  if (x.q) p.set("q", x.q);
  for (const f of x.filters) p.append("f", [f.field, f.op, ...(f.values.length ? [f.values.map(enc).join("|")] : [])].join("~"));
  if (x.columns.join() !== DEFAULT_COLUMNS.join()) p.set("cols", x.columns.join(","));
  if (x.group) p.set("group", x.group);
  if (x.sort) p.set("sort", `${x.desc ? "-" : ""}${x.sort}`);
  return p.toString();
}

/** Answers that were called something else before. Questions saved or shared with the old words still work. */
const RENAMED: Record<string, Record<string, string>> = {
  support: { "Out of support": "Outdated software", "Ends within a year": "Outdated within a year" },
  attention: { "Out of support": "Outdated software", "Support ending": "Software outdated soon" },
};

type Params = URLSearchParams | Record<string, string | string[] | undefined>;
const all = (p: Params, k: string): string[] => {
  if (p instanceof URLSearchParams) return p.getAll(k);
  const v = p[k];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
};

/**
 * Reads a question from an address. Parts Atlas can't use (a removed field, a broken filter) are left
 * out and listed in `dropped`, so the page can say so instead of quietly answering another question.
 */
export function fromQuery(params: Params, fields: readonly FactField[]): { question: Question; dropped: string[] } {
  const known = new Set(fields.map((f) => f.key));
  const dropped: string[] = [];
  const pick = (key: string | undefined): string | null => {
    if (!key) return null;
    if (known.has(key)) return key;
    dropped.push(key.slice(0, 60));
    return null;
  };
  const filters: Filter[] = [];
  const raw = all(params, "f");
  if (raw.length > MAX_FILTERS) dropped.push(`${raw.length - MAX_FILTERS} filters over the limit of ${MAX_FILTERS}`);
  for (const r of raw.slice(0, MAX_FILTERS)) {
    const [field, op, ...rest] = r.split("~");
    const values = rest.length ? rest.join("~").split("|").map(dec).map((v) => RENAMED[field ?? ""]?.[v] ?? v) : [];
    if (!known.has(field ?? "") || !(OPS as readonly string[]).includes(op ?? "") || (NEEDS_VALUES.has(op as Op) && !values.length)) dropped.push((field || r).slice(0, 60));
    else filters.push({ field: field!, op: op as Op, values: NEEDS_VALUES.has(op as Op) ? values : [] });
  }
  const cols = all(params, "cols")[0];
  const columns = cols === undefined ? DEFAULT_COLUMNS.filter((c) => known.has(c)) : [...new Set(cols.split(",").filter(Boolean))].flatMap((c) => pick(c) ?? []);
  const sort = all(params, "sort")[0];
  const desc = !!sort?.startsWith("-");
  return {
    question: {
      q: (all(params, "q")[0] ?? "").trim().slice(0, 100),
      filters,
      columns,
      group: pick(all(params, "group")[0]),
      sort: pick(desc ? sort!.slice(1) : sort),
      desc,
    },
    dropped: [...new Set(dropped)],
  };
}

// ───────────────────────────── Answering ─────────────────────────────

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

export function matches(row: FactRow, f: Filter, kind: FactKind): boolean {
  const have = row.values[f.field] ?? [];
  const some = (test: (v: string) => boolean) => have.some(test);
  switch (f.op) {
    case "empty":
      return have.length === 0;
    case "filled":
      return have.length > 0;
    case "is":
      return have.length ? some((v) => f.values.includes(v)) : f.values.includes("");
    case "not":
      // "is not X" keeps apps with no answer: not knowing is never the same as being fine.
      return have.length ? !some((v) => f.values.includes(v)) : !f.values.includes("");
    case "has":
      return f.values.some((t) => some((v) => v.toLowerCase().includes(t.toLowerCase())));
    case "min":
    case "max": {
      const limit = f.values[0]!;
      const cmp = (v: string) => (kind === "number" ? num(v) - num(limit) : /^\d{4}-/.test(v) ? (v < limit ? -1 : v > limit ? 1 : 0) : NaN);
      return some((v) => (f.op === "min" ? cmp(v) >= 0 : cmp(v) <= 0));
    }
  }
}

/** Words that only make a question a sentence: "who runs billing" looks for "billing". */
const FILLER = new Set("a about after all an and any app ask away backup breaks broken call contact email phone reach talk application applications apps are by do does find for from has have how i in is it list look looks me of on our owner owners owns responsible run running runs show support supporting supports system systems that the they this to use uses using we what where which who whose with".split(" "));
/** Filler beside a name ("backup for billing"), but what is asked for when they stand alone ("backup"). */
const ASKED = new Set("away backup breaks contact email owner owners phone support supporting".split(" "));
export function searchWords(q: string): string[] {
  const words = q.toLowerCase().replace(/[?!"“”]/g, " ").split(/\s+/).filter(Boolean);
  const real = words.filter((w) => !FILLER.has(w));
  const asked = words.filter((w) => ASKED.has(w));
  return real.length ? real : asked.length ? asked : words;
}

/**
 * Every word typed must appear somewhere in the app's facts. Dates and numbers are left out: they are for
 * filters, and "node 20" would otherwise find everything that ends in the 2020s.
 */
export function matchesText(row: FactRow, q: string, fields: readonly FactField[] = []): boolean {
  if (!q) return true;
  const skip = new Set(fields.filter((f) => f.kind === "date" || f.kind === "number").map((f) => f.key));
  const text = [row.name, row.code, ...Object.entries(row.values).flatMap(([k, v]) => (skip.has(k) ? [] : v))].join("\n").toLowerCase();
  return searchWords(q).every((w) => text.includes(w));
}

/** Where the words were found, when it isn't the app's own name: "Developer: Priya Raman". */
export function whyMatched(row: FactRow, q: string, fields: readonly FactField[]): string | null {
  const words = searchWords(q).filter((w) => !`${row.name} ${row.code}`.toLowerCase().includes(w));
  const seen = new Set<string>();
  for (const w of words)
    for (const f of fields) {
      if (f.kind === "date" || f.kind === "number") continue;
      const hit = row.values[f.key]?.find((v) => v.toLowerCase().includes(w));
      if (!hit) continue;
      const at = hit.toLowerCase().indexOf(w);
      seen.add(`${f.label}: ${hit.length > 80 ? `…${hit.slice(Math.max(0, at - 30), at + 45)}…` : hit}`);
      break;
    }
  return seen.size ? [...seen].slice(0, 2).join("; ") : null;
}

/** Compares two values of a field: by its own order, then as numbers or text. "Doesn't apply" goes last. */
export function compareValues(field: Pick<FactField, "kind" | "order">, a: string, b: string): number {
  if (a === b) return 0;
  if (a === NOT_APPLICABLE) return 1;
  if (b === NOT_APPLICABLE) return -1;
  if (a === NONE) return 1;
  if (b === NONE) return -1;
  if (field.order) {
    const [x, y] = [field.order.indexOf(a), field.order.indexOf(b)];
    if (x !== y) return (x < 0 ? 1e6 : x) - (y < 0 ? 1e6 : y);
  }
  if (field.kind === "number") return num(a) - num(b) || a.localeCompare(b);
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}

export interface Group {
  /** "" for apps with no answer. */
  value: string;
  rows: FactRow[];
}
export interface Answer {
  rows: FactRow[];
  /** Filled in when the question groups. An app with several values is in each of their groups. */
  groups: Group[] | null;
}

export function ask(rows: readonly FactRow[], fields: readonly FactField[], x: Question): Answer {
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const kind = (key: string) => byKey.get(key)?.kind ?? "text";
  const found = rows.filter((r) => matchesText(r, x.q, fields) && x.filters.every((f) => matches(r, f, kind(f.field))));
  const sortField = x.sort ? byKey.get(x.sort) : undefined;
  const name = (a: FactRow, b: FactRow) => a.name.localeCompare(b.name);
  found.sort((a, b) => {
    if (!sortField) return name(a, b);
    const [p, q] = [a.values[sortField.key] ?? [], b.values[sortField.key] ?? []];
    // Apps with no answer stay at the end whichever way the list runs.
    if (!p.length || !q.length) return p.length ? -1 : q.length ? 1 : name(a, b);
    return (x.desc ? -1 : 1) * compareValues(sortField, p[0]!, q[0]!) || name(a, b);
  });
  if (!x.group) return { rows: found, groups: null };
  const field = byKey.get(x.group)!;
  const groups = new Map<string, FactRow[]>();
  for (const r of found) for (const v of r.values[x.group]?.length ? new Set(r.values[x.group]) : [""]) (groups.get(v) ?? groups.set(v, []).get(v)!).push(r);
  return {
    rows: found,
    groups: [...groups].map(([value, rs]) => ({ value, rows: rs })).sort((a, b) => (a.value === "" ? 1 : b.value === "" ? -1 : compareValues(field, a.value, b.value))),
  };
}

/** The rows as a list in the order the screen shows them: by group first. An app in several groups is listed once. */
export const inOrder = (a: Answer): FactRow[] => (a.groups ? [...new Set(a.groups.flatMap((g) => g.rows))] : a.rows);

export interface Choice {
  value: string;
  count: number;
}
export const MAX_CHOICES = 200;

/**
 * The values each field can be filtered by, with how many apps each would show given the rest of the
 * question. Long text and links are searched, not picked, so they have none.
 */
export function choices(rows: readonly FactRow[], fields: readonly FactField[], x: Question): Record<string, Choice[]> {
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const base = rows.filter((r) => matchesText(r, x.q, fields));
  const out: Record<string, Choice[]> = {};
  for (const field of fields) {
    if (field.kind === "long" || field.kind === "link") continue;
    const others = x.filters.filter((f) => f.field !== field.key);
    const counts = new Map<string, number>();
    // Values that match nothing right now stay on the list with 0, so a choice never vanishes.
    for (const r of rows) for (const v of r.values[field.key]?.length ? r.values[field.key]! : [""]) if (!counts.has(v)) counts.set(v, 0);
    for (const r of base)
      if (others.every((f) => matches(r, f, byKey.get(f.field)?.kind ?? "text"))) for (const v of r.values[field.key]?.length ? new Set(r.values[field.key]) : [""]) counts.set(v, counts.get(v)! + 1);
    out[field.key] = [...counts].map(([value, count]) => ({ value, count })).sort((a, b) => (a.value === "" ? 1 : b.value === "" ? -1 : compareValues(field, a.value, b.value))).slice(0, MAX_CHOICES);
  }
  return out;
}

// ───────────────────────────── Words ─────────────────────────────

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** How a stored value reads on screen. */
export function showFact(field: Pick<FactField, "kind">, v: string): string {
  if (v === "") return NOT_KNOWN;
  const d = field.kind === "date" ? v.match(/^(\d{4})-(\d{2})-(\d{2})$/) : null;
  return d ? `${MONTHS[+d[2]! - 1]} ${+d[3]!}, ${d[1]}` : v;
}

/** A filter as a phrase: "Tier is 1 or 2", "Manager is not known". */
export function describe(f: Filter, field: FactField): string {
  const list = f.values.map((v) => (v === "" ? "not known" : showFact(field, v)));
  const text = list.length > 3 ? `${list.slice(0, 2).join(", ")} or ${list.length - 2} more` : list.join(" or ");
  const date = field.kind === "date";
  switch (f.op) {
    case "is":
      return `${field.label} is ${text}`;
    case "not":
      if (f.values.length === 2 && f.values.includes(NONE) && f.values.includes("")) return `${field.label}: any`;
      return `${field.label} is not ${text}`;
    case "has":
      return `${field.label} contains “${text}”`;
    case "min":
      return `${field.label} ${date ? "from" : "at least"} ${text}`;
    case "max":
      return `${field.label} ${date ? "up to" : "at most"} ${text}`;
    case "empty":
      return `${field.label} is not known`;
    case "filled":
      return `${field.label} is known`;
  }
}

/**
 * Rows as a file Excel opens. A cell that would run as a formula gets a leading apostrophe
 * (https://owasp.org/www-community/attacks/CSV_Injection); plain negative numbers are left alone.
 */
export function csv(lines: readonly (readonly string[])[]): string {
  const cell = (s: string) => {
    const safe = /^[=+\-@\t\r\n＝＋－＠]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  // The mark at the start tells Excel the file is UTF-8, so names keep their accents.
  return `\uFEFF${lines.map((l) => l.map(cell).join(",")).join("\r\n")}\r\n`;
}

/** The answer to a question as a file. */
export function toCsv(rows: readonly FactRow[], fields: readonly FactField[], x: Question, appLabel = "Application"): string {
  const cols = [...new Set([...(x.group ? [x.group] : []), ...x.columns])].flatMap((k) => fields.find((f) => f.key === k) ?? []);
  const lines = [["Code", appLabel, ...cols.map((c) => c.label)], ...rows.map((r) => [r.code, r.name, ...cols.map((c) => (r.values[c.key]?.length ? r.values[c.key]!.join("; ") : NOT_KNOWN))])];
  return csv(lines);
}

/** Filters on a value also pass over apps nobody has an answer for. How many, so a count is never read as "of all". */
export function unanswered(rows: readonly FactRow[], fields: readonly FactField[], x: Question): { field: FactField; count: number; question: Question }[] {
  return x.filters.flatMap((f) => {
    if (f.op === "empty" || f.op === "filled" || f.values.includes("")) return [];
    const field = fields.find((c) => c.key === f.field);
    if (!field) return [];
    const question: Question = { ...x, filters: x.filters.map((o) => (o === f ? { field: f.field, op: "empty" as const, values: [] } : o)) };
    const count = ask(rows, fields, question).rows.length;
    return f.op !== "not" && count ? [{ field, count, question }] : [];
  });
}
