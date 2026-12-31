/**
 * The site's vocabulary: the handful of words Atlas uses for its main things, which an admin can rename
 * (Settings → Wording), e.g. "Business area" → "Program area". Only the changed words are stored, in the
 * `setting` table; anything left blank keeps the default below. Plain functions, so tests can run them.
 */

export const TERM_GROUPS = [
  {
    title: "Site",
    terms: [
      { key: "siteName", label: "Site name", default: "Atlas", hint: "Top of the sidebar and the browser tab" },
      { key: "tagline", label: "Tagline", default: "App portfolio", hint: "Under the site name" },
    ],
  },
  {
    title: "Things",
    terms: [
      { key: "application", label: "Application", default: "Application", hint: "One" },
      { key: "applications", label: "Applications", default: "Applications", hint: "Many" },
      { key: "businessArea", label: "Business area", default: "Business area", hint: "One" },
      { key: "businessAreas", label: "Business areas", default: "Business areas", hint: "Many" },
      { key: "people", label: "People", default: "People" },
      { key: "technology", label: "Technology", default: "Technology" },
      { key: "integrations", label: "Integrations", default: "Integrations" },
    ],
  },
  {
    title: "Roles",
    terms: [
      { key: "role.business_owner", label: "Business owner", default: "Business owner" },
      { key: "role.dev_manager", label: "Technology owner", default: "Technology owner", hint: "Answers for how it is built" },
      { key: "role.support", label: "Support", default: "Support", hint: "Fixes it day to day" },
      { key: "role.custodian", label: "Custodian", default: "Custodian", hint: "Looks after the system and its data" },
      { key: "role.principal_architect", label: "Principal architect", default: "Principal architect" },
      { key: "role.developer", label: "Developer", default: "Developer" },
      { key: "role.dba", label: "DBA", default: "DBA" },
      { key: "role.analyst", label: "Analyst", default: "Analyst" },
      { key: "role.other", label: "Other role", default: "Other" },
    ],
  },
] as const;

type Term = (typeof TERM_GROUPS)[number]["terms"][number];
export type TermKey = Term["key"];
export type Vocab = Record<TermKey, string>;

const TERMS: readonly Term[] = TERM_GROUPS.flatMap((g) => g.terms as readonly Term[]);
export const TERM_KEYS = TERMS.map((t) => t.key);
export const DEFAULT_VOCAB = Object.fromEntries(TERMS.map((t) => [t.key, t.default])) as Vocab;

/** The longest word Atlas accepts, so a label can't break the layout. */
export const MAX_TERM = 40;

/** A cleaned-up word, or null when it can't be used (empty, too long, control characters). */
export function cleanTerm(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/\s+/g, " ").trim();
  if (!s || s.length > MAX_TERM || /[\u0000-\u001f\u007f<>]/.test(s)) return null;
  return s;
}

/** The vocabulary in use: the stored words over the defaults. Anything unusable in storage is ignored. */
export function readVocab(stored: unknown): Vocab {
  const v = { ...DEFAULT_VOCAB };
  if (stored && typeof stored === "object" && !Array.isArray(stored)) {
    for (const key of TERM_KEYS) {
      const word = cleanTerm((stored as Record<string, unknown>)[key]);
      if (word) v[key] = word;
    }
  }
  return v;
}

/** What to store from a submitted form: only words that differ from the default. */
export function vocabToStore(input: Partial<Record<TermKey, unknown>>): { error: string } | { value: Partial<Vocab> } {
  const value: Partial<Vocab> = {};
  for (const t of TERMS) {
    const raw = input[t.key];
    if (typeof raw !== "string" || !raw.trim()) continue;
    const word = cleanTerm(raw);
    if (!word) return { error: `“${t.label}” can be at most ${MAX_TERM} characters, without < or >.` };
    if (word !== t.default) value[t.key] = word;
  }
  return { value };
}

/** A label as it reads mid-sentence: "Business areas" → "business areas", but "IT systems" and "DBA" keep their capitals. */
export function lower(term: string): string {
  return term
    .split(" ")
    .map((w) => (/^[A-Z][a-z]/.test(w) ? w.charAt(0).toLowerCase() + w.slice(1) : w))
    .join(" ");
}

/** "3 applications", "1 business area", in the site's words. */
export function count(n: number, one: string, many: string): string {
  return `${n} ${lower(n === 1 ? one : many)}`;
}

/** The label for a role, e.g. roleLabel(v, "business_owner") → "Business owner". */
export function roleLabel(v: Vocab, role: string): string {
  return (v as Record<string, string>)[`role.${role}`] ?? role;
}

/** What the systems an app exchanges data with are called on its own page: the site's word, if it chose one. */
export const connectionsWord = (v: Vocab): string => (v.integrations === DEFAULT_VOCAB.integrations ? "Connections" : v.integrations);
export const connectionsTab = (v: Vocab): string => `${v.technology} and ${lower(connectionsWord(v))}`;

/** The menu words that come from the vocabulary; plain data, so the server can hand it to the menu. */
export type NavLabels = { applications: string; technology: string; integrations: string; people: string };
export const navLabels = (v: Vocab): NavLabels => ({ applications: v.applications, technology: v.technology, integrations: v.integrations, people: v.people });
