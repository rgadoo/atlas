/**
 * How messy inventory cells are read. Pure functions, no database: each rule is easy
 * to test and to explain on the Import page.
 */

export type Lifecycle = "planned" | "active" | "maintenance" | "retiring" | "retired";
export type Category = "runtime" | "framework" | "data_access" | "database" | "os" | "hosting" | "language" | "tool";

const clean = (s: string) => s.replace(/ /g, " ").replace(/\s+/g, " ").trim();

/** "NA", "N/A", "None", "-": the role is empty on purpose. */
export const isNone = (s: string) => /^(n\s*\/?\s*a|none|nobody|nil|-+|—|–)$/i.test(clean(s));

// ───────────────────────────── App name and code ─────────────────────────────

/**
 * "Billing Hub (BHB)", "Billing Hub [BHB]" or "BHB - Billing Hub" → name and code.
 * A word in round brackets with lower-case letters is part of the name: "Customer Portal (Legacy)".
 */
export function parseAppName(cell: string): { name: string; code: string | null } {
  const s = clean(cell);
  const trailing = s.match(/^(.+?)\s*\(\s*([A-Z0-9][A-Z0-9&._-]{0,11})\s*\)$/) ?? s.match(/^(.+?)\s*\[\s*([A-Za-z0-9][A-Za-z0-9&._-]{0,11})\s*\]$/);
  if (trailing) return { name: trailing[1]!.trim(), code: trailing[2]! };
  const leading = s.match(/^([A-Z0-9][A-Z0-9&._]{1,9})\s+[-–—:]\s+(.+)$/);
  if (leading) return { name: leading[2]!.trim(), code: leading[1]! };
  return { name: s, code: null };
}

const SMALL_WORDS = new Set(["and", "of", "the", "for", "to", "a", "an", "&", "-", "in", "on"]);

/** A code from the name's initials when the sheet has none: "Billing Hub" → "BH", made unique. */
export function makeCode(name: string, taken: (code: string) => boolean): string {
  const words = clean(name).split(" ").filter((w) => w && !SMALL_WORDS.has(w.toLowerCase()));
  const letters = words.map((w) => w.replace(/[^A-Za-z0-9]/g, "")).filter(Boolean);
  let base = letters.map((w) => w[0]!).join("").toUpperCase().slice(0, 4);
  if (base.length < 3 && letters.length) base = (base + letters[letters.length - 1]!.slice(1).toUpperCase()).slice(0, 3);
  if (!base) base = "APP";
  if (!taken(base)) return base;
  for (let n = 2; ; n++) if (!taken(`${base}${n}`)) return `${base}${n}`;
}

// ───────────────────────────── Small fields ─────────────────────────────

const ROMAN: Record<string, number> = { i: 1, ii: 2, iii: 3, iv: 4, v: 5 };

/** "1", "Tier 1", "Tier-1", "T1", "Tier II", "1 - Critical" → a tier. Anything else, or a number outside 1–5, is not a tier. */
export function parseTier(cell: string): number | null | "invalid" {
  const s = clean(cell);
  if (!s || isNone(s)) return null;
  const m = s.match(/^(?:tier|t)?[\s:#-]*([1-5])(?:\.0+)?(?![\d.])/i);
  if (m) return Number(m[1]);
  const r = s.match(/^(?:tier|t)[\s:#-]*(iii|ii|iv|v|i)\b/i);
  return r ? ROMAN[r[1]!.toLowerCase()]! : "invalid";
}

const LIFECYCLE_WORDS: [RegExp, Lifecycle][] = [
  [/^(planned|plan|proposed|new|in development|building|pilot)$/i, "planned"],
  [/^(active|production|prod|live|in production|in use|operational|enhancement|active development)$/i, "active"],
  [/^(maintenance|maintain|sustain|sustainment|keep the lights on|ktlo|stable)$/i, "maintenance"],
  [/^(retiring|sunset|sunsetting|decommissioning|phasing out|being replaced)$/i, "retiring"],
  [/^(retired|decommissioned|inactive|shut down|archived)$/i, "retired"],
];

export function parseLifecycle(cell: string): Lifecycle | null | "invalid" {
  const s = clean(cell);
  if (!s || isNone(s)) return null;
  for (const [re, v] of LIFECYCLE_WORDS) if (re.test(s)) return v;
  return "invalid";
}

// ───────────────────────────── People ─────────────────────────────

export type PersonToken = { kind: "person"; name: string; primary: boolean } | { kind: "open"; title: string | null; primary: boolean };

const OPEN = /\b(tbd|tbh|tba|vacant|vacancy|open|opening|to be (?:hired|determined|filled)|hiring|unfilled|new hire)\b/i;

/**
 * One people cell → people and open positions, or "none" for NA.
 * Splits on ; , / | new lines and " and ". A * marks the primary person (owner or lead).
 * "TBD" or "Developer (Open)" is an open position; notes in brackets and FTE numbers are dropped.
 */
export function splitPeople(cell: string): PersonToken[] | "none" {
  const s = cell.replace(/ /g, " ").trim();
  if (!s) return [];
  if (isNone(s)) return "none";
  const safe = s.replace(/\bn\s*\/\s*a\b/gi, "NA");
  const out: PersonToken[] = [];
  for (const raw of safe.split(/\s*(?:[;,/|\n\r]+|\s+and\s+|\s+&\s+)\s*/i)) {
    let t = clean(raw);
    if (!t || isNone(t)) continue;
    const primary = t.includes("*");
    t = clean(t.replace(/\*/g, ""));
    if (OPEN.test(t)) {
      const title = clean(t.replace(/[([][^)\]]*[)\]]/g, " ").replace(new RegExp(OPEN.source, "gi"), " ").replace(/[-–:]+\s*$/, "").replace(/^\s*[-–:]+/, ""));
      out.push({ kind: "open", title: /[a-z]/i.test(title) ? title : null, primary });
      continue;
    }
    // Notes in brackets ("(contractor)") and FTE figures ("0.5", "50%") are not part of the name.
    t = clean(t.replace(/[([][^)\]]*[)\]]/g, " ").replace(/\b\d+(?:\.\d+)?\s*(?:%|fte)?(?=\s|$)/gi, " ").replace(/\bfte\b/gi, " "));
    if (!/[a-z]/i.test(t)) continue;
    out.push({ kind: "person", name: t, primary });
  }
  return out;
}

/** How a person's name is compared: case, accents, dots and extra spaces ignored. */
export function nameKey(s: string): string {
  return clean(s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z' -]+/g, " "));
}

/** Edit distance, capped: returns cap+1 as soon as it is clearly bigger. */
export function distance(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      best = Math.min(best, cur[j]!);
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/**
 * Two different spellings that are probably one person: a typo ("Sam Ortis"),
 * a short first name ("Sam" / "Samuel"), or an initial ("S. Ortiz"). Both arguments are nameKeys.
 */
export function looksAlike(a: string, b: string): boolean {
  if (a === b) return false;
  const limit = Math.min(a.length, b.length) >= 10 ? 2 : 1;
  if (distance(a, b, limit) <= limit) return true;
  const wa = a.split(" ");
  const wb = b.split(" ");
  if (wa.length < 2 || wb.length < 2) return false;
  if (wa[wa.length - 1] !== wb[wb.length - 1]) return false;
  const fa = wa[0]!;
  const fb = wb[0]!;
  return fa[0] === fb[0] && (fa.length === 1 || fb.length === 1 || fa.startsWith(fb) || fb.startsWith(fa));
}

// ───────────────────────────── Technology ─────────────────────────────

/**
 * One stack cell → its parts. Splits on , ; | new lines, " and ", " & ", and a slash with a
 * space beside it ("SQL / IIS", not "PL/SQL"). Text in brackets becomes its own part:
 * "SQL Server 2019 (AWS)" → "SQL Server 2019", "AWS". Repeats are dropped.
 */
export function splitStack(cell: string): string[] {
  const s = cell.replace(/ /g, " ");
  if (!s.trim() || isNone(s)) return [];
  const parts: string[] = [];
  const pieces = s.replace(/[([]([^)\]]*)[)\]]/g, ", $1, ").split(/\s*(?:[,;|\n\r]+|\s+and\s+|\s+&\s+|\s\/\s?|\/\s)\s*/i);
  const seen = new Set<string>();
  for (const p of pieces) {
    const t = clean(p).replace(/^[-–•·]+\s*/, "").replace(/[.:]+$/, "");
    if (!t || isNone(t) || !/[a-z0-9]/i.test(t)) continue;
    const k = techKey(t);
    if (seen.has(k)) continue;
    seen.add(k);
    parts.push(t);
  }
  return parts;
}

/** How a technology name is compared: only letters and digits, and no leading "Microsoft"/"MS". */
export function techKey(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "").replace(/^(microsoft|ms)(?=.)/, "");
}

/** A first guess at a new technology's category, shown for the person to correct. */
export function guessCategory(name: string): Category {
  const s = name.toLowerCase();
  if (/(sql|oracle|postgres|mysql|maria|mongo|access|db2|sybase|cosmos|dynamo|redis|database|\bdb\b)/.test(s)) return "database";
  if (/(aws|azure|cloud|on-?prem|data ?cent|gcp|hosting|heroku|vmware|kubernetes|openshift)/.test(s)) return "hosting";
  if (/(windows|linux|rhel|ubuntu|unix|aix|solaris|centos)/.test(s)) return "os";
  if (/(asp\.net|\bmvc\b|web ?forms|win ?forms|wpf|wcf|blazor|razor|angular|react|vue|spring|struts|django|rails|laravel|express|jquery|bootstrap)/.test(s)) return "framework";
  if (/(\.net|java\b|jdk|node|python|php|ruby|go\b|golang|perl|cobol|vb6|visual basic)/.test(s)) return "runtime";
  if (/(entity framework|\bef\b|hibernate|dapper|ado\.net|orm)/.test(s)) return "data_access";
  if (/(iis|tomcat|apache|nginx|ssrs|ssis|crystal|jenkins|biztalk|sharepoint)/.test(s)) return "tool";
  return "framework";
}

/** Splits "SQL Server 2019" into family "SQL Server" and version "2019" for a new technology. */
export function familyAndVersion(name: string): { family: string; version: string | null } {
  const m = clean(name).match(/^(.*?\D)\s*v?(\d+(?:\.\d+)*(?:\s?(?:r\d|c|sp\d+))?)$/i);
  return m && m[1]!.trim() ? { family: m[1]!.trim(), version: m[2]! } : { family: clean(name), version: null };
}
