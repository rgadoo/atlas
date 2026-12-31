/** What the search box offers while typing: things with a page of their own, best match first. */
import { searchWords } from "@/lib/facts/query";

export interface Thing {
  kind: "app" | "person" | "technology" | "document" | "question";
  name: string;
  /** A second line: a code, a job title, a kind. */
  sub: string;
  href: string;
  /** Other words it is known by. */
  also?: string[];
}

/** 0 = the name starts with it, 1 = a word of the name does, 2 = inside the name, 3 = known by another word; null = no. */
function rank(t: Thing, words: string[]): number | null {
  const name = t.name.toLowerCase();
  const other = [t.sub, ...(t.also ?? [])].join("\n").toLowerCase();
  if (!words.every((w) => name.includes(w) || other.includes(w))) return null;
  const all = words.join(" ");
  if (name.startsWith(all) || t.also?.some((a) => a.toLowerCase() === all)) return 0;
  if (words.every((w) => name.split(/[^\p{L}\p{N}.#+]+/u).some((p) => p.startsWith(w)))) return 1;
  return words.some((w) => name.includes(w)) ? 2 : 3;
}

export function suggest(things: readonly Thing[], q: string, each = 4): Thing[] {
  const words = searchWords(q.slice(0, 100));
  if (!words.length) return [];
  const found = things.flatMap((t) => {
    const r = rank(t, words);
    return r === null ? [] : [{ t, r }];
  });
  found.sort((a, b) => a.r - b.r || a.t.name.localeCompare(b.t.name));
  const taken = new Map<string, number>();
  const kept = found.filter(({ t }) => (taken.set(t.kind, (taken.get(t.kind) ?? 0) + 1), taken.get(t.kind)! <= each));
  // Kinds stay together, the kind with the best match first.
  const best = [...new Set(kept.map((x) => x.t.kind))];
  return best.flatMap((k) => kept.filter((x) => x.t.kind === k).map((x) => x.t));
}
