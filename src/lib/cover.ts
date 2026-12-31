/**
 * Who to call about an app on a given day. The usual order (contacts.ts) says who; the holiday sheet says who is
 * working. Atlas never guesses: a person the sheet doesn't mention is "not known", not away.
 */
import { callOrder, type Contactable } from "@/lib/contacts";

/** Person id → working or not, for one day. Empty when no sheet covers that day. */
export type Working = ReadonlyMap<string, boolean>;

export type Cover<T> = {
  /**
   * usual: nothing is loaded for the day. working: `first` is working. unsure: nobody is known to be working, but
   * the sheet doesn't mention everyone. nobody: everyone who could help is off. empty: no one is named at all.
   */
  state: "usual" | "working" | "unsure" | "nobody" | "empty";
  first: T | null;
  next: T | null;
  /** The sheet covers the day but doesn't mention `next`. */
  check: boolean;
};

/** Everyone who could help, best first: the usual order, then the rest of the developers and the database people. */
export function helpers<T extends Contactable>(people: readonly T[]): T[] {
  const usual = callOrder(people);
  const owners = new Set(usual.filter((p) => p.role === "business_owner"));
  const seen = new Set(usual.map((p) => p.personId));
  const team = ["developer", "dba", "principal_architect"].flatMap((r) => people.filter((p) => p.role === r)).filter((p) => !p.open && !p.left && !!p.personId && !seen.has(p.personId) && !!seen.add(p.personId));
  // Someone who can fix it comes before someone who can only decide about it.
  return [...usual.filter((p) => !owners.has(p)), ...team, ...owners];
}

export function coverOn<T extends Contactable>(people: readonly T[], working: Working): Cover<T> {
  if (!working.size) {
    const [first = null, next = null] = callOrder(people);
    return { state: first ? "usual" : "empty", first, next, check: false };
  }
  const all = helpers(people);
  if (!all.length) return { state: "empty", first: null, next: null, check: false };
  const on = all.filter((p) => working.get(p.personId!) === true);
  const unknown = all.filter((p) => !working.has(p.personId!));
  if (on.length) return { state: "working", first: on[0]!, next: on[1] ?? unknown[0] ?? null, check: !on[1] && !!unknown[0] };
  if (unknown.length) return { state: "unsure", first: unknown[0]!, next: unknown[1] ?? null, check: !!unknown[1] };
  return { state: "nobody", first: all[0]!, next: all[1] ?? null, check: false };
}

/** The apps a message mentions, by name or code, in the order they appear. Longer names win over names inside them. */
export function appsIn<T extends { code: string; name: string }>(text: string, apps: readonly T[]): T[] {
  let left = ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ")} `;
  const plain = (s: string) => ` ${s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
  const found = new Map<T, number>();
  for (const a of [...apps].sort((x, y) => y.name.length - x.name.length)) {
    const at = plain(a.name).trim() ? left.indexOf(plain(a.name)) : -1;
    if (at < 0) continue;
    found.set(a, at);
    // Blanked rather than cut, so positions stay true.
    left = left.replaceAll(plain(a.name), (m) => ` ${"\u0000".repeat(m.length - 2)} `);
  }
  // A code is only a code when written as one: "ALS" is an app, "als" may be a word.
  for (const a of apps) {
    if (found.has(a) || a.code.length < 2) continue;
    const m = new RegExp(`(?<![\\p{L}\\p{N}])${a.code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, text.trim().length <= a.code.length ? "iu" : "u").exec(text);
    if (m) found.set(a, m.index);
  }
  return [...found].sort((x, y) => x[1] - y[1]).map(([a]) => a);
}

/** "2026-12-25" → that day, or null. */
export function readDay(s: string | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? d : null;
}
