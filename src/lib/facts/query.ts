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

export const DEFAULT_COLUMNS = ["area", "tier", "role.dev_manager", "role.business_owner", "support"];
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
    const values = rest.length ? rest.join("~").split("|").map(dec) : [];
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

/** Every word typed must appear somewhere in the app's facts. */
export function matchesText(row: FactRow, q: string): boolean {
  if (!q) return true;
  const text = [row.name, row.code, ...Object.values(row.values).flat()].join(" ").toLowerCase();
  return q.toLowerCase().split(/\s+/).every((w) => text.includes(w));
}

/** Compares two values of a field: by its own order, then as numbers or text. "Doesn't apply" goes last. */
export function compareValues(field: Pick<FactField, "kind" | "order">, a: string, b: string): number {
  if (a === b) return 0;
  if (a === NOT_APPLICABLE) return 1;
  if (b === NOT_APPLICABLE) return -1;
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
  const found = rows.filter((r) => matchesText(r, x.q) && x.filters.every((f) => matches(r, f, kind(f.field))));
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
  const base = rows.filter((r) => matchesText(r, x.q));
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
 * The answer as a file Excel opens. A cell that would run as a formula gets a leading apostrophe
 * (https://owasp.org/www-community/attacks/CSV_Injection); plain negative numbers are left alone.
 */
export function toCsv(rows: readonly FactRow[], fields: readonly FactField[], x: Question, appLabel = "Application"): string {
  const cell = (s: string) => {
    const safe = /^[=+\-@\t\r\n＝＋－＠]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const cols = [...new Set([...(x.group ? [x.group] : []), ...x.columns])].flatMap((k) => fields.find((f) => f.key === k) ?? []);
  const lines = [["Code", appLabel, ...cols.map((c) => c.label)], ...rows.map((r) => [r.code, r.name, ...cols.map((c) => (r.values[c.key]?.length ? r.values[c.key]!.join("; ") : NOT_KNOWN))])];
  // The mark at the start tells Excel the file is UTF-8, so names keep their accents.
  return `\uFEFF${lines.map((l) => l.map(cell).join(",")).join("\r\n")}\r\n`;
}
