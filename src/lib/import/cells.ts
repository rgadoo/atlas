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

/** Rows that sum up or stand for others: "TOTAL", "Grand total", "All other apps". They are not applications. */
export const isSummaryRow = (name: string) =>
  /^((grand |sub[- ]?|overall )?totals?|count|sum|average)\b[\s:0-9]*$/i.test(clean(name)) || /^(total|number|count) (of|apps|applications|systems)\b/i.test(clean(name)) || /^(all|any|every)\s+(the\s+)?(others?|remaining|rest|else)\b/i.test(clean(name));

/** Words that say what kind of thing it is, not which one. */
const GENERIC = new Set(["system", "systems", "app", "application", "applications", "apps", "tool", "software", "the", "and", "of", "for", "a", "an"]);
const appWords = (s: string) => {
  const all = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&/g, " ").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const own = all.filter((w) => !GENERIC.has(w));
  return own.length ? own : all;
};
/** One word written another way: a typo, "Mgr" for "Manager", "Dir" for "Directory", "Tracking" for "Tracker". */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  if (/\d/.test(a + b)) return false;
  // Swapped letters count once: "centre" and "center".
  if (s.length >= 5 && s.length === l.length && [...s].sort().join("") === [...l].sort().join("")) return true;
  if (s.length >= 4 && distance(s, l, 1) <= 1) return true;
  if (s.length >= 3 && s.length < l.length && l.startsWith(s)) return true;
  let p = 0;
  while (p < s.length && s[p] === l[p]) p++;
  if (p >= 5 && l.length - p <= 4) return true;
  // The first letter and the consonants in order: "mgr", "mgmt", "acct".
  if (s.length <= 4 && s.length >= 3 && s[0] === l[0] && !/[aeiou]/.test(s.slice(1))) {
    let at = 0;
    for (const c of l) if (c === s[at]) at++;
    return at === s.length;
  }
  return false;
}
/** Two different names that are probably one application: "Payrol Bridge", "Travel Claims System", "Order On-line". */
export function appsAlike(a: string, b: string): boolean {
  const [x, y] = [appWords(a), appWords(b)];
  if (!x.length || !y.length) return false;
  const [jx, jy] = [x.join(""), y.join("")];
  if (jx === jy || (Math.min(jx.length, jy.length) >= 8 && !/\d/.test(jx + jy) && distance(jx, jy, 1) <= 1)) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  // One word alone says too little: "Billing" could be several apps.
  if (s.length < 2 && l.length > 1) return false;
  const left = [...l];
  for (const w of s) {
    const i = left.findIndex((o) => sameWord(w, o));
    if (i === -1) return false;
    left.splice(i, 1);
  }
  return true;
}
/** "Sales" and "Sales & orders": one name holds every word of the other. */
export function areasAlike(a: string, b: string): boolean {
  const [x, y] = [appWords(a), appWords(b)];
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return appsAlike(a, b) || (s.some((w) => w.length >= 4) && s.every((w) => l.some((o) => w === o || (w.length >= 5 && sameWord(w, o)))));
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

/** A sheet that writes tiers as words. What each was read as is shown in the review. */
const TIER_WORDS: [RegExp, number][] = [
  [/^(mission[- ])?critical$/i, 1],
  [/^high$/i, 2],
  [/^(medium|moderate|med)$/i, 3],
  [/^low$/i, 4],
];

/** "1", "Tier 1", "Tier-1", "T1", "Tier II", "1 - Critical" → a tier. Anything else, or a number outside 1–5, is not a tier. */
export function parseTier(cell: string): number | null | "invalid" {
  const s = clean(cell);
  if (!s || isNone(s)) return null;
  const m = s.match(/^(?:tier|t)?[\s:#-]*([1-5])(?:\.0+)?(?![\d.])/i);
  if (m) return Number(m[1]);
  const r = s.match(/^(?:tier|t)[\s:#-]*(iii|ii|iv|v|i)\b/i);
  if (r) return ROMAN[r[1]!.toLowerCase()]!;
  return TIER_WORDS.find(([re]) => re.test(s))?.[1] ?? "invalid";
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

/** "In-house", "Custom build", "Vendor product", "COTS", "SaaS" → who built it. */
export function parseSourcing(cell: string): "in_house" | "vendor" | "saas" | null | "invalid" {
  const s = clean(cell);
  if (!s || isNone(s)) return null;
  if (/\bsaas\b|software as a service|subscription|hosted by (the )?vendor/i.test(s)) return "saas";
  if (/\b(vendor|cots|commercial|purchased|bought|buy|third.party|3rd.party|package|off.the.shelf|licen[sc]ed)\b/i.test(s)) return "vendor";
  if (/\b(in.?house|custom|internal|internally|home.?grown|bespoke|build|built|developed)\b/i.test(s)) return "in_house";
  return "invalid";
}

// ───────────────────────────── People ─────────────────────────────

export type PersonToken = { kind: "person"; name: string; primary: boolean } | { kind: "open"; title: string | null; primary: boolean };

const OPEN = /\b(tbd|tbh|tba|vacant|vacancy|open|opening|to be (?:hired|determined|filled)|hiring|unfilled|new hire)\b/i;

const LETTER = /\p{L}/u;
/** Written where a name belongs, but nobody. */
export const NOT_NAMED = /^(unknown|unsure|not (sure|known|assigned)|unassigned|various|multiple|tbc|see (notes?|comments?))$/i;
/** The usual short forms that don't start like the full name. "Toby" for "Tobias" needs no list. */
const SHORT: Record<string, string> = { bob: "robert", rob: "robert", bill: "william", will: "william", mike: "michael", jim: "james", dick: "richard", rick: "richard", ted: "edward", ned: "edward", peggy: "margaret", meg: "margaret", liz: "elizabeth", beth: "elizabeth", betty: "elizabeth", kate: "katherine", kathy: "katherine", tony: "anthony", jack: "john", chuck: "charles", hank: "henry", nick: "nicholas", steve: "steven", bella: "isabella", sasha: "alexander" };
const stem = (first: string) => (first.length > 3 ? first.replace(/(ie|y|i)$/, "") : first);
const sameFirst = (a: string, b: string) => {
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  return SHORT[s] === l || (stem(s).length >= 3 && l.startsWith(stem(s)));
};

/**
 * "Ortiz, Sam; Patel, Uma" → "Sam Ortiz; Uma Patel", the way mail programs write a list of people. Only when
 * every entry between semicolons or line breaks is a family name, one comma and a first name.
 */
function lastFirst(cell: string, isName: (name: string) => boolean): string {
  const parts = cell.split(/[;\n]+/).map((p) => p.trim()).filter((p) => p && !isNone(p));
  const names = parts.map((p) => {
    if (OPEN.test(p)) return p;
    const m = p.match(/^([^,/|]{1,60}), ?([^,/|]{1,60})$/);
    if (!m) return null;
    const words = (t: string) => t.replace(/[([][^)\]]*[)\]]|\*/g, " ").trim().split(/\s+/).filter(Boolean).length;
    // Two full names: "Sam Ortiz, Uma Patel".
    if (words(m[1]!) > 1 && words(m[2]!) > 1) return null;
    return words(m[1]!) && words(m[2]!) && words(m[2]!) <= 2 ? `${m[2]} ${m[1]}` : null;
  });
  // One entry alone, "Quill, Henrietta", could be two first names, so it is turned round only for someone known.
  if (parts.length === 1 && names[0] && names[0] !== parts[0] && isName(names[0].replace(/\*/g, ""))) return names[0];
  return parts.length > 1 && names.every((n) => n !== null) && names.some((n, i) => n !== parts[i]) ? names.join("\n") : cell;
}

/**
 * One people cell → people and open positions, or "none" for NA.
 * Splits on ; , / | new lines and " and ". A * marks the primary person (owner or lead).
 * "TBD" or "Developer (Open)" is an open position; notes in brackets and FTE numbers are dropped.
 */
export function splitPeople(cell: string, isName: (name: string) => boolean = () => false): PersonToken[] | "none" {
  const s = cell.replace(/ /g, " ").trim();
  if (!s) return [];
  if (isNone(s)) return "none";
  const safe = s.replace(/\bn\s*\/\s*a\b/gi, "NA");
  const out: PersonToken[] = [];
  for (const raw of lastFirst(safe.replace(/[^\S\n]+/g, " "), isName).split(/ ?(?:[;,/|\n\r]+| and | & ) ?/i)) {
    let t = clean(raw);
    if (!t || isNone(t)) continue;
    const primary = t.includes("*");
    t = clean(t.replace(/\*/g, ""));
    if (OPEN.test(t)) {
      const title = clean(t.replace(/[([][^)\]]*[)\]]/g, " ").replace(new RegExp(OPEN.source, "gi"), " ").replace(/[-–:]+\s*$/, "").replace(/^\s*[-–:]+/, ""));
      out.push({ kind: "open", title: LETTER.test(title) ? title : null, primary });
      continue;
    }
    // Notes in brackets ("(contractor)") and FTE figures ("0.5", "50%") are not part of the name.
    t = clean(t.replace(/[([][^)\]]*[)\]]/g, " ").replace(/\b\d+(?:\.\d+)?\s*(?:%|fte)?(?=\s|$)/gi, " ").replace(/\bfte\b/gi, " "));
    if (!LETTER.test(t) || NOT_NAMED.test(t)) continue;
    out.push({ kind: "person", name: t, primary });
  }
  return out;
}

/** How a person's name is compared: case, accents, dots and extra spaces ignored. Any alphabet. */
export function nameKey(s: string): string {
  return clean(s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^\p{L}\p{M}' -]+/gu, " "));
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
 * a short first name ("Sam" / "Samuel"), an initial ("S. Ortiz"), or only part of the name ("Sam").
 * Both arguments are nameKeys.
 */
export function looksAlike(a: string, b: string): boolean {
  if (a === b) return false;
  const limit = Math.min(a.length, b.length) >= 10 ? 2 : 1;
  if (distance(a, b, limit) <= limit) return true;
  const wa = a.split(" ");
  const wb = b.split(" ");
  if (wa.length === 1 || wb.length === 1) {
    const [part, whole] = wa.length === 1 ? [wa[0]!, wb] : [wb[0]!, wa];
    return part.length > 1 && whole.includes(part);
  }
  if (wa[wa.length - 1] !== wb[wb.length - 1]) return false;
  const fa = wa[0]!;
  const fb = wb[0]!;
  return sameFirst(fa, fb) || (fa[0] === fb[0] && (fa.length === 1 || fb.length === 1 || fa.startsWith(fb) || fb.startsWith(fa)));
}

/**
 * Finds the names that look alike among many. Comparing every pair letter by letter takes seconds for a
 * long list, so pairs that can't be alike are ruled out first by the letters they are made of.
 */
export function alikeFinder<T>(names: readonly { key: string; item: T }[]): (key: string) => T[] {
  const letters = (k: string) => [...k].reduce((m, c) => m | (1 << (c.charCodeAt(0) % 32)), 0);
  const ends = (k: string) => {
    const w = k.split(" ");
    return { one: w.length === 1, last: w[w.length - 1]! };
  };
  const bits = (n: number) => {
    let c = 0;
    for (; n; n &= n - 1) c++;
    return c;
  };
  const known = names.map((n) => ({ ...n, mask: letters(n.key), ...ends(n.key) }));
  return (key) => {
    const mask = letters(key);
    const { one, last } = ends(key);
    return known
      .filter((n) => {
        const typo = Math.abs(n.key.length - key.length) <= 2 && bits(n.mask ^ mask) <= 4;
        return (typo || n.last === last || one || n.one) && looksAlike(key, n.key);
      })
      .map((n) => n.item);
  };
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
  const pieces = s.replace(/[^\S\n]+/g, " ").replace(/[([]([^)\]]*)[)\]]/g, ", $1, ").split(/ ?(?:[,;|\n\r]+| and | & | \/ ?|\/ ) ?/i);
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

/**
 * How a technology name is compared: letters and digits, without a leading "Microsoft" or "MS". A + or #
 * after a letter (C++, C#) and a dot between digits (Java 1.8 is not Java 18) make a difference.
 */
export function techKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9+#.]+/g, "")
    .replace(/(?<!\d)\.|\.(?!\d)|(?<![a-z+#])[+#]/g, "")
    .replace(/^(microsoft|ms)(?=.)/, "");
}

/** A first guess at a new technology's category, shown for the person to correct. */
export const guessCategory = (name: string): Category => knownCategory(name) ?? "framework";
/** Whether an unknown stack entry reads like a technology and not like a remark: a familiar name, or a name with a version. */
export const looksLikeTech = (name: string) => clean(name).split(" ").length <= 4 && (knownCategory(name) !== null || /\D\s?v?\d+(\.\d+)*$/i.test(clean(name)));

function knownCategory(name: string): Category | null {
  const s = name.toLowerCase();
  if (/(sql|oracle|postgres|mysql|maria|mongo|access|db2|sybase|cosmos|dynamo|redis|database|\bdb\b)/.test(s)) return "database";
  if (/(aws|azure|cloud|on-?prem|data ?cent|gcp|hosting|heroku|vmware|kubernetes|openshift)/.test(s)) return "hosting";
  if (/(windows|linux|rhel|ubuntu|unix|aix|solaris|centos)/.test(s)) return "os";
  if (/(asp\.net|\bmvc\b|web ?forms|win ?forms|wpf|wcf|blazor|razor|angular|react|vue|spring|struts|django|rails|laravel|express|jquery|bootstrap)/.test(s)) return "framework";
  if (/(\.net|java\b|jdk|node|python|php|ruby|go\b|golang|perl|cobol|vb6|visual basic)/.test(s)) return "runtime";
  if (/(entity framework|\bef\b|hibernate|dapper|ado\.net|orm)/.test(s)) return "data_access";
  if (/(iis|tomcat|apache|nginx|ssrs|ssis|crystal|jenkins|biztalk|sharepoint)/.test(s)) return "tool";
  return null;
}

/** Splits "SQL Server 2019" into family "SQL Server" and version "2019" for a new technology. */
export function familyAndVersion(name: string): { family: string; version: string | null } {
  const m = clean(name).match(/^(.*?\D)\s*v?(\d+(?:\.\d+)*(?:\s?(?:r\d|c|sp\d+))?)$/i);
  return m && m[1]!.trim() ? { family: m[1]!.trim(), version: m[2]! } : { family: clean(name), version: null };
}
