/**
 * The review step: given the sheet, the column choices and the answers so far, work out
 * exactly what an import would add or change. Nothing is written here; apply.ts writes a plan.
 *
 * Rules (from the data model doc):
 * - Apps match by code first, then by name. Only fields in the file change; a blank cell
 *   leaves the value alone, "NA" in a people column means nobody.
 * - Nothing is deleted. Apps missing from the file are listed, not removed. People and technologies an app
 *   has but its row leaves out stay too, unless the person asks for them to be removed.
 * - A new name that looks like an existing app's is asked about, and every row can be left out.
 * - Two rows about one app that disagree are asked about; the answer says which row counts.
 * - A name that looks like an existing person's is asked about once; the answer is saved
 *   as an alias. The same goes for technologies Atlas doesn't recognise.
 */
import { z } from "zod";
import type { Category, Lifecycle } from "./cells";
import { appsAlike, areasAlike, distance, familyAndVersion, isNone, isSummaryRow, looksLikeTech, alikeFinder, makeCode, nameKey, NOT_NAMED, parseAppName, parseLifecycle, parseSourcing, parseTier, splitPeople, splitStack, techKey, guessCategory } from "./cells";
import { repoRef } from "@/lib/format";
import { dateOrder, FIELD_TYPES, guessType, inOrder, makeKey, parseValue, type DateOrder, type FieldType } from "@/lib/facts/values";
import { DEFAULT_TITLE, FIELD, headerKey, ROLE_FIELDS, ROLE_LABEL, SLOTS, isField, type FieldKey, type Role } from "./fields";

// ───────────────────────────── Inputs ─────────────────────────────

export const ColumnMapSchema = z.object({
  sheet: z.number().int().min(0).default(0),
  headerRow: z.number().int().min(0).default(0),
  columns: z.array(z.string().nullable()).default([]),
});
/** `added`: for columns that aren't a built-in field, the added field they fill (its key), or NEW_FIELD. */
export type ColumnMap = { sheet: number; headerRow: number; columns: (FieldKey | null)[]; added: (string | null)[] };

/** A column kept as a field of its own that doesn't exist yet. */
export const NEW_FIELD = "+new";
const ADDED = "x:";
/** An added-field choice as the column dropdown and the stored map write it: "x:<key>" or "x:+new". */
export const addedChoice = (key: string) => `${ADDED}${key}`;
export const readAdded = (v: unknown): string | null => (typeof v === "string" && /^x:(\+new|[a-z0-9_]{1,60})$/.test(v) ? v.slice(ADDED.length) : null);
/** The map as it is stored: one entry per column. */
export const storeColumnMap = (m: ColumnMap) => ({ sheet: m.sheet, headerRow: m.headerRow, columns: m.columns.map((c, i) => c ?? (m.added[i] ? addedChoice(m.added[i]!) : null)) });

export function readColumnMap(json: unknown): ColumnMap {
  const p = ColumnMapSchema.safeParse(json);
  const v = p.success ? p.data : { sheet: 0, headerRow: 0, columns: [] };
  return { ...v, columns: v.columns.map((c) => (isField(c) ? c : null)), added: v.columns.map(readAdded) };
}

/**
 * Answers given during review.
 * people: name key → "new" | "same:<personId>" | "file:<other name key>"
 * tech:   tech key → "skip" | "new:<category>" | "alias:<technologyId>"
 * apps:   row key  → "new" | "same:<appId>" | "skip"
 * areas:  area name → "new" | "same:<areaId>"
 * rows:   row key  → "row:<number>", for an app listed more than once
 * types:  column number → "type:<field type>", for a column kept as a new field
 * dates:  header key → "mdy" | "dmy", for dates that read two ways
 * keeps:  row key → "keep", when the row only fills in what Atlas doesn't have
 * overwrite: "keep" does that for every row
 * removals: "remove" when people and technologies the file leaves out should go
 */
const DecisionsSchema = z.object({
  people: z.record(z.string(), z.string()).default({}),
  tech: z.record(z.string(), z.string()).default({}),
  apps: z.record(z.string(), z.string()).optional(),
  areas: z.record(z.string(), z.string()).optional(),
  rows: z.record(z.string(), z.string()).optional(),
  types: z.record(z.string(), z.string()).optional(),
  dates: z.record(z.string(), z.enum(["mdy", "dmy"])).optional(),
  keeps: z.record(z.string(), z.string()).optional(),
  overwrite: z.enum(["file", "keep"]).optional(),
  removals: z.enum(["keep", "remove"]).optional(),
});
export type Decisions = z.infer<typeof DecisionsSchema>;
export const readDecisions = (json: unknown): Decisions => DecisionsSchema.safeParse(json).data ?? { people: {}, tech: {} };

export type Sourcing = "in_house" | "vendor" | "saas";
export type LinkKind = "repository" | "pipeline" | "security_profile";
export const LINK_FIELDS: { field: FieldKey; kind: LinkKind; source: "github" | "jenkins" | "veracode"; label: string }[] = [
  { field: "repository", kind: "repository", source: "github", label: "Repository" },
  { field: "jenkins", kind: "pipeline", source: "jenkins", label: "Jenkins job" },
  { field: "veracode", kind: "security_profile", source: "veracode", label: "Veracode profile" },
];

/** What Atlas holds now, as far as an import is concerned. */
export interface Snapshot {
  apps: {
    id: string;
    code: string;
    name: string;
    description: string;
    tier: number | null;
    lifecycle: Lifecycle;
    sourcing?: Sourcing;
    areaId: string;
    archived: boolean;
    catalogId?: string | null;
    parentId?: string | null;
    assignments: { role: Role | "other"; personId: string | null; positionTitle: string | null; positionOpen: boolean; isPrimary: boolean }[];
    stack: string[];
    links: { kind: string; ref: string }[];
    /** Answers to added fields, by field key. */
    facts: Record<string, string>;
    /** Keys of answers somebody typed on screen. */
    typed?: string[];
  }[];
  fields: { key: string; label: string; type: FieldType; options: string[] }[];
  areas: { id: string; name: string; code: string }[];
  people: { id: string; fullName: string; aliases: string[]; email?: string | null; phone?: string | null }[];
  techs: { id: string; name: string; category: string; aliases: string[] }[];
  /** Answers from earlier imports: other names of apps and areas, by lower-case name. */
  learned?: { apps: Record<string, string>; areas: Record<string, string> };
}

// ───────────────────────────── Output ─────────────────────────────

export type PersonRef = { id: string } | { newKey: string };
export type Assignee = { person: PersonRef; primary: boolean } | { open: string; primary: boolean };
export type TechRef = { id: string } | { newKey: string };

/** Everything apply.ts needs for one app. Fields left out are not touched. */
export interface AppWrite {
  appId: string | null;
  code: string;
  name: string;
  description?: string;
  area?: { id: string } | { newName: string };
  tier?: number;
  lifecycle?: Lifecycle;
  sourcing?: Sourcing;
  roles: Partial<Record<Role, Assignee[]>>;
  /** Whoever a role has now and the row leaves out stays. */
  keepOthers: boolean;
  /** Roles whose list is complete: anyone not on it no longer has the role. */
  exact: Role[];
  catalogId?: string;
  /** The system it is part of: one Atlas has, or another row of this file by its code. */
  parent?: { id: string } | { code: string };
  /** scope: the technology categories this row replaces ("all" when the tech stack cell is filled). raw: null keeps the stored text. */
  stack?: { techs: TechRef[]; raw: string | null; scope: Category[] | "all" };
  links: Partial<Record<LinkKind, string>>;
  /** Added fields this row answers. New ones are named by their key in Plan.newFields. */
  facts: Record<string, string>;
  restore: boolean;
}

export interface RowPlan {
  /** Row number as Excel shows it. */
  row: number;
  status: "new" | "update" | "same" | "skipped";
  code: string;
  name: string;
  changes: string[];
  issues: string[];
  write?: AppWrite;
  /** Its name in Decisions.apps, and what was chosen. */
  key: string;
  choice: "new" | "skip" | `same:${string}` | null;
  /** Existing apps its name looks like, best first. Asked about until answered. */
  alike: { id: string; name: string }[];
  /** People and technologies the app has that this row doesn't name. */
  leftOut: string[];
  /** Blank in the file while Atlas has something: it stays. */
  blanks: string[];
  /** The row says something else, and Atlas's own was kept on request. */
  kept: string[];
  /** How many values already in Atlas this row replaces. */
  replaces: number;
  /** For a new app: what nobody said, and what Atlas puts there. */
  assumed: string[];
}

export interface AreaQuestion {
  key: string;
  text: string;
  options: { value: string; label: string }[];
  answer: string | null;
}
export interface RowQuestion {
  key: string;
  name: string;
  rows: { row: number; says: string }[];
  answer: number | null;
}

export interface PeopleQuestion {
  key: string;
  text: string;
  rows: number[];
  options: { value: string; label: string }[];
  answer: string | null;
}

export interface TechQuestion {
  key: string;
  text: string;
  apps: string[];
  answer: string;
  suggestion: Category;
}

export interface Plan {
  headers: string[];
  mappingIssues: string[];
  rows: RowPlan[];
  peopleQuestions: PeopleQuestion[];
  techQuestions: TechQuestion[];
  areaQuestions: AreaQuestion[];
  rowQuestions: RowQuestion[];
  newPeople: { key: string; fullName: string }[];
  /** Emails and phone numbers for people who had none. */
  reach: { person: PersonRef; field: "email" | "phone"; value: string }[];
  newTech: { key: string; name: string; category: Category }[];
  newAreas: string[];
  /** Fields this import creates, from columns kept as new fields. */
  newFields: { column: number; key: string; label: string; type: FieldType; options: string[] }[];
  /** Columns with dates that read two ways, and which way they were read. */
  dateColumns: { key: string; label: string; example: string; mdy: string; dmy: string; order: DateOrder; sure: boolean }[];
  /** Answers that don't fit their field, so they are not saved. */
  refused: { label: string; isNew: boolean; values: string[] }[];
  /** Answers to add to the lists of fields that already exist. */
  newOptions: { key: string; option: string }[];
  personAliases: { personId: string; alias: string }[];
  /** Other spellings of a person created by this import. */
  newPersonAliases: { newKey: string; alias: string }[];
  techAliases: { techId: string; alias: string }[];
  missing: { code: string; name: string }[];
  counts: { new: number; update: number; same: number; skipped: number; issues: number; newPeople: number; openPositions: number; leftOut: number };
  /** Questions that must be answered before applying. */
  blocking: number;
}

// ───────────────────────────── Planning ─────────────────────────────

const CATEGORIES: readonly Category[] = ["runtime", "framework", "data_access", "database", "os", "hosting", "language", "tool"];
const lower = (s: string) => s.trim().toLowerCase();
const MAX_NAME = 120;
const MAX_CODE = 16;
const MAX_DESCRIPTION = 2000;
const LIFECYCLE_LABEL: Record<Lifecycle, string> = { planned: "Planned", active: "Active", maintenance: "Maintenance", retiring: "Retiring", retired: "Retired" };
const SOURCING_LABEL: Record<Sourcing, string> = { in_house: "In-house", vendor: "Vendor", saas: "SaaS" };

/** What the sheet wrote, when that isn't the word Atlas uses. */
const readAs = (raw: string, label: string) => (lower(raw).replace(/[^a-z]/g, "") === lower(label).replace(/[^a-z]/g, "") ? "" : ` (“${raw.trim().slice(0, 40)}” in the file)`);
const given = (of: Record<string, string> | undefined, key: string) => (of && Object.hasOwn(of, key) ? of[key] : undefined);
/** Roles one person usually holds: a new name takes over from the old one. */
export const ONE_PERSON: readonly Role[] = ["dev_manager", "support", "custodian", "principal_architect"];
/** Of those, the ones with a backup: a new main person takes over from the old one, and the backup stays. */
const TAKES_OVER: readonly Role[] = ["dev_manager", "support", "custodian"];
const NAME_COLUMNS: readonly FieldKey[] = [...ROLE_FIELDS.map((f) => f.key), ...SLOTS.filter((s) => s.backup).map((s) => s.name)];
const MAX_CATALOG = 60;

/** "Uma Patel <uma@example.org>" or a bare address. */
export const readEmail = (s: string): string | null => s.match(/[^\s<>;,:()"]+@[^\s<>;,:()"]+\.[^\s<>;,:()"]+/)?.[0].toLowerCase().slice(0, 200) ?? null;
/** At least seven digits, and nothing a phone number wouldn't have. */
export const readPhone = (s: string): string | null => {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= 40 && t.replace(/\D/g, "").length >= 7 && /^[\d+()./ x-]*(ext\.? ?\d+)?$/i.test(t) ? t : null;
};

type Held = Snapshot["apps"][number]["assignments"][number];
/** Who has a role now: the marked one (else the first) and those behind them. Positions already filled or closed don't count. */
function pairOf(app: Snapshot["apps"][number] | null, role: Role): { main: Held | null; backups: Held[] } {
  const on = (app?.assignments ?? []).filter((x) => x.role === role && (x.personId || (x.positionTitle !== null && x.positionOpen)));
  const main = on.find((x) => x.isPrimary) ?? on.find((x) => x.personId) ?? on[0] ?? null;
  return { main, backups: on.filter((x) => x !== main) };
}

interface ParsedRow {
  row: number;
  cells: string[];
  get: (f: FieldKey) => string;
  people: Partial<Record<Role, ReturnType<typeof splitPeople>>>;
  /** From the columns that name a role's backup. */
  backups: Partial<Record<Role, ReturnType<typeof splitPeople>>>;
  stackParts: string[] | null;
  stackRaw: string;
  stackScope: Category[] | "all";
}

export function planImport(sheet: string[][], map: ColumnMap, decisions: Decisions, snap: Snapshot): Plan {
  const headers = sheet[map.headerRow] ?? [];
  const cols = (f: FieldKey) => map.columns.flatMap((c, i) => (c === f ? [i] : []));
  const has = (f: FieldKey) => cols(f).length > 0;
  const plan: Plan = {
    headers,
    mappingIssues: [],
    rows: [],
    peopleQuestions: [],
    techQuestions: [],
    areaQuestions: [],
    rowQuestions: [],
    newPeople: [],
    reach: [],
    newTech: [],
    newAreas: [],
    newFields: [],
    dateColumns: [],
    refused: [],
    newOptions: [],
    personAliases: [],
    newPersonAliases: [],
    techAliases: [],
    missing: [],
    counts: { new: 0, update: 0, same: 0, skipped: 0, issues: 0, newPeople: 0, openPositions: 0, leftOut: 0 },
    blocking: 0,
  };
  if (!has("name") && !has("code")) {
    plan.mappingIssues.push("Choose the column that holds the app name.");
    return plan;
  }

  // ── Read every row ──
  const parsed: ParsedRow[] = [];
  // Full names in Atlas or written out in this sheet, so "Quill, Henrietta" is seen to be one person.
  const fullNames = new Set(snap.people.flatMap((p) => [p.fullName, ...p.aliases]).map(nameKey));
  for (const cells of sheet.slice(map.headerRow + 1))
    for (const key of NAME_COLUMNS) for (const c of cols(key)) for (const t of [splitPeople(cells[c] ?? "")].flat()) if (typeof t === "object" && t.kind === "person" && t.name.includes(" ")) fullNames.add(nameKey(t.name));
  const isName = (n: string) => fullNames.has(nameKey(n));
  sheet.forEach((cells, i) => {
    if (i <= map.headerRow || cells.every((c) => !c.trim())) return;
    const get = (f: FieldKey) => cols(f).map((c) => (cells[c] ?? "").trim()).filter(Boolean).join("\n");
    const people: ParsedRow["people"] = {};
    for (const f of ROLE_FIELDS) if (has(f.key)) people[f.role] = splitPeople(get(f.key), isName);
    const backups: ParsedRow["backups"] = {};
    for (const x of SLOTS) if (x.backup && has(x.name)) backups[x.role] = splitPeople(get(x.name), isName);
    const stackCols = (["stack", "database", "hosting"] as const).filter(has);
    const stackCells = stackCols.flatMap((f) => cols(f).map((c) => (cells[c] ?? "").trim())).filter(Boolean);
    // A filled tech stack cell describes the whole stack. Otherwise only what was given is
    // replaced: a database cell alone must not wipe the app's runtime and frameworks.
    const stackScope: Category[] | "all" = get("stack")
      ? "all"
      : [...(get("database") ? (["database"] as const) : []), ...(get("hosting") ? (["hosting"] as const) : [])];
    parsed.push({
      row: i + 1,
      cells,
      get,
      people,
      backups,
      stackParts: stackCols.length && stackCells.length ? stackCells.flatMap(splitStack) : null,
      stackRaw: stackCells.join(" · "),
      stackScope,
    });
  });

  // ── Added fields ──
  // Which field each column fills. A column kept as a new field reuses one that already has its name.
  const fieldOf = new Map<number, Snapshot["fields"][number]>();
  const takenKeys = new Set(snap.fields.map((f) => f.key));
  const usedKeys = new Set<string>();
  map.added.forEach((choice, col) => {
    if (!choice || map.columns[col]) return;
    const label = (headers[col] ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    let field = snap.fields.find((f) => f.key === choice) ?? (choice === NEW_FIELD ? snap.fields.find((f) => lower(f.label) === lower(label)) : undefined);
    if (!field) {
      if (choice !== NEW_FIELD || !label) return;
      const cells = parsed.map((r) => r.cells[col] ?? "");
      if (cells.every((c) => !c.trim())) return;
      const key = makeKey(label, takenKeys);
      takenKeys.add(key);
      const guess = guessType(cells);
      const asked = given(decisions.types, String(col))?.replace(/^type:/, "") as FieldType | undefined;
      const type = asked && FIELD_TYPES.includes(asked) ? asked : guess.type;
      field = { key, label, type, options: type === "choice" ? [...new Map(cells.map((c) => c.replace(/\s+/g, " ").trim()).filter((c) => c && c.length <= 80).map((c) => [lower(c), c])).values()].slice(0, 60) : [] };
      if (guess.type === "choice" && type === "choice") field.options = guess.options;
      plan.newFields.push({ column: col, ...field });
    }
    if (usedKeys.has(field.key)) return;
    usedKeys.add(field.key);
    fieldOf.set(col, field);
  });
  const orderOf = new Map<number, DateOrder>();
  for (const [col, field] of fieldOf) {
    if (field.type !== "date") continue;
    const { order, sure, unclear } = dateOrder(parsed.map((r) => r.cells[col] ?? ""));
    const key = headerKey(headers[col] ?? "");
    const read = given(decisions.dates, key) as DateOrder | undefined;
    orderOf.set(col, read ?? order);
    if (unclear) plan.dateColumns.push({ key, label: field.label, example: unclear, mdy: inOrder(unclear, "mdy"), dmy: inOrder(unclear, "dmy"), order: read ?? order, sure: sure || !!read });
  }

  // ── People: who is who ──
  const personByKey = new Map<string, string>();
  for (const p of snap.people) for (const n of [p.fullName, ...p.aliases]) if (!personByKey.has(nameKey(n))) personByKey.set(nameKey(n), p.id);
  const personName = new Map(snap.people.map((p) => [p.id, p.fullName]));

  const seen = new Map<string, { text: string; rows: number[] }>();
  for (const r of parsed)
    for (const tokens of [...Object.values(r.people), ...Object.values(r.backups)])
      if (Array.isArray(tokens))
        for (const t of tokens)
          if (t.kind === "person") {
            const k = nameKey(t.name);
            if (!k || t.name.length > MAX_NAME) continue;
            const e = seen.get(k) ?? { text: t.name, rows: [] };
            if (!e.rows.includes(r.row)) e.rows.push(r.row);
            seen.set(k, e);
          }

  // An email beside a name settles who a slightly different spelling is.
  const emailOf = new Map<string, string>();
  for (const r of parsed)
    for (const x of SLOTS) {
      const names = (x.backup ? r.backups : r.people)[x.role];
      const mail = has(x.email) ? readEmail(r.get(x.email)) : null;
      if (mail && Array.isArray(names) && names.length === 1 && names[0]!.kind === "person") emailOf.set(nameKey(names[0]!.name), mail);
    }

  const unknown = [...seen.keys()].filter((k) => !personByKey.has(k));
  const resolved = new Map<string, PersonRef>();
  for (const k of seen.keys()) if (personByKey.has(k)) resolved.set(k, { id: personByKey.get(k)! });
  const merges: [string, string][] = [];
  const likePeople = alikeFinder(snap.people.flatMap((p) => [p.fullName, ...p.aliases].map((n) => ({ key: nameKey(n), item: p }))));
  const likeInFile = alikeFinder(unknown.map((k) => ({ key: k, item: k })));
  for (const k of unknown) {
    const e = seen.get(k)!;
    const existing = [...new Set(likePeople(k))].slice(0, 8);
    const sure = existing.find((p) => p.email && p.email.toLowerCase() === emailOf.get(k));
    if (sure) {
      resolved.set(k, { id: sure.id });
      plan.personAliases.push({ personId: sure.id, alias: e.text });
      continue;
    }
    // Another spelling in this same file; the one used in more rows is taken as the real one.
    const inFile = likeInFile(k).filter((o) => o !== k && (seen.get(o)!.rows.length > e.rows.length || (seen.get(o)!.rows.length === e.rows.length && (seen.get(o)!.rows[0]! < e.rows[0]! || (seen.get(o)!.rows[0] === e.rows[0] && o < k)))));
    const options = [
      ...existing.map((p) => ({ value: `same:${p.id}`, label: `Same person as ${p.fullName}` })),
      ...inFile.map((o) => ({ value: `file:${o}`, label: `Same person as ${seen.get(o)!.text} (also in this file)` })),
      { value: "new", label: "A different person" },
    ];
    const said = given(decisions.people, k);
    const answer = said && options.some((o) => o.value === said) ? said : null;
    if (options.length > 1) plan.peopleQuestions.push({ key: k, text: e.text, rows: e.rows, options, answer });
    if (answer?.startsWith("same:")) {
      resolved.set(k, { id: answer.slice(5) });
      plan.personAliases.push({ personId: answer.slice(5), alias: e.text });
    } else if (answer?.startsWith("file:")) merges.push([k, answer.slice(5)]);
    else resolved.set(k, { newKey: k });
  }
  // A spelling merged into another one in the file follows wherever that one went,
  // through any chain of merges (C → B → A).
  const mergeInto = new Map(merges);
  const finalKey = (k: string) => {
    const path = new Set<string>();
    let t = k;
    while (mergeInto.has(t) && !path.has(t)) {
      path.add(t);
      t = mergeInto.get(t)!;
    }
    return mergeInto.has(t) ? k : t; // a loop: keep the name as its own person
  };
  for (const [k] of merges) {
    const end = finalKey(k);
    const target = end === k ? { newKey: k } : (resolved.get(end) ?? { newKey: end });
    resolved.set(k, target);
    if ("id" in target) plan.personAliases.push({ personId: target.id, alias: seen.get(k)!.text });
    else plan.newPersonAliases.push({ newKey: target.newKey, alias: seen.get(k)!.text });
  }
  const holderName = (x: Held) => (x.personId ? (personName.get(x.personId) ?? "?") : `open position: ${x.positionTitle}`);
  const newPeople = new Map<string, string>();
  for (const [k, ref] of resolved) if ("newKey" in ref && ref.newKey === k) newPeople.set(k, seen.get(k)!.text);
  plan.newPeople = [...newPeople].map(([key, fullName]) => ({ key, fullName }));
  plan.blocking = plan.peopleQuestions.filter((q) => q.answer === null).length;

  // ── Technology ──
  const techByKey = new Map<string, string>();
  for (const t of snap.techs) for (const n of [t.name, ...t.aliases]) if (!techByKey.has(techKey(n))) techByKey.set(techKey(n), t.id);
  const techName = new Map(snap.techs.map((t) => [t.id, t.name]));
  const techCategory = new Map(snap.techs.map((t) => [t.id, t.category]));
  const techSeen = new Map<string, { text: string; apps: Set<string> }>();
  for (const r of parsed)
    for (const part of r.stackParts ?? []) {
      const k = techKey(part);
      if (!k || techByKey.has(k)) continue;
      const e = techSeen.get(k) ?? { text: part, apps: new Set<string>() };
      e.apps.add(parseAppName(r.get("name")).name || r.get("code"));
      techSeen.set(k, e);
    }
  const techRef = new Map<string, TechRef | null>();
  for (const [k, e] of techSeen) {
    const answer = given(decisions.tech, k) ?? (looksLikeTech(e.text) ? `new:${guessCategory(e.text)}` : "skip");
    if (answer.startsWith("alias:") && techName.has(answer.slice(6))) {
      techRef.set(k, { id: answer.slice(6) });
      plan.techAliases.push({ techId: answer.slice(6), alias: e.text });
    } else if (answer.startsWith("new:") && CATEGORIES.includes(answer.slice(4) as Category)) {
      techRef.set(k, { newKey: k });
      plan.newTech.push({ key: k, name: e.text, category: answer.slice(4) as Category });
    } else techRef.set(k, null);
    plan.techQuestions.push({ key: k, text: e.text, apps: [...e.apps], answer: answer.startsWith("alias:") || answer.startsWith("new:") ? answer : "skip", suggestion: guessCategory(e.text) });
  }
  const techFor = (part: string): TechRef | null => {
    const k = techKey(part);
    const id = techByKey.get(k);
    return id ? { id } : (techRef.get(k) ?? null);
  };
  const techLabel = (ref: TechRef) => ("id" in ref ? techName.get(ref.id)! : plan.newTech.find((t) => t.key === ref.newKey)!.name);

  // ── Apps ──
  const byCode = new Map(snap.apps.map((a) => [lower(a.code), a]));
  const byCatalog = new Map(snap.apps.flatMap((a) => (a.catalogId ? [[lower(a.catalogId), a] as const] : [])));
  const byName = new Map<string, Snapshot["apps"][number]>();
  for (const a of snap.apps) if (!byName.has(lower(a.name))) byName.set(lower(a.name), a);
  const areaById = new Map(snap.areas.map((a) => [a.id, a]));
  const areaByText = new Map<string, string>();
  for (const a of snap.areas) {
    areaByText.set(lower(a.name), a.id);
    areaByText.set(lower(a.code), a.id);
  }
  const takenCodes = new Set(snap.apps.map((a) => lower(a.code)));
  const claimed = new Map<string, number>(); // app (id or new code) → row that claimed it
  const matched = new Set<string>();
  const label = (ref: PersonRef) => ("id" in ref ? personName.get(ref.id)! : newPeople.get(ref.newKey) ?? seen.get(ref.newKey)?.text ?? ref.newKey);

  // ── Which app each row is ──
  const learned = snap.learned ?? { apps: {}, areas: {} };
  const byId = new Map(snap.apps.map((a) => [a.id, a]));
  const rowName = (r: ParsedRow) => parseAppName(r.get("name").split("\n")[0] ?? "");
  const rowCode = (r: ParsedRow) => r.get("code").split("\n")[0]!.trim() || rowName(r).code || "";
  const rowCatalog = (r: ParsedRow) => {
    const id = r.get("catalog").split("\n")[0]!.trim();
    return isNone(id) || NOT_NAMED.test(id) || /^(tbd|pending|new|none|[-?.0]+)$/i.test(id) ? "" : id.slice(0, MAX_CATALOG);
  };
  const rowKey = (r: ParsedRow) => lower(rowName(r).name || rowCode(r)).slice(0, 150);
  /** `kept`: found by another spelling, so the app keeps its own name and code. */
  const find = (r: ParsedRow): { app: Snapshot["apps"][number] | null; kept: boolean } => {
    const key = rowKey(r);
    const code = rowCode(r);
    const name = rowName(r).name;
    const said = given(decisions.apps, key);
    const same = said?.startsWith("same:") ? byId.get(said.slice(5)) : undefined;
    if (same) return { app: same, kept: true };
    const listed = rowCatalog(r) && byCatalog.get(lower(rowCatalog(r)));
    if (listed) return { app: listed, kept: false };
    const exact = (code && byCode.get(lower(code))) || (name && (byName.get(lower(name)) ?? byName.get(lower(name.slice(0, MAX_NAME).trim())))) || null;
    if (exact) return { app: exact, kept: false };
    const before = said ? undefined : byId.get(given(learned.apps, key) ?? "");
    return before ? { app: before, kept: true } : { app: null, kept: false };
  };

  // Rows about the same app that say different things: one of them counts, and the person picks which.
  const groups = new Map<string, ParsedRow[]>();
  for (const r of parsed) {
    if (given(decisions.apps, rowKey(r)) === "skip" || !rowKey(r)) continue;
    const at = find(r).app?.id ?? `new:${rowKey(r)}`;
    groups.set(at, [...(groups.get(at) ?? []), r]);
  }
  const used = headers.map((_, i) => i).filter((i) => map.columns[i] || fieldOf.has(i));
  const chosenRow = new Set<number>();
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const say = (r: ParsedRow, i: number) => (r.cells[i] ?? "").replace(/\s+/g, " ").trim();
    const differ = used.filter((i) => map.columns[i] !== "name" && map.columns[i] !== "code" && new Set(list.map((r) => lower(say(r, i)))).size > 1);
    if (!differ.length) continue;
    const key = rowKey(list[0]!);
    const picked = Number(given(decisions.rows, key)?.replace(/^row:/, ""));
    const answer = list.some((r) => r.row === picked) ? picked : null;
    if (answer) chosenRow.add(answer);
    plan.rowQuestions.push({ key, name: find(list[0]!).app?.name ?? rowName(list[0]!).name, answer, rows: list.map((r) => ({ row: r.row, says: differ.map((i) => `${headers[i]?.trim() || `Column ${i + 1}`}: ${say(r, i).slice(0, 80) || "blank"}`).join(", ") })) });
  }
  const newNames: { name: string; row: number }[] = [];
  /** What can only be settled once every row is read. */
  const later: (() => void)[] = [];
  const parentAt = new Map<string, string>();
  const idOf = new Map<RowPlan, string>();
  const reach = new Map<string, string>();

  for (const r of [...parsed].sort((a, b) => Number(chosenRow.has(b.row)) - Number(chosenRow.has(a.row)))) {
    const issues: string[] = [];
    const changes: string[] = [];
    const leftOut: string[] = [];
    const key = rowKey(r);
    const { app, kept } = find(r);
    const said = given(decisions.apps, key);
    const choice: RowPlan["choice"] = said === "new" || said === "skip" || (said?.startsWith("same:") && app) ? (said as RowPlan["choice"]) : null;
    const row = { row: r.row, key, choice, alike: [] as RowPlan["alike"], leftOut, blanks: [] as string[], kept: [] as string[], replaces: 0, assumed: [] as string[] };
    if (choice === "skip") {
      plan.rows.push({ ...row, status: "skipped", code: rowCode(r), name: rowName(r).name, changes, issues: ["Left out, as you chose."] });
      continue;
    }
    if (choice !== "new" && isSummaryRow(rowName(r).name) && (!app || app.archived)) {
      plan.rows.push({ ...row, status: "skipped", code: "", name: rowName(r).name, changes, issues: ["This looks like a total or a group and not an application, so it is left out."] });
      continue;
    }
    const fromName = parseAppName(r.get("name").split("\n")[0] ?? "");
    let code = kept ? app!.code : rowCode(r);
    let name = kept ? app!.name : fromName.name;
    const short = name.slice(0, MAX_NAME).trim();
    if (kept && lower(fromName.name) !== lower(app!.name)) issues.push(`“${(fromName.name || rowCode(r)).slice(0, 60)}” in the sheet is ${app!.name}.`);
    // The same limits as the form for adding an app, so that everything imported can be edited afterwards.
    if (name !== short && app?.name !== name) {
      issues.push(`The name is longer than ${MAX_NAME} characters, so the end was cut off.`);
      name = short;
    }
    if (code && lower(code) !== lower(app?.code ?? "") && (code.length > MAX_CODE || lower(code) === "new" || /^\.+$/.test(code))) {
      issues.push(`“${code.slice(0, 40)}” can't be a code in Atlas (${MAX_CODE} characters at most, and not “new”), so ${app ? `this app keeps ${app.code}` : "Atlas made one up"}.`);
      code = app?.code ?? makeCode(name, (c) => takenCodes.has(lower(c)));
    }
    if (!name && !app) {
      plan.rows.push({ ...row, status: "skipped", code, name: "", changes, issues: ["No app name, so this row is skipped."] });
      continue;
    }
    if (!code && !app && claimed.has(`name:${lower(name)}`)) {
      plan.rows.push({ ...row, status: "skipped", code: "", name, changes, issues: [`Same app as row ${claimed.get(`name:${lower(name)}`)}, so this row is skipped.`] });
      continue;
    }
    if (!code) {
      if (app) code = app.code;
      else {
        code = makeCode(name, (c) => takenCodes.has(lower(c)));
        issues.push(`No app code in the sheet, so Atlas made one up: ${code}. Add a code column or write it in brackets after the name, e.g. “${name} (${code})”.`);
      }
    }
    // The same app twice in the file: by Atlas id, by new code, or by name when it has no code.
    const keys = app ? [app.id] : [`code:${lower(code)}`, `name:${lower(name)}`, ...(rowCatalog(r) ? [`catalog:${lower(rowCatalog(r))}`] : [])];
    const dup = keys.find((k) => claimed.has(k));
    if (dup) {
      plan.rows.push({ ...row, status: "skipped", code, name: name || app!.name, changes, issues: [`Same app as row ${claimed.get(dup)}, so this row is skipped.`] });
      continue;
    }
    // An existing app taking a new code must not take one another row already uses.
    if (app && lower(code) !== lower(app.code)) {
      const holder = claimed.get(`code:${lower(code)}`);
      if (holder !== undefined || takenCodes.has(lower(code))) {
        issues.push(`Code ${code} is already used${holder !== undefined ? ` by row ${holder}` : ""}, so this app keeps ${app.code}.`);
        code = app.code;
      } else keys.push(`code:${lower(code)}`);
    }
    for (const k of keys) claimed.set(k, r.row);
    takenCodes.add(lower(code));
    if (app) matched.add(app.id);
    else {
      row.alike = snap.apps
        .filter((a) => !a.archived && (appsAlike(name, a.name) || lower(name) === lower(a.code)))
        .sort((a, b) => distance(lower(name), lower(a.name), 30) - distance(lower(name), lower(b.name), 30))
        .slice(0, 5)
        .map((a) => ({ id: a.id, name: a.name }));
      const twin = newNames.find((n) => appsAlike(name, n.name));
      if (twin && !choice) issues.push(`This looks like “${twin.name}” in row ${twin.row}. If they are one application, leave one of them out.`);
      newNames.push({ name, row: r.row });
    }

    const write: AppWrite = { appId: app?.id ?? null, code, name: name || app!.name, roles: {}, keepOthers: decisions.removals !== "remove", exact: [], links: {}, facts: {}, restore: false };
    const keep = write.keepOthers;
    if (app) {
      if (app.code !== code) changes.push(`Code: ${app.code} → ${code}`);
      if (name && app.name !== name) changes.push(`Name: ${app.name} → ${name}`);
      if (app.archived) {
        write.restore = true;
        changes.push("Restored: it was archived in Atlas");
      }
    }

    // "Only fill in what Atlas doesn't have": what is there already stays, and the review says what was left.
    const fill = given(decisions.keeps, key) === "keep" || (decisions.overwrite === "keep" && given(decisions.keeps, key) !== "file");
    /** Whether the row's value goes in, given that Atlas has another one. */
    const replace = (label: string) => {
      row.replaces++;
      if (fill) row.kept.push(label);
      return !fill;
    };
    const blank = (label: string, now: string | null | undefined) => {
      if (now) row.blanks.push(`${label} (${now.length > 60 ? `${now.slice(0, 60)}…` : now})`);
    };

    let description = r.get("description");
    if (app && has("description") && !description) blank("Description", app.description);
    if (description && description !== app?.description && !(app?.description && !replace("Description"))) {
      if (description.length > MAX_DESCRIPTION && app?.description !== description) {
        issues.push(`The description is longer than ${MAX_DESCRIPTION.toLocaleString("en-US")} characters, so the end was cut off.`);
        description = description.slice(0, MAX_DESCRIPTION).trim();
      }
      write.description = description;
      if (app && app.description !== description) changes.push(app.description ? `Description: “${app.description}” → “${description}”` : `Description: “${description}”`);
    }

    if (has("area")) {
      const text = r.get("area").split("\n")[0]!.trim();
      if (text && !isNone(text)) {
        const ak = lower(text).slice(0, 150);
        const near = areaByText.has(ak) ? [] : snap.areas.filter((a) => areasAlike(text, a.name));
        const saidArea = given(decisions.areas, ak) ?? (areaById.has(given(learned.areas, ak) ?? "") ? `same:${learned.areas[ak]}` : undefined);
        const areaAnswer = saidArea === "new" || (saidArea?.startsWith("same:") && areaById.has(saidArea.slice(5))) ? saidArea : null;
        if (near.length && !plan.areaQuestions.some((q) => q.key === ak))
          plan.areaQuestions.push({ key: ak, text, answer: areaAnswer, options: [...near.slice(0, 5).map((a) => ({ value: `same:${a.id}`, label: `Same as ${a.name}` })), { value: "new", label: "A new one" }] });
        const id = areaByText.get(lower(text)) ?? (areaAnswer?.startsWith("same:") ? areaAnswer.slice(5) : undefined);
        const now = app && areaById.get(app.areaId);
        if (now && now.id !== id && lower(now.name) !== "unassigned" && !replace("Business area")) {
          // stays where it is
        } else if (id) {
          write.area = { id };
          if (app && app.areaId !== id) changes.push(`Business area: ${areaById.get(app.areaId)?.name ?? "?"} → ${areaById.get(id)!.name}`);
        } else {
          const existingNew = plan.newAreas.find((a) => lower(a) === lower(text));
          if (!existingNew) plan.newAreas.push(text);
          write.area = { newName: existingNew ?? text };
          if (app) changes.push(`Business area: ${areaById.get(app.areaId)?.name ?? "?"} → ${text} (new)`);
        }
      }
    }
    if (!app && !write.area) issues.push("No business area, so it goes under “Unassigned”.");

    if (has("catalog")) {
      const id = rowCatalog(r);
      const holder = id ? byCatalog.get(lower(id)) : undefined;
      if (!id) blank("Catalog ID", app?.catalogId);
      else if (holder && holder.id !== app?.id) issues.push(`Catalog ID ${id} belongs to ${holder.name}, so it was not saved here.`);
      else if (id !== app?.catalogId && claimed.has(`catalog:${lower(id)}`) && claimed.get(`catalog:${lower(id)}`) !== r.row) issues.push(`Catalog ID ${id} is also on row ${claimed.get(`catalog:${lower(id)}`)}, so it was not saved here.`);
      else if (id !== app?.catalogId && !(app?.catalogId && !replace("Catalog ID"))) {
        write.catalogId = id;
        claimed.set(`catalog:${lower(id)}`, r.row);
        changes.push(`Catalog ID: ${app?.catalogId ? `${app.catalogId} → ` : ""}${id}`);
      }
    }

    if (has("tier")) {
      const raw = r.get("tier");
      const tier = parseTier(raw);
      if (!raw && app) blank("Tier", app.tier === null ? null : String(app.tier));
      if (tier === "invalid") issues.push(`Tier “${raw}” isn't 1 to 5, so it was not saved${app?.tier ? ` and tier ${app.tier} stays` : ""}.`);
      else if (tier === null) {
        if (!app || app.tier === null) issues.push("No tier.");
      } else if (!app || app.tier === null || app.tier === tier || replace("Tier")) {
        write.tier = tier;
        if (!/\d|\b[iv]+\b/i.test(raw)) issues.push(`Tier “${raw}” was read as tier ${tier}.`);
        if (app && app.tier !== tier) changes.push(`Tier: ${app.tier ?? "not set"} → ${tier}`);
        if (!app && tier !== null) changes.push(`Tier: ${tier}`);
      }
    }

    if (has("lifecycle")) {
      const raw = r.get("lifecycle");
      const lc = parseLifecycle(raw);
      if (lc === "invalid") issues.push(`Lifecycle “${raw}” isn't one Atlas knows (planned, active, maintenance, retiring, retired), so it was not saved.`);
      else if (lc && (!app || app.lifecycle === lc || replace("Lifecycle"))) {
        write.lifecycle = lc;
        if (app && app.lifecycle !== lc) changes.push(`Lifecycle: ${LIFECYCLE_LABEL[app.lifecycle]} → ${LIFECYCLE_LABEL[lc]}${readAs(raw, LIFECYCLE_LABEL[lc])}`);
        if (!app) changes.push(`Lifecycle: ${LIFECYCLE_LABEL[lc]}${readAs(raw, LIFECYCLE_LABEL[lc])}`);
      }
    }
    if (has("sourcing")) {
      const raw = r.get("sourcing");
      const by = parseSourcing(raw);
      if (by === "invalid") issues.push(`Built by “${raw.slice(0, 60)}” isn't in-house, vendor or SaaS, so it was not saved.`);
      else if (by && (!app || !app.sourcing || app.sourcing === by || replace("Built by"))) {
        write.sourcing = by;
        if (app?.sourcing !== by) changes.push(`Built by: ${app?.sourcing ? `${SOURCING_LABEL[app.sourcing]} → ` : ""}${SOURCING_LABEL[by]}${readAs(raw, SOURCING_LABEL[by])}`);
      }
    }
    if (!app) {
      if (!write.lifecycle) row.assumed.push("Active");
      if (!write.sourcing) row.assumed.push("Built in-house");
    }

    // People, role by role. A blank cell leaves the role alone; NA empties it.
    for (const f of ROLE_FIELDS) {
      const tokens = r.people[f.role];
      const vague = has(f.key) ? r.get(f.key).split(/[;,/\n]+/).map((x) => x.trim()).filter((x) => NOT_NAMED.test(x)) : [];
      if (vague.length) issues.push(`${ROLE_LABEL[f.role]}: “${vague[0]}” isn't a person, so it was left out.`);
      if (app && has(f.key) && !r.get(f.key)) blank(ROLE_LABEL[f.role], app.assignments.filter((x) => x.role === f.role).map((x) => (x.personId ? (personName.get(x.personId) ?? "?") : `open position: ${x.positionTitle}`)).join(", "));
      const second = SLOTS.find((x) => x.backup && x.role === f.role);
      const spare = r.backups[f.role];
      if (app && second && has(second.name) && !r.get(second.name)) {
        const { backups } = pairOf(app, f.role);
        blank(FIELD[second.name].label, backups.map(holderName).join(", "));
      }
      const empty = (t: typeof tokens) => t === undefined || (Array.isArray(t) && t.length === 0);
      if (empty(tokens) && empty(spare)) continue;
      const list: Assignee[] = [];
      const read = (from: typeof tokens): Assignee[] => {
        const list: Assignee[] = [];
        if (!Array.isArray(from)) return list;
        const seenIds = new Set<string>();
        for (const t of from) {
          if (t.kind === "open") {
            list.push({ open: t.title ?? DEFAULT_TITLE[f.role], primary: t.primary });
            plan.counts.openPositions++;
            continue;
          }
          const ref = resolved.get(nameKey(t.name));
          if (!ref) {
            issues.push(`${ROLE_LABEL[f.role]}: “${t.name.slice(0, 60)}${t.name.length > 60 ? "…" : ""}” doesn't look like a name, so it was left out.`);
            continue;
          }
          const id = "id" in ref ? ref.id : `new:${ref.newKey}`;
          if (seenIds.has(id)) continue;
          seenIds.add(id);
          list.push({ person: ref, primary: t.primary });
        }
        return list;
      };
      // A role with one main person and a backup: each column fills its own place and leaves the other alone.
      const placed = second && (TAKES_OVER.includes(f.role) || has(second.name));
      if (placed) {
        const now = pairOf(app, f.role);
        const same = (x: Assignee, y: Held | null) => !!y && ("person" in x ? "id" in x.person && x.person.id === y.personId : !y.personId && lower(x.open) === lower(y.positionTitle ?? ""));
        const alike = (x: Assignee, y: Assignee) => JSON.stringify("person" in x ? x.person : lower(x.open)) === JSON.stringify("person" in y ? y.person : lower(y.open));
        const held = (y: Held): Assignee => (y.personId ? { person: { id: y.personId }, primary: false } : { open: y.positionTitle ?? "", primary: false });
        const cell = read(tokens);
        const first = cell.find((x) => x.primary) ?? cell[0];
        const others = [...cell.filter((x) => x !== first), ...read(spare)];
        let main: Assignee | null = now.main && held(now.main);
        if (first && !(now.main?.personId && !same(first, now.main) && !replace(ROLE_LABEL[f.role]))) main = first;
        else if (!first && tokens === "none" && now.main) {
          leftOut.push(`${holderName(now.main)} (${ROLE_LABEL[f.role].toLowerCase()})`);
          if (!keep) main = null;
        }
        let behind = now.backups.map(held);
        // The same person can be in the main cell and in the backup column.
        const wanted = others.filter((x, i) => (!first || !alike(x, first)) && ("open" in x || others.findIndex((y) => alike(x, y)) === i));
        if (others.length && !wanted.length && first && !empty(spare)) issues.push(`${ROLE_LABEL[f.role]}: the backup is the same person, so no backup was recorded.`);
        if (wanted.length && !(now.backups.some((b) => b.personId) && !wanted.some((x) => now.backups.some((b) => same(x, b))) && !replace(FIELD[second.name].label))) behind = wanted;
        else if (!wanted.length && spare === "none" && now.backups.length) {
          leftOut.push(...now.backups.map((b) => `${holderName(b)} (${FIELD[second.name].label.toLowerCase()})`));
          if (!keep) behind = [];
        }
        behind = behind.filter((x) => !main || !alike(x, main));
        list.push(...(main ? [main] : []), ...behind);
        // With one person there is nobody to tell apart, so nothing is marked and an unchanged sheet changes nothing.
        list.forEach((x, i) => (x.primary = i === 0 && !!main && (list.length > 1 || !!(now.main?.isPrimary && same(x, now.main)))));
        write.exact.push(f.role);
      } else list.push(...read(tokens));
      const holds = !placed && app && ONE_PERSON.includes(f.role) ? app.assignments.filter((x) => x.role === f.role && x.personId) : [];
      if (holds.length && list.length && !list.some((x) => "person" in x && "id" in x.person && holds.some((h) => h.personId === (x.person as { id: string }).id)) && !replace(ROLE_LABEL[f.role])) continue;
      // Who has the role now and isn't named in the row.
      const replaced = placed || (ONE_PERSON.includes(f.role) && list.length > 0);
      if (replaced && !placed) write.exact.push(f.role);
      if (app && !replaced) {
        const named = new Set(list.flatMap((x) => ("person" in x && "id" in x.person ? [x.person.id] : [])));
        const opens = list.flatMap((x) => ("open" in x ? [lower(x.open)] : []));
        for (const x of app.assignments.filter((y) => y.role === f.role)) {
          if (x.personId) {
            if (named.has(x.personId)) continue;
            leftOut.push(`${personName.get(x.personId) ?? "?"} (${ROLE_LABEL[f.role].toLowerCase()})`);
            if (keep) list.push({ person: { id: x.personId }, primary: false });
          } else if (x.positionTitle !== null && x.positionOpen) {
            const at = opens.indexOf(lower(x.positionTitle));
            if (at !== -1) {
              opens.splice(at, 1);
              continue;
            }
            leftOut.push(`open position: ${x.positionTitle} (${ROLE_LABEL[f.role].toLowerCase()})`);
            if (keep) list.push({ open: x.positionTitle, primary: false });
          }
        }
      }
      if (list.length && !placed) {
        // No * in the cell says nothing about who leads: whoever does now stays, if still on the list.
        if (!list.some((x) => x.primary)) {
          const lead = app?.assignments.find((x) => x.role === f.role && x.isPrimary);
          const still = lead && list.find((x) => ("person" in x ? "id" in x.person && x.person.id === lead.personId : !lead.personId && lower(x.open) === lower(lead.positionTitle ?? "")));
          if (still) still.primary = true;
          else if (f.role === "business_owner" && list.length) list[0]!.primary = true;
        }
      }
      write.roles[f.role] = list;
      if (app) {
        const before = app.assignments.filter((x) => x.role === f.role);
        const beforePeople = new Set(before.flatMap((x) => (x.personId ? [x.personId] : [])));
        const beforeOpen = before.flatMap((x) => (x.positionTitle !== null && x.positionOpen && !x.personId ? [lower(x.positionTitle)] : []));
        const afterPeople = list.flatMap((x) => ("person" in x && "id" in x.person ? [x.person.id] : []));
        const added = list.flatMap((x) => ("person" in x ? ("id" in x.person && beforePeople.has(x.person.id) ? [] : [label(x.person)]) : []));
        const removed = [...beforePeople].filter((id) => !afterPeople.includes(id)).map((id) => personName.get(id) ?? "?");
        // Open positions match by title, one for one.
        const left = [...beforeOpen];
        const openAdded: string[] = [];
        for (const x of list) {
          if (!("open" in x)) continue;
          const at = left.indexOf(lower(x.open));
          if (at === -1) openAdded.push(x.open);
          else left.splice(at, 1);
        }
        const parts = [
          ...added.map((n) => `+ ${n}`),
          ...openAdded.map((t) => `+ open position (${t})`),
          ...removed.map((n) => `− ${n}`),
          ...left.map((t) => `− open position (${t})`),
        ];
        const who = (x: Assignee) => ("person" in x ? label(x.person) : `open position (${x.open})`);
        const leads = list.filter((x) => x.primary).map(who).sort();
        const ledBy = before.filter((x) => x.isPrimary).map((x) => (x.personId ? (personName.get(x.personId) ?? "?") : `open position (${x.positionTitle ?? ""})`)).sort();
        if (before.length && leads.length && leads.join("\n").toLowerCase() !== ledBy.join("\n").toLowerCase()) parts.push(`${f.role === "developer" ? "lead" : "main person"}: ${leads.join(", ")}`);
        if (parts.length) changes.push(`${ROLE_LABEL[f.role]}: ${parts.join(", ")}`);
      } else if (list.length) {
        const mark = (x: Assignee) => (x.primary && list.length > 1 ? (f.role === "developer" ? " (lead)" : " (main)") : "");
        changes.push(`${ROLE_LABEL[f.role]}: ${list.map((x) => ("person" in x ? label(x.person) : `open position (${x.open})`) + mark(x)).join(", ")}`);
      }
    }

    // How to reach them: only for people who have none yet, so nothing somebody typed is lost.
    for (const x of SLOTS)
      for (const field of ["email", "phone"] as const) {
        const raw = has(x[field]) ? r.get(x[field]).split("\n")[0]!.trim() : "";
        if (!raw || isNone(raw)) continue;
        const what = FIELD[x[field]].label;
        const value = field === "email" ? readEmail(raw) : readPhone(raw);
        if (!value) {
          issues.push(`${what}: “${raw.slice(0, 60)}” doesn't look like ${field === "email" ? "an email address" : "a phone number"}, so it was not saved.`);
          continue;
        }
        const names = (x.backup ? r.backups : r.people)[x.role];
        const named = Array.isArray(names) ? names.filter((t) => t.kind === "person") : [];
        const ref = named.length === 1 ? resolved.get(nameKey(named[0]!.name)) : undefined;
        if (!ref) {
          issues.push(`${what}: the row names ${named.length > 1 ? "more than one person" : "nobody"} for it, so it was not saved.`);
          continue;
        }
        const who = label(ref);
        const at = "id" in ref ? ref.id : `new:${ref.newKey}`;
        const has_ = "id" in ref ? snap.people.find((p) => p.id === ref.id)?.[field] : null;
        const now = has_ ?? reach.get(`${field} ${at}`);
        if (now) {
          if (lower(now) !== lower(value) && !(field === "phone" && now.replace(/\D/g, "") === value.replace(/\D/g, ""))) issues.push(`${what}: ${who} already has ${now}, so ${value} was not saved.`);
          continue;
        }
        if (field === "email") {
          const owner = snap.people.find((p) => p.email?.toLowerCase() === value)?.fullName ?? reach.get(`owner ${value}`);
          if (owner) {
            issues.push(`${what}: ${value} already belongs to ${owner}, so it was not saved for ${who}.`);
            continue;
          }
          reach.set(`owner ${value}`, who);
        }
        reach.set(`${field} ${at}`, value);
        plan.reach.push({ person: ref, field, value });
        changes.push(`${field === "email" ? "Email" : "Phone"} of ${who}: ${value}`);
      }

    // Technology: every stack, database and hosting cell together.
    if (r.stackParts) {
      const techs: TechRef[] = [];
      const keys = new Set<string>();
      for (const part of r.stackParts) {
        const ref = techFor(part);
        if (!ref) continue;
        const k = "id" in ref ? ref.id : `new:${ref.newKey}`;
        if (keys.has(k)) continue;
        keys.add(k);
        techs.push(ref);
      }
      const scope = r.stackScope;
      if (app) {
        const inScope = (id: string) => scope === "all" || scope.includes(techCategory.get(id) as Category);
        // Another version of the same thing takes its place: .NET 10 in the sheet replaces .NET 8.
        const families = new Set(techs.map((t) => lower(familyAndVersion(techLabel(t)).family)));
        for (const id of app.stack) {
          const n = techName.get(id) ?? "?";
          if (!inScope(id) || keys.has(id) || families.has(lower(familyAndVersion(n).family))) continue;
          leftOut.push(n);
          if (keep) techs.push({ id });
        }
      }
      write.stack = { techs, raw: scope === "all" ? r.stackRaw : null, scope };
      const skipped = r.stackParts.filter((p) => !techFor(p));
      if (skipped.length) issues.push(`Not recognized, kept as text only: ${skipped.join(", ")}.`);
      if (app) {
        const inScope = (id: string) => scope === "all" || scope.includes(techCategory.get(id) as Category);
        const before = new Set(app.stack);
        const after = new Set(techs.flatMap((t) => ("id" in t ? [t.id] : [])));
        const parts = [
          ...techs.filter((t) => !("id" in t) || !before.has(t.id)).map((t) => `+ ${techLabel(t)}`),
          ...[...before].filter((id) => inScope(id) && !after.has(id)).map((id) => `− ${techName.get(id) ?? "?"}`),
        ];
        if (parts.length) changes.push(`Stack: ${parts.join(", ")}`);
      } else if (techs.length) changes.push(`Stack: ${techs.map(techLabel).join(", ")}`);
    }

    for (const l of LINK_FIELDS) {
      if (!has(l.field)) continue;
      const raw = r.get(l.field).split("\n")[0]!.trim();
      if (!raw || isNone(raw)) continue;
      // A github.com address is stored as "org/repo", the way the Edit links form stores it.
      const ref = l.kind === "repository" ? (repoRef(raw) ?? raw) : raw;
      const current = app ? app.links.filter((x) => x.kind === l.kind).map((x) => x.ref) : [];
      // The same repository written another way is no change: a URL, or a bare name already linked with its org.
      const known = current.find(
        (c) => c === ref || (l.kind === "repository" && (repoRef(c) === ref || (!ref.includes("/") && c.toLowerCase().endsWith(`/${ref.toLowerCase()}`)))),
      );
      if (!known && current.length && !replace(l.label)) continue;
      write.links[l.kind] = known ?? ref;
      if (!known) changes.push(`${l.label}: ${current.length ? `${current.join(", ")} → ` : ""}${ref}`);
    }

    // Added fields. A blank cell leaves the answer alone.
    for (const [col, field] of fieldOf) {
      const cell = r.cells[col] ?? "";
      const was = app?.facts[field.key];
      const got = parseValue(field.type, field.options, field.type === "date" ? inOrder(cell, orderOf.get(col)!) : cell);
      if (got.error !== undefined) {
        issues.push(`${field.label}: ${got.error}, so it was not saved${was ? ` and “${was.slice(0, 60)}” stays` : ""}.`);
        const refused = plan.refused.find((x) => x.label === field.label) ?? { label: field.label, isNew: plan.newFields.some((f) => f.key === field.key), values: [] };
        if (!plan.refused.includes(refused)) plan.refused.push(refused);
        if (!refused.values.includes(cell.trim().slice(0, 60))) refused.values.push(cell.trim().slice(0, 60));
        continue;
      }
      if (got.value === null) {
        blank(field.label, was);
        continue;
      }
      if (was && was !== got.value && !replace(field.label)) continue;
      let value = got.value;
      if (got.newOption) {
        const already = plan.newOptions.find((o) => o.key === field.key && lower(o.option) === lower(got.newOption!));
        if (already) value = already.option;
        else plan.newOptions.push({ key: field.key, option: got.newOption });
      }
      write.facts[field.key] = value;
      const short = (s: string) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);
      if (was !== value) changes.push(`${field.label}: ${was ? `${short(was)}${app!.typed?.includes(field.key) ? " (typed by hand in Atlas)" : ""} → ` : ""}${short(value)}`);
    }

    const status: RowPlan["status"] = !app ? "new" : changes.length ? "update" : "same";
    const done: RowPlan = { ...row, status, code, name: write.name, changes, issues, write };
    plan.rows.push(done);
    if (app) idOf.set(done, app.id);
    if (row.alike.length && !choice) plan.blocking++;

    const partOf = has("parent") ? r.get("parent").split("\n")[0]!.trim() : "";
    if (app && has("parent") && !partOf) blank("Part of", app.parentId ? byId.get(app.parentId)?.name : null);
    if (partOf && !isNone(partOf))
      later.push(() => {
        const text = lower(partOf);
        const plain = parseAppName(partOf);
        const known = byCatalog.get(text) ?? byCode.get(text) ?? byName.get(text) ?? byName.get(lower(plain.name)) ?? byId.get(given(learned.apps, text) ?? "");
        const other = known ? undefined : plan.rows.find((o) => o.write && [o.code, o.name, o.write.catalogId ?? ""].some((x) => x && [text, lower(plain.name)].includes(lower(x))));
        const parent: AppWrite["parent"] | null = known ? { id: known.id } : other ? (idOf.has(other) ? { id: idOf.get(other)! } : { code: other.code }) : null;
        const its = known?.name ?? other?.name;
        if (!parent) return void issues.push(`Part of “${partOf.slice(0, 60)}”, which isn't in Atlas or in this file, so it was not saved.`);
        // Up from the parent, by what is stored and what this file says: arriving back here would be a loop.
        const me = app ? app.id : `new:${lower(code)}`;
        let at: string | undefined = "id" in parent ? parent.id : `new:${lower(parent.code)}`;
        for (const past = new Set<string>(); at && !past.has(at); at = parentAt.get(at) ?? byId.get(at)?.parentId ?? undefined) {
          past.add(at);
          if (at === me) return void issues.push(`It can't be part of ${known?.id === app?.id ? "itself" : `${its}, which is part of it`}, so that was not saved.`);
        }
        if (app?.parentId && "id" in parent && app.parentId === parent.id) return;
        const before = app?.parentId ? byId.get(app.parentId)?.name : undefined;
        if (before) {
          done.replaces++;
          if (fill) return void done.kept.push("Part of");
        }
        parentAt.set(me, "id" in parent ? parent.id : `new:${lower(parent.code)}`);
        write.parent = parent;
        changes.push(`Part of: ${before ? `${before} → ` : ""}${its}`);
        if (done.status === "same") done.status = "update";
      });
  }
  for (const settle of later) settle();
  plan.rows.sort((a, b) => a.row - b.row);
  plan.blocking += plan.areaQuestions.filter((q) => !q.answer).length + plan.rowQuestions.filter((q) => !q.answer).length;

  plan.missing = snap.apps.filter((a) => !a.archived && !matched.has(a.id)).map((a) => ({ code: a.code, name: a.name }));
  for (const row of plan.rows) {
    plan.counts[row.status]++;
    if (row.issues.length) plan.counts.issues++;
    plan.counts.leftOut += row.leftOut.length;
  }
  plan.counts.newPeople = plan.newPeople.length;
  return plan;
}

/** Field labels for the column dropdowns. */
export const fieldLabel = (f: FieldKey | null) => (f ? FIELD[f].label : "Ignore");
