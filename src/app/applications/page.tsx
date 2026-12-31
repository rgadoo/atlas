import Link from "next/link";
import { getPortfolio, getShell, getToday, getVocab } from "@/lib/data";
import type { AppSummary } from "@/lib/portfolio";
import { appRow } from "@/lib/coverage";
import { AppCard } from "@/components/app-card";
import { AppTable, tableColumns, ViewToggle } from "@/components/app-table";
import { Empty } from "@/components/ui";
import { AdminEditLink } from "@/components/admin-edit";
import { ConfirmButton } from "@/components/form-kit";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { lower } from "@/lib/vocab";
import { archiveAppAction } from "./_forms/actions";
import { firstParam, plainParams, plural } from "@/lib/format";
import { pageTitle } from "@/lib/title";
import { FilterBar } from "@/components/filter-bar";
import { LIFECYCLE_LABEL, SOURCING_LABEL } from "@/lib/forms/apps";

/** quiet: about code activity and scores. Old links to it work, but it is not offered here. */
const FILTERS: { key: string; label: string; test: (a: AppSummary) => boolean; quiet?: true }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "tier1", label: "Most critical", test: (a) => a.tier === 1 },
  { key: "ended", label: "Outdated software", test: (a) => a.flags.some((f) => f.key.startsWith("ended:")) },
  { key: "open", label: "Open positions", test: (a) => a.openPositions > 0 },
  { key: "single-dev", label: "One developer", test: (a) => a.developers === 1 },
  { key: "no-architect", label: "No architect", test: (a) => !a.hasArchitect },
  { key: "dormant", label: "Dormant repo", test: (a) => a.activity.status === "dormant", quiet: true },
  { key: "not-assessed", label: "Not assessed", test: (a) => a.rating.band === "not_assessed", quiet: true },
];

export const generateMetadata = pageTitle((v) => v.applications);

/** Owners, support and the backup of each: the columns people come to a list of apps for. */
const LOOKS_AFTER = "role.support,backup.support,role.dev_manager,backup.dev_manager,role.business_owner,backup.business_owner";

export default async function ApplicationsPage({ searchParams }: PageProps<"/applications">) {
  const sp = await searchParams;
  const filterKey = firstParam(sp.filter) ?? "all";
  const areaParam = firstParam(sp.area)?.toUpperCase() ?? null;
  const tech = firstParam(sp.tech) ?? null;
  const list = firstParam(sp.view) === "list";
  const [apps, today, v] = await Promise.all([getPortfolio(), getToday(), getVocab()]);
  const shell = await getShell();
  const filter = FILTERS.find((f) => f.key === filterKey) ?? FILTERS[0]!;
  const area = areaParam ? (shell.areas.find((a) => a.code.toUpperCase() === areaParam) ?? null) : null;
  const lifecycle = firstParam(sp.lifecycle) ?? "";
  const sourcing = firstParam(sp.sourcing) ?? "";
  const person = firstParam(sp.person) ?? "";
  const text = (firstParam(sp.q) ?? "").trim().slice(0, 80);
  const has = (a: AppSummary) => [a.name, a.code, a.description, a.team ?? "", ...a.people.map((p) => p.name), ...a.stack.map((s) => s.name)].join("\n").toLowerCase();
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const tests: Record<string, (a: AppSummary) => boolean> = {
    text: (a) => words.every((w) => has(a).includes(w)),
    area: (a) => !areaParam || a.area.code.toUpperCase() === areaParam,
    // Apps running this technology now (planned upgrade targets don't count).
    tech: (a) => !tech || a.stack.some((s) => s.name === tech && s.status === "current"),
    lifecycle: (a) => !lifecycle || a.lifecycle === lifecycle,
    sourcing: (a) => !sourcing || a.sourcing === sourcing,
    person: (a) => !person || a.people.some((p) => p.personId === person),
  };
  /** Apps passing every filter but one: what choosing in that one would leave. */
  const without = (key: string) => apps.filter((a) => filter.test(a) && Object.entries(tests).every(([k, test]) => k === key || test(a)));
  const inArea = apps.filter((a) => Object.values(tests).every((test) => test(a)));
  const count = (key: string, test: (a: AppSummary) => boolean) => without(key).filter(test).length;
  const areaOptions = [...new Map(apps.map((a) => [a.area.code, a.area])).values()].sort((x, y) => x.name.localeCompare(y.name)).map((ar) => ({ value: ar.code, label: ar.name, count: count("area", (a) => a.area.code === ar.code) }));
  const lifecycleOptions = Object.entries(LIFECYCLE_LABEL).map(([value, label]) => ({ value, label, count: count("lifecycle", (a) => a.lifecycle === value) })).filter((o) => o.count || o.value === lifecycle);
  const sourcingOptions = Object.entries(SOURCING_LABEL).map(([value, label]) => ({ value, label, count: count("sourcing", (a) => a.sourcing === value) })).filter((o) => o.count || o.value === sourcing);
  const people = new Map<string, { name: string; apps: Set<string> }>();
  for (const a of without("person")) for (const p of a.people) if (p.personId) (people.get(p.personId) ?? people.set(p.personId, { name: p.name, apps: new Set() }).get(p.personId)!).apps.add(a.code);
  const personOptions = [...people].sort((x, y) => x[1].name.localeCompare(y[1].name)).map(([value, p]) => ({ value, label: p.name, count: p.apps.size }));
  const rows = new Map(inArea.map((a) => [a.code, appRow(a, today)]));
  const shown = inArea
    .filter(filter.test)
    .sort((a, b) => (a.tier ?? 9) - (b.tier ?? 9) || a.name.localeCompare(b.name));
  const areas = [...new Map(shown.map((a) => [a.area.code, a.area])).values()];
  const cols = tableColumns(shown.map((a) => rows.get(a.code)!));
  /** This page with one parameter changed (null removes it) and the others kept. */
  const href = (change: { filter?: string | null; area?: string | null; tech?: string | null; view?: string | null }) => {
    const next = { filter: filter.key === "all" ? null : filter.key, area: areaParam, tech, view: list ? "list" : null, lifecycle: lifecycle || null, sourcing: sourcing || null, person: person || null, q: text || null, ...change };
    const q = new URLSearchParams(Object.entries(next).filter((e): e is [string, string] => !!e[1] && e[1] !== "all"));
    return q.size ? `/applications?${q}` : "/applications";
  };
  // A filter that matches every app or none says nothing; it is shown only while selected.
  const filters = FILTERS.map((f) => ({ ...f, n: inArea.filter(f.test).length })).filter((f) => f.key === "all" || f.key === filter.key || (!f.quiet && f.n > 0 && f.n < inArea.length));

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end gap-4">
        <div>
          <div className="lbl mb-2">Portfolio</div>
          <h1 className="text-[28px] leading-tight sm:text-[34px] font-semibold tracking-tight">
            {v.applications} <span className="text-faint">{shown.length}</span>
          </h1>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="text-[13px] text-mute">Most critical first</span>
          <ViewToggle list={list} boardHref={href({ view: null })} listHref={href({ view: "list" })} boardLabel="Cards" />
          <a href={`/find/export?${new URLSearchParams({ cols: "area,tier,lifecycle,role.support,backup.support,role.dev_manager,backup.dev_manager,role.business_owner,backup.business_owner,role.developer,tech,support,attention,score", codes: shown.map((a) => a.code).join(",") })}`} download className="btn">Download</a>
          <Link href={`/find?${new URLSearchParams([...(area ? [["f", `area~is~${area.name}`]] : []), ["cols", LOOKS_AFTER]])}`} className="link text-[13px]">Who looks after what →</Link>
          <Link href={`/find?${new URLSearchParams([...(area ? [["f", `area~is~${area.name}`]] : []), ["cols", "area,repository_url,pipeline_url,hosting"]])}`} className="link text-[13px]">Code and build links →</Link>
          <AdminEditLink href="/applications/new" label={`+ Add ${lower(v.application)}`} />
        </div>
      </div>

      <FilterBar
        params={plainParams(sp)}
        search={{ key: "q", placeholder: "Find by name, person or technology", value: text }}
        shown={`${plural(shown.length, "app")} of ${apps.length}`}
        filters={[
          { key: "area", label: v.businessArea, options: areaOptions, value: area?.code ?? firstParam(sp.area) ?? "" },
          { key: "lifecycle", label: "Lifecycle", options: lifecycleOptions, value: lifecycle },
          { key: "sourcing", label: "Built by", options: sourcingOptions, value: sourcing },
          { key: "person", label: "Person", options: personOptions, value: person },
        ]}
      />
      <div className="mb-6 flex gap-2 max-sm:-mx-4 max-sm:overflow-x-auto max-sm:bg-none max-sm:px-4 max-sm:pb-1 sm:flex-wrap [&>*]:flex-none">
        {areaParam && !area && (
          <Link href={href({ area: null })} className="chip chip-accent" aria-label={`Remove area filter ${areaParam}`}>
            Unknown area “{areaParam}” ×
          </Link>
        )}
        {tech && (
          <Link href={href({ tech: null })} className="chip chip-accent" aria-label={`Remove technology filter ${tech}`}>
            {tech} ×
          </Link>
        )}
        {filters.map((f) => {
          const on = f.key === filter.key;
          return (
            <Link key={f.key} href={href({ filter: f.key })} aria-current={on ? "true" : undefined} className={`chip px-3 py-1.5 text-[12.5px] ${on ? "!border-ink !bg-ink !text-bg" : "hover:border-faint"}`}>
              {f.label} · {f.n}
            </Link>
          );
        })}
      </div>

      {apps.length === 0 && <Empty>No {lower(v.applications)} yet. <Link href="/data" className="link">Add your list →</Link></Empty>}
      {apps.length > 0 && shown.length === 0 && <Empty>No apps match this filter.</Empty>}
      <div className="flex flex-col gap-8">
        {areas.map((area) => {
          const inGroup = shown.filter((a) => a.area.code === area.code);
          return (
            <section key={area.code}>
              <div className="mb-3 flex items-baseline gap-3">
                <span className="dot" style={{ background: area.color }} />
                <h2 className="text-[18px] font-semibold">{area.name}</h2>
                <span className="text-[13px] text-mute">
                  {plural(inGroup.length, "app")}
                </span>
                <span className="ml-auto flex gap-4 text-[13px]">
                  <Link href={`/people?area=${encodeURIComponent(area.code)}`} className="link">Its {lower(v.people)}</Link>
                  <Link href={`/technology?area=${encodeURIComponent(area.code)}`} className="link">Its {lower(v.technology)}</Link>
                  <Link href={`/explore?area=${encodeURIComponent(area.code)}`} className="link">Explore it</Link>
                </span>
              </div>
              {list ? (
                <AppTable rows={inGroup.map((a) => rows.get(a.code)!)} showArea={false} cols={cols} vocab={v} />
              ) : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
                  {inGroup.map((a) => (
                    <AppCard key={a.code} app={a} v={v} />
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>
      <Archived />
    </div>
  );
}

/** Apps taken out of use, with a way back. Only while editing is on. */
async function Archived() {
  if (!(await isAdmin())) return null;
  const apps = await prisma.application.findMany({ where: { archivedAt: { not: null } }, select: { id: true, code: true, name: true }, orderBy: { name: "asc" } });
  if (!apps.length) return null;
  return (
    <details className="panel mt-8 p-5">
      <summary className="cursor-pointer text-[15px] font-semibold">Archived ({apps.length})</summary>
      <ul className="mt-3">
        {apps.map((a) => (
          <li key={a.id} className="flex items-center gap-3 border-t border-line py-2.5 text-[14px]">
            <span className="font-mono text-[12.5px] text-code-ink">{a.code}</span>
            <span className="flex-1">{a.name}</span>
            <ConfirmButton action={archiveAppAction} fields={{ id: a.id, archive: "no" }} label="Bring back" />
          </li>
        ))}
      </ul>
    </details>
  );
}
