/** The Atlas fields a spreadsheet column can feed, and how column headers are recognised. */

export type Role = "business_owner" | "dev_manager" | "principal_architect" | "developer" | "dba" | "analyst";

export const FIELDS = [
  { key: "code", label: "App code", group: "App", hint: "Short code, e.g. BHB" },
  { key: "name", label: "App name", group: "App", hint: "“Billing Hub (BHB)” also gives the code" },
  { key: "area", label: "Business area", group: "App", hint: "New areas are created" },
  { key: "tier", label: "Tier", group: "App", hint: "1 to 5" },
  { key: "description", label: "Description", group: "App" },
  { key: "lifecycle", label: "Lifecycle", group: "App", hint: "active, maintenance, retiring…" },
  { key: "owners", label: "Business owners", group: "People", role: "business_owner" },
  { key: "managers", label: "Dev manager", group: "People", role: "dev_manager" },
  { key: "architects", label: "Principal architect", group: "People", role: "principal_architect" },
  { key: "developers", label: "Developers", group: "People", role: "developer" },
  { key: "dbas", label: "DBAs", group: "People", role: "dba" },
  { key: "analysts", label: "Analysts", group: "People", role: "analyst" },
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
  business_owner: "Business owners",
  dev_manager: "Dev manager",
  principal_architect: "Principal architect",
  developer: "Developers",
  dba: "DBAs",
  analyst: "Analysts",
};

/** Title for an open position when the cell only says "TBD". */
export const DEFAULT_TITLE: Record<Role, string> = {
  business_owner: "Business owner",
  dev_manager: "Dev manager",
  principal_architect: "Principal architect",
  developer: "Developer",
  dba: "DBA",
  analyst: "Analyst",
};

/** Header spellings seen in inventories, per field. Compared after lower-casing and dropping punctuation. */
const SYNONYMS: Record<FieldKey, string[]> = {
  code: ["code", "app code", "application code", "acronym", "app acronym", "abbreviation", "app id", "application id", "short name"],
  name: ["name", "app", "app name", "application", "application name", "system", "system name", "application system"],
  area: ["area", "business area", "program area", "program", "department", "division", "business unit", "unit", "portfolio", "line of business", "group"],
  tier: ["tier", "app tier", "application tier", "criticality", "business criticality"],
  description: ["description", "purpose", "summary", "business purpose", "app description", "application description"],
  lifecycle: ["lifecycle", "life cycle", "lifecycle status", "lifecycle stage", "app status", "application status"],
  owners: ["owner", "owners", "business owner", "business owners", "program owner", "product owner", "app owner", "application owner", "business contact"],
  managers: ["manager", "dev manager", "development manager", "dev owner", "it manager", "it owner", "technical owner"],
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

const PHRASES = Object.entries(SYNONYMS).flatMap(([field, list]) => list.map((p) => ({ field: field as FieldKey, phrase: p, words: p.split(" ").length })));

/**
 * Best guess for one header: an exact spelling first, then the longest known phrase
 * found as whole words inside it ("Tech stack and hosting notes" → stack).
 * A header naming the stack together with hosting or the database ("Tech stack, hosting
 * (on-prem/cloud)") is the stack: the stack column sorts each technology into its category.
 */
export function guessField(header: string): FieldKey | null {
  const h = headerKey(header);
  if (!h) return null;
  const exact = PHRASES.find((p) => p.phrase === h);
  if (exact) return exact.field;
  const padded = ` ${h} `;
  const hits = PHRASES.filter((p) => padded.includes(` ${p.phrase} `)).sort((a, b) => b.words - a.words || b.phrase.length - a.phrase.length);
  const best = hits[0]?.field ?? null;
  if ((best === "hosting" || best === "database") && hits.some((p) => p.field === "stack" && p.words > 1)) return "stack";
  return best;
}

/**
 * A field for every column. A field that only one column may feed goes to the first
 * column that claims it; `remembered` (header → field from an earlier import) wins over guesses.
 */
export function guessColumns(headers: string[], remembered: Record<string, FieldKey | null> = {}): (FieldKey | null)[] {
  const used = new Set<FieldKey>();
  return headers.map((h) => {
    const key = headerKey(h);
    const f = Object.hasOwn(remembered, key) ? remembered[key]! : guessField(h);
    if (!f) return null;
    if (!MULTI_COLUMN.has(f) && used.has(f)) return null;
    used.add(f);
    return f;
  });
}
