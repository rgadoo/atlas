/**
 * What is worth filling next. Not everything that is empty: only what stops Atlas answering a question people
 * really ask, and for each the quickest way to fill it, best as one sheet somebody already keeps.
 */
import { callOrder, uncovered } from "@/lib/contacts";
import type { AppSummary } from "@/lib/portfolio";
import { plural } from "@/lib/format";
import { lower, roleLabel, type Vocab } from "@/lib/vocab";

export type Gap = { key: string; title: string; missing: string; how: string; href: string; cta: string };

export function gaps(apps: readonly AppSummary[], coverDays: number, v: Vocab): Gap[] {
  if (!apps.length) return [];
  const many = lower(v.applications);
  const of = (n: number) => `${n} of ${apps.length} ${many}`;
  const callers = new Map(apps.flatMap((a) => callOrder(a.people).slice(0, 2)).map((p) => [p.personId!, p]));
  const silent = [...callers.values()].filter((p) => !p.phone).length;
  const nobody = apps.filter((a) => !callOrder(a.people).length).length;
  const alone = apps.filter((a) => uncovered(a.people).includes("support") || uncovered(a.people).includes("dev_manager")).length;
  const bare = apps.filter((a) => !a.description.trim()).length;
  const stackless = apps.filter((a) => !a.stack.some((s) => s.status === "current")).length;
  const support = lower(roleLabel(v, "support"));
  const list: [boolean, Gap][] = [
    [nobody > 0, { key: "nobody", title: "Who looks after it", missing: `${of(nobody)} name nobody to call`, how: `A sheet with the ${lower(v.application)} name and a ${support} or manager column fills this in one go.`, href: "/import", cta: "Upload the sheet" }],
    [silent > 0, { key: "phones", title: "Phone numbers", missing: `${plural(silent, "person", "people")} you would call ${silent === 1 ? "has" : "have"} no number`, how: "Any staff list with names and phone numbers will do. Atlas picks out the people it needs and ignores the rest.", href: "/import", cta: "Upload a staff list" }],
    [coverDays === 0, { key: "cover", title: "Holiday and weekend cover", missing: "No coming day is loaded", how: "Upload the sheet you already keep: one row per person, a yes or no for each date.", href: "/import", cta: "Upload the sheet" }],
    [bare > 0, { key: "purpose", title: "What it does", missing: `${of(bare)} have no description`, how: "One plain sentence each. Type them in one list, or paste a column from Excel.", href: "/data/type?field=description", cta: "Type them in" }],
    [alone > 0, { key: "backup", title: "A backup", missing: `${of(alone)} have one person and nobody behind them`, how: `Add a “${roleLabel(v, "support")} backup” column to your sheet and upload it again.`, href: "/import", cta: "Upload a newer copy" }],
    [stackless > 0, { key: "stack", title: "What it is built with", missing: `${of(stackless)} have no technology recorded`, how: "A Tech stack column, such as “.NET 8, SQL Server 2019”, also brings in the dates support ends.", href: "/import", cta: "Upload the sheet" }],
  ];
  return list.flatMap(([on, g]) => (on ? [g] : []));
}
