/**
 * The review step: given the sheet, the column choices and the answers so far, work out
 * exactly what an import would add or change. Nothing is written here; apply.ts writes a plan.
 *
 * Rules (from the data model doc):
 * - Apps match by code first, then by name. Only fields in the file change; a blank cell
 *   leaves the value alone, "NA" in a people column means nobody.
 * - Nothing is deleted. Apps missing from the file are listed, not removed.
 * - A name that looks like an existing person's is asked about once; the answer is saved
 *   as an alias. The same goes for technologies Atlas doesn't recognise.
 */
import { z } from "zod";
import type { Category, Lifecycle } from "./cells";
import { isNone, alikeFinder, makeCode, nameKey, parseAppName, parseLifecycle, parseTier, splitPeople, splitStack, techKey, guessCategory } from "./cells";
import { repoRef } from "@/lib/format";
import { guessType, makeKey, parseValue, type FieldType } from "@/lib/facts/values";
import { DEFAULT_TITLE, FIELD, ROLE_FIELDS, ROLE_LABEL, isField, type FieldKey, type Role } from "./fields";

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
 */
const DecisionsSchema = z.object({
  people: z.record(z.string(), z.string()).default({}),
  tech: z.record(z.string(), z.string()).default({}),
});
export type Decisions = z.infer<typeof DecisionsSchema>;
export const readDecisions = (json: unknown): Decisions => DecisionsSchema.safeParse(json).data ?? { people: {}, tech: {} };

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
    areaId: string;
    archived: boolean;
    assignments: { role: Role | "other"; personId: string | null; positionTitle: string | null; positionOpen: boolean; isPrimary: boolean }[];
    stack: string[];
    links: { kind: string; ref: string }[];
    /** Answers to added fields, by field key. */
    facts: Record<string, string>;
  }[];
  fields: { key: string; label: string; type: FieldType; options: string[] }[];
  areas: { id: string; name: string; code: string }[];
  people: { id: string; fullName: string; aliases: string[] }[];
  techs: { id: string; name: string; category: string; aliases: string[] }[];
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
  roles: Partial<Record<Role, Assignee[]>>;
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
  newPeople: { key: string; fullName: string }[];
  newTech: { key: string; name: string; category: Category }[];
  newAreas: string[];
  /** Fields this import creates, from columns kept as new fields. */
  newFields: { column: number; key: string; label: string; type: FieldType; options: string[] }[];
  /** Answers to add to the lists of fields that already exist. */
  newOptions: { key: string; option: string }[];
  personAliases: { personId: string; alias: string }[];
  /** Other spellings of a person created by this import. */
  newPersonAliases: { newKey: string; alias: string }[];
  techAliases: { techId: string; alias: string }[];
  missing: { code: string; name: string }[];
  counts: { new: number; update: number; same: number; skipped: number; issues: number; newPeople: number; openPositions: number };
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

interface ParsedRow {
  row: number;
  cells: string[];
  get: (f: FieldKey) => string;
  people: Partial<Record<Role, ReturnType<typeof splitPeople>>>;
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
    newPeople: [],
    newTech: [],
    newAreas: [],
    newFields: [],
    newOptions: [],
    personAliases: [],
    newPersonAliases: [],
    techAliases: [],
    missing: [],
    counts: { new: 0, update: 0, same: 0, skipped: 0, issues: 0, newPeople: 0, openPositions: 0 },
    blocking: 0,
  };
  if (!has("name") && !has("code")) {
    plan.mappingIssues.push("Choose the column that holds the app name.");
    return plan;
  }

  // ── Read every row ──
  const parsed: ParsedRow[] = [];
  sheet.forEach((cells, i) => {
    if (i <= map.headerRow || cells.every((c) => !c.trim())) return;
    const get = (f: FieldKey) => cols(f).map((c) => (cells[c] ?? "").trim()).filter(Boolean).join("\n");
    const people: ParsedRow["people"] = {};
    for (const f of ROLE_FIELDS) if (has(f.key)) people[f.role] = splitPeople(get(f.key));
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
      field = { key, label, ...guessType(cells) };
      plan.newFields.push({ column: col, ...field });
    }
    if (usedKeys.has(field.key)) return;
    usedKeys.add(field.key);
    fieldOf.set(col, field);
  });

  // ── People: who is who ──
  const personByKey = new Map<string, string>();
  for (const p of snap.people) for (const n of [p.fullName, ...p.aliases]) if (!personByKey.has(nameKey(n))) personByKey.set(nameKey(n), p.id);
  const personName = new Map(snap.people.map((p) => [p.id, p.fullName]));

  const seen = new Map<string, { text: string; rows: number[] }>();
  for (const r of parsed)
    for (const tokens of Object.values(r.people))
      if (Array.isArray(tokens))
        for (const t of tokens)
          if (t.kind === "person") {
            const k = nameKey(t.name);
            if (!k || t.name.length > MAX_NAME) continue;
            const e = seen.get(k) ?? { text: t.name, rows: [] };
            if (!e.rows.includes(r.row)) e.rows.push(r.row);
            seen.set(k, e);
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
    // Another spelling in this same file; the one used in more rows is taken as the real one.
    const inFile = likeInFile(k).filter((o) => o !== k && (seen.get(o)!.rows.length > e.rows.length || (seen.get(o)!.rows.length === e.rows.length && (seen.get(o)!.rows[0]! < e.rows[0]! || (seen.get(o)!.rows[0] === e.rows[0] && o < k)))));
    const options = [
      ...existing.map((p) => ({ value: `same:${p.id}`, label: `Same person as ${p.fullName}` })),
      ...inFile.map((o) => ({ value: `file:${o}`, label: `Same person as ${seen.get(o)!.text} (also in this file)` })),
      { value: "new", label: "A different person" },
    ];
    const given = Object.hasOwn(decisions.people, k) ? decisions.people[k] : undefined;
    const answer = given && options.some((o) => o.value === given) ? given : null;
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
    const answer = (Object.hasOwn(decisions.tech, k) ? decisions.tech[k] : undefined) ?? "skip";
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

  for (const r of parsed) {
    const issues: string[] = [];
    const changes: string[] = [];
    const fromName = parseAppName(r.get("name").split("\n")[0] ?? "");
    let code = r.get("code").split("\n")[0]!.trim() || fromName.code || "";
    let name = fromName.name;
    const short = name.slice(0, MAX_NAME).trim();

    const app = (code && byCode.get(lower(code))) || (name && (byName.get(lower(name)) ?? byName.get(lower(short)))) || null;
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
      plan.rows.push({ row: r.row, status: "skipped", code, name: "", changes, issues: ["No app name, so this row is skipped."] });
      continue;
    }
    if (!code && !app && claimed.has(`name:${lower(name)}`)) {
      plan.rows.push({ row: r.row, status: "skipped", code: "", name, changes, issues: [`Same app as row ${claimed.get(`name:${lower(name)}`)}, so this row is skipped.`] });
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
    const keys = app ? [app.id] : [`code:${lower(code)}`, `name:${lower(name)}`];
    const dup = keys.find((k) => claimed.has(k));
    if (dup) {
      plan.rows.push({ row: r.row, status: "skipped", code, name: name || app!.name, changes, issues: [`Same app as row ${claimed.get(dup)}, so this row is skipped.`] });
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

    const write: AppWrite = { appId: app?.id ?? null, code, name: name || app!.name, roles: {}, links: {}, facts: {}, restore: false };
    if (app) {
      if (app.code !== code) changes.push(`Code: ${app.code} → ${code}`);
      if (name && app.name !== name) changes.push(`Name: ${app.name} → ${name}`);
      if (app.archived) {
        write.restore = true;
        changes.push("Restored: it was archived in Atlas");
      }
    }

    let description = r.get("description");
    if (description) {
      if (description.length > MAX_DESCRIPTION && app?.description !== description) {
        issues.push(`The description is longer than ${MAX_DESCRIPTION.toLocaleString("en-US")} characters, so the end was cut off.`);
        description = description.slice(0, MAX_DESCRIPTION).trim();
      }
      write.description = description;
      if (app && app.description !== description) changes.push("Description updated");
    }

    if (has("area")) {
      const text = r.get("area").split("\n")[0]!.trim();
      if (text && !isNone(text)) {
        const id = areaByText.get(lower(text));
        if (id) {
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

    if (has("tier")) {
      const raw = r.get("tier");
      const tier = parseTier(raw);
      if (tier === "invalid") issues.push(`Tier “${raw}” isn't 1 to 5, so it was left as it is.`);
      else if (tier === null) {
        if (!app || app.tier === null) issues.push("No tier.");
      } else {
        write.tier = tier;
        if (app && app.tier !== tier) changes.push(`Tier: ${app.tier ?? "not set"} → ${tier}`);
        if (!app && tier !== null) changes.push(`Tier: ${tier}`);
      }
    }

    if (has("lifecycle")) {
      const raw = r.get("lifecycle");
      const lc = parseLifecycle(raw);
      if (lc === "invalid") issues.push(`Lifecycle “${raw}” isn't one Atlas knows (planned, active, maintenance, retiring, retired).`);
      else if (lc) {
        write.lifecycle = lc;
        if (app && app.lifecycle !== lc) changes.push(`Lifecycle: ${LIFECYCLE_LABEL[app.lifecycle]} → ${LIFECYCLE_LABEL[lc]}`);
      }
    }

    // People, role by role. A blank cell leaves the role alone; NA empties it.
    for (const f of ROLE_FIELDS) {
      const tokens = r.people[f.role];
      if (tokens === undefined || (Array.isArray(tokens) && tokens.length === 0)) continue;
      const list: Assignee[] = [];
      if (tokens !== "none") {
        const seenIds = new Set<string>();
        for (const t of tokens) {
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
        if (before.length && leads.length && leads.join("\n").toLowerCase() !== ledBy.join("\n").toLowerCase()) parts.push(`${f.role === "developer" ? "lead" : "main contact"}: ${leads.join(", ")}`);
        if (parts.length) changes.push(`${ROLE_LABEL[f.role]}: ${parts.join(", ")}`);
      } else if (list.length) {
        const mark = (x: Assignee) => (x.primary && list.length > 1 ? (f.role === "developer" ? " (lead)" : " (primary)") : "");
        changes.push(`${ROLE_LABEL[f.role]}: ${list.map((x) => ("person" in x ? label(x.person) : `open position (${x.open})`) + mark(x)).join(", ")}`);
      }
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
      write.stack = { techs, raw: scope === "all" ? r.stackRaw : null, scope };
      const skipped = r.stackParts.filter((p) => !techFor(p));
      if (skipped.length) issues.push(`Not recognised, kept as text only: ${skipped.join(", ")}.`);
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
      write.links[l.kind] = known ?? ref;
      if (!known) changes.push(`${l.label}: ${current.length ? `${current.join(", ")} → ` : ""}${ref}`);
    }

    // Added fields. A blank cell leaves the answer alone.
    for (const [col, field] of fieldOf) {
      const got = parseValue(field.type, field.options, r.cells[col] ?? "");
      if (got.error !== undefined) {
        issues.push(`${field.label}: ${got.error}, so it was left as it is.`);
        continue;
      }
      if (got.value === null) continue;
      let value = got.value;
      if (got.newOption) {
        const already = plan.newOptions.find((o) => o.key === field.key && lower(o.option) === lower(got.newOption!));
        if (already) value = already.option;
        else plan.newOptions.push({ key: field.key, option: got.newOption });
      }
      write.facts[field.key] = value;
      const was = app?.facts[field.key];
      const short = (s: string) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);
      if (was !== value) changes.push(`${field.label}: ${was ? `${short(was)} → ` : ""}${short(value)}`);
    }

    const status: RowPlan["status"] = !app ? "new" : changes.length ? "update" : "same";
    plan.rows.push({ row: r.row, status, code, name: write.name, changes, issues, write });
  }

  plan.missing = snap.apps.filter((a) => !a.archived && !matched.has(a.id)).map((a) => ({ code: a.code, name: a.name }));
  for (const row of plan.rows) {
    plan.counts[row.status]++;
    if (row.issues.length) plan.counts.issues++;
  }
  plan.counts.newPeople = plan.newPeople.length;
  return plan;
}

/** Field labels for the column dropdowns. */
export const fieldLabel = (f: FieldKey | null) => (f ? FIELD[f].label : "Ignore");
