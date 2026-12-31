/** The Atlas fields a spreadsheet column can feed, and how column headers are recognised. */
import { parseLifecycle, parseTier } from "./cells";

import type { ContactRole } from "@/lib/contacts";

export type Role = "business_owner" | "dev_manager" | "support" | "custodian" | "principal_architect" | "developer" | "dba" | "analyst";

export const FIELDS = [
  { key: "code", label: "App code", group: "App", hint: "Short code, e.g. BHB" },
  { key: "name", label: "App name", group: "App", hint: "“Billing Hub (BHB)” also gives the code" },
  { key: "area", label: "Business area", group: "App", hint: "New areas are created" },
  { key: "tier", label: "Tier", group: "App", hint: "1 to 5" },
  { key: "description", label: "Description", group: "App" },
  { key: "lifecycle", label: "Lifecycle", group: "App", hint: "active, maintenance, retiring…" },
  { key: "sourcing", label: "Built by", group: "App", hint: "in-house, vendor or SaaS" },
  { key: "catalog", label: "Catalog ID", group: "App", hint: "The ID your system catalog gives it" },
  { key: "parent", label: "Part of (parent system)", group: "App", hint: "Its name, code or catalog ID" },
  { key: "owners", label: "Business owner", group: "People", role: "business_owner" },
  { key: "owners_backup", label: "Business owner backup", group: "People" },
  { key: "managers", label: "Technology owner", group: "People", role: "dev_manager" },
  { key: "managers_backup", label: "Technology owner backup", group: "People" },
  { key: "support", label: "Support", group: "People", role: "support" },
  { key: "support_backup", label: "Support backup", group: "People" },
  { key: "custodians", label: "Custodian", group: "People", role: "custodian" },
  { key: "custodians_backup", label: "Custodian backup", group: "People" },
  { key: "architects", label: "Principal architect", group: "People", role: "principal_architect" },
  { key: "developers", label: "Developers", group: "People", role: "developer" },
  { key: "dbas", label: "DBAs", group: "People", role: "dba" },
  { key: "analysts", label: "Analysts", group: "People", role: "analyst" },
  { key: "owners_email", label: "Business owner email", group: "Emails and phones" },
  { key: "owners_phone", label: "Business owner phone", group: "Emails and phones" },
  { key: "owners_backup_email", label: "Business owner backup email", group: "Emails and phones" },
  { key: "owners_backup_phone", label: "Business owner backup phone", group: "Emails and phones" },
  { key: "managers_email", label: "Technology owner email", group: "Emails and phones" },
  { key: "managers_phone", label: "Technology owner phone", group: "Emails and phones" },
  { key: "managers_backup_email", label: "Technology owner backup email", group: "Emails and phones" },
  { key: "managers_backup_phone", label: "Technology owner backup phone", group: "Emails and phones" },
  { key: "support_email", label: "Support email", group: "Emails and phones" },
  { key: "support_phone", label: "Support phone", group: "Emails and phones" },
  { key: "support_backup_email", label: "Support backup email", group: "Emails and phones" },
  { key: "support_backup_phone", label: "Support backup phone", group: "Emails and phones" },
  { key: "custodians_email", label: "Custodian email", group: "Emails and phones" },
  { key: "custodians_phone", label: "Custodian phone", group: "Emails and phones" },
  { key: "custodians_backup_email", label: "Custodian backup email", group: "Emails and phones" },
  { key: "custodians_backup_phone", label: "Custodian backup phone", group: "Emails and phones" },
  { key: "stack", label: "Tech stack", group: "Technology", hint: "Several columns can feed it" },
  { key: "database", label: "Database", group: "Technology" },
  { key: "hosting", label: "Hosting", group: "Technology" },
  { key: "repository", label: "GitHub repository", group: "Links", hint: "org/repo" },
  { key: "jenkins", label: "Jenkins job", group: "Links" },
  { key: "veracode", label: "Veracode profile", group: "Links" },
] as const satisfies readonly { key: string; label: string; group: string; hint?: string; role?: Role }[];

export type FieldKey = (typeof FIELDS)[number]["key"];
export const FIELD = Object.fromEntries(FIELDS.map((f) => [f.key, f])) as Record<FieldKey, (typeof FIELDS)[number] & { role?: Role; hint?: string }>;
export const isField = (s: unknown): s is FieldKey => typeof s === "string" && Object.hasOwn(FIELD, s);

/** Fields that several columns may feed at once (their cells are combined). */
export const MULTI_COLUMN: ReadonlySet<FieldKey> = new Set(["stack", "database", "hosting"]);

export const ROLE_FIELDS = FIELDS.filter((f): f is Extract<(typeof FIELDS)[number], { role: Role }> => "role" in f);

export const ROLE_LABEL: Record<Role, string> = {
  business_owner: "Business owner",
  dev_manager: "Technology owner",
  support: "Support",
  custodian: "Custodian",
  principal_architect: "Principal architect",
  developer: "Developers",
  dba: "DBAs",
  analyst: "Analysts",
};

/** The columns that name one role's main person and backup, and how to reach each of them. */
export type Slot = { role: ContactRole; backup: boolean; name: FieldKey; email: FieldKey; phone: FieldKey };
const slots = (role: ContactRole, key: "owners" | "managers" | "support" | "custodians"): Slot[] => [
  { role, backup: false, name: key, email: `${key}_email`, phone: `${key}_phone` },
  { role, backup: true, name: `${key}_backup`, email: `${key}_backup_email`, phone: `${key}_backup_phone` },
];
export const SLOTS: Slot[] = [...slots("business_owner", "owners"), ...slots("dev_manager", "managers"), ...slots("support", "support"), ...slots("custodian", "custodians")];

/** Title for an open position when the cell only says "TBD". */
export const DEFAULT_TITLE: Record<Role, string> = {
  business_owner: "Business owner",
  dev_manager: "Technology owner",
  support: "Support",
  custodian: "Custodian",
  principal_architect: "Principal architect",
  developer: "Developer",
  dba: "DBA",
  analyst: "Analyst",
};

/** Header spellings seen in inventories, per field. Compared after lower-casing and dropping punctuation. */
const SYNONYMS: Partial<Record<FieldKey, string[]>> = {
  code: ["code", "app code", "application code", "acronym", "app acronym", "abbreviation", "app id", "application id", "short name"],
  catalog: ["catalog id", "catalogue id", "system id", "system record id", "record id", "tracking id", "asset id", "inventory id", "servicenow id", "service now id", "cmdb id", "ci id"],
  parent: ["parent", "parent system", "parent system name", "parent name", "parent app", "parent application", "part of", "belongs to system"],
  name: ["name", "app", "app name", "application", "application name", "system", "system name", "application system"],
  area: ["area", "business area", "program area", "program", "department", "division", "business unit", "unit", "portfolio", "line of business", "group"],
  tier: ["tier", "app tier", "application tier", "criticality", "business criticality"],
  description: ["description", "purpose", "summary", "business purpose", "app description", "application description", "what it does", "what does it do", "what it is", "what is it", "overview", "about"],
  sourcing: ["built by", "sourcing", "build or buy", "buy or build", "source type", "in house or vendor", "vendor or in house", "cots or custom"],
  lifecycle: ["lifecycle", "life cycle", "lifecycle status", "lifecycle stage", "app status", "application status"],
  owners: ["owner", "owners", "business owner", "business owners", "program owner", "product owner", "app owner", "application owner", "business contact", "system owner"],
  managers: ["manager", "dev manager", "development manager", "dev owner", "it manager", "it owner", "technical owner", "technology owner", "tech owner", "technical lead"],
  support: ["support", "support person", "support contact", "support lead", "supported by", "production support", "app support", "application support", "on call", "on call contact"],
  custodians: ["custodian", "system custodian", "data custodian"],
  architects: ["architect", "principal architect", "principal", "solution architect", "lead architect"],
  developers: ["developer", "developers", "devs", "dev team", "staff", "fte", "team members", "engineers", "development team"],
  dbas: ["dba", "dbas", "database administrator", "database administrators"],
  analysts: ["analyst", "analysts", "business analyst", "systems analyst", "ba"],
  stack: ["stack", "tech stack", "technology", "technologies", "tech", "technology stack", "platform", "framework", "language"],
  database: ["database", "databases", "db", "data store", "database platform"],
  hosting: ["hosting", "host", "hosted", "on prem cloud", "cloud", "environment", "infrastructure", "server", "servers", "hosting platform"],
  repository: ["repo", "repository", "github", "github repo", "github repository", "source repo", "source code"],
  jenkins: ["jenkins", "jenkins job", "build job", "pipeline", "ci job"],
  veracode: ["veracode", "veracode profile", "veracode app", "security scan"],
};

export const headerKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Headers that could mean several things: the column counts as this field only when nearly every value in it
 * reads as one, and the sheet looks like a list of applications.
 */
const MAYBE: { headers: string[]; field: FieldKey; fits: (cell: string) => boolean }[] = [
  { headers: ["status", "state", "stage", "phase", "current status"], field: "lifecycle", fits: (c) => !["invalid", null].includes(parseLifecycle(c)) },
  { headers: ["priority", "importance", "rank", "level"], field: "tier", fits: (c) => !["invalid", null].includes(parseTier(c) as string | null) },
];
const INVENTORY: readonly FieldKey[] = ["area", "description", "owners", "managers", "support", "custodians", "catalog", "architects", "developers", "stack", "database", "hosting"];

/** "Secondary system owner email", "Backup support", "Support phone 2": which person, and whether it is a name or how to reach them. */
const SECOND = /\b(secondary|second|backup|back up|alternate|alternative|alt|deputy|2)\b/g;
const REACH = { email: /\b(e ?mails?( address(es)?)?|mail)\b/g, phone: /\b(phones?|telephone|tel|mobile|cell)( (number|no))?\b/g };
function guessContact(h: string): FieldKey | null {
  const backup = h.search(SECOND) >= 0;
  const reach = h.search(REACH.email) >= 0 ? "email" : h.search(REACH.phone) >= 0 ? "phone" : null;
  const base = h.replace(SECOND, " ").replace(REACH.email, " ").replace(REACH.phone, " ").replace(/\b(primary|main|first|1|name|names|full name)\b/g, " ").replace(/\s+/g, " ").trim();
  if (base === h) return null;
  // "Backup" on its own says nothing about whose.
  const slot = SLOTS.find((s) => s.backup === backup && SYNONYMS[s.role === "business_owner" ? "owners" : s.role === "dev_manager" ? "managers" : s.role === "support" ? "support" : "custodians"]!.includes(base));
  return slot ? (reach ? slot[reach] : slot.name) : null;
}
/** A way to reach somebody, or a second person: never the first person's name, whatever else the header says. */
const NOT_A_NAME = (h: string) => h.search(REACH.email) >= 0 || h.search(REACH.phone) >= 0;

/** Too common to count inside a longer header: "Support end date" is not who supports it. */
const WHOLE_ONLY: ReadonlySet<string> = new Set(["support", "parent", "on call"]);

const PHRASES = Object.entries(SYNONYMS).flatMap(([field, list]) => list.map((p) => ({ field: field as FieldKey, phrase: p, words: p.split(" ").length })));

/**
 * Best guess for one header: an exact spelling first, then the longest known phrase
 * found as whole words inside it ("Tech stack and hosting notes" → stack).
 * A header naming the stack together with hosting or the database ("Tech stack, hosting
 * (on-prem/cloud)") is the stack: the stack column sorts each technology into its category.
 */
export function guessField(header: string): FieldKey | null {
  // "IT Mgr" is "IT manager".
  const h = headerKey(header).replace(/\bmgrs?\b/g, "manager").replace(/\bdesc\b/g, "description").replace(/\bdept\b/g, "department");
  if (!h) return null;
  const exact = PHRASES.find((p) => p.phrase === h);
  if (exact) return exact.field;
  const contact = guessContact(h);
  if (contact) return contact;
  // "Manager email" we know; "Vendor email" is not the vendor's name, or anybody's.
  if (NOT_A_NAME(h) || (h.search(SECOND) >= 0 && /\b(owner|manager|contact|architect|support|custodian)\b/.test(h))) return null;
  const padded = ` ${h} `;
  // What a sheet says about the parent system is not about the app itself.
  if (/\bparent\b/.test(h) && /\b(status|life ?cycle|stage|description|owner|tier)\b/.test(h)) return null;
  const hits = PHRASES.filter((p) => !WHOLE_ONLY.has(p.phrase) && padded.includes(` ${p.phrase} `)).sort((a, b) => b.words - a.words || b.phrase.length - a.phrase.length);
  const best = hits[0]?.field ?? null;
  if ((best === "hosting" || best === "database") && hits.some((p) => p.field === "stack" && p.words > 1)) return "stack";
  return best;
}

/**
 * A field for every column. A field that only one column may feed goes to the first
 * column that claims it; `remembered` (header → field from an earlier import) wins over guesses.
 */
export function guessColumns(headers: string[], remembered: Record<string, FieldKey | null> = {}, rows: readonly (readonly string[])[] = []): (FieldKey | null)[] {
  const used = new Set<FieldKey>();
  const found = headers.map((h) => {
    const key = headerKey(h);
    const f = Object.hasOwn(remembered, key) ? remembered[key]! : guessField(h);
    if (!f) return null;
    if (!MULTI_COLUMN.has(f) && used.has(f)) return null;
    used.add(f);
    return f;
  });
  if (found.filter((f) => f && INVENTORY.includes(f)).length < 2) return found;
  return found.map((f, i) => {
    const key = headerKey(headers[i]!);
    const maybe = f || Object.hasOwn(remembered, key) ? undefined : MAYBE.find((m) => m.headers.includes(key) && !used.has(m.field));
    const cells = maybe ? rows.map((r) => (r[i] ?? "").trim()).filter(Boolean) : [];
    if (!maybe || !cells.length || cells.filter(maybe.fits).length < cells.length * 0.8) return f;
    used.add(maybe.field);
    return maybe.field;
  });
}
