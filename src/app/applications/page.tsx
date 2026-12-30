import Link from "next/link";
import { getPortfolio, getShell, getToday, getVocab } from "@/lib/data";
import type { AppSummary } from "@/lib/portfolio";
import { appRow, appSupport, byAttention, coverage } from "@/lib/coverage";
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
import { FilterBar } from "@/components/filter-bar";
import { LIFECYCLE_LABEL, SOURCING_LABEL } from "@/lib/forms/apps";

const FILTERS: { key: string; label: string; test: (a: AppSummary) => boolean; tone?: string }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "tier1", label: "Tier 1", test: (a) => a.tier === 1 },
  { key: "ended", label: "Out of support", test: (a) => a.flags.some((f) => f.key.startsWith("ended:")), tone: "bg-critical" },
  { key: "open", label: "Open positions", test: (a) => a.openPositions > 0, tone: "bg-watch" },
  { key: "single-dev", label: "Single developer", test: (a) => a.developers === 1, tone: "bg-critical" },
  { key: "no-architect", label: "No architect", test: (a) => !a.hasArchitect },
  { key: "dormant", label: "Dormant repo", test: (a) => a.activity.status === "dormant" },
  { key: "not-assessed", label: "Not assessed", test: (a) => a.rating.band === "not_assessed", tone: "bg-na" },
];

export default async function ApplicationsPage({ searchParams }: PageProps<"/applications">) {
  const sp = await searchParams;
  const filterKey = firstParam(sp.filter) ?? "all";
  const areaParam = firstParam(sp.area)?.toUpperCase() ?? null;
  const tech = firstParam(sp.tech) ?? null;
  const list = firstParam(sp.view) === "list";
  const [apps, today, v] = await Promise.all([getPortfolio(), getToday(), getVocab()]);
  const shell = await getShell();
  const cov = coverage(apps);
  const filter = FILTERS.find((f) => f.key === filterKey) ?? FILTERS[0]!;
  const area = areaParam ? (shell.areas.find((a) => a.code.toUpperCase() === areaParam) ?? null) : null;
  const lifecycle = firstParam(sp.lifecycle) ?? "";
  const sourcing = firstParam(sp.sourcing) ?? "";
  const person = firstParam(sp.person) ?? "";
  const inArea = apps
    .filter((a) => !areaParam || a.area.code.toUpperCase() === areaParam)
    // Apps running this technology now (planned upgrade targets don't count).
    .filter((a) => !tech || a.stack.some((s) => s.name === tech && s.status === "current"))
    .filter((a) => (!lifecycle || a.lifecycle === lifecycle) && (!sourcing || a.sourcing === sourcing) && (!person || a.people.some((p) => p.personId === person)));
  // Filter choices, with how many apps each would show.
  const count = (test: (a: AppSummary) => boolean) => apps.filter(test).length;
  const areaOptions = [...new Map(apps.map((a) => [a.area.code, a.area])).values()].sort((x, y) => x.name.localeCompare(y.name)).map((ar) => ({ value: ar.code, label: ar.name, count: count((a) => a.area.code === ar.code) }));
  const lifecycleOptions = Object.entries(LIFECYCLE_LABEL).map(([value, label]) => ({ value, label, count: count((a) => a.lifecycle === value) })).filter((o) => o.count || o.value === lifecycle);
  const sourcingOptions = Object.entries(SOURCING_LABEL).map(([value, label]) => ({ value, label, count: count((a) => a.sourcing === value) })).filter((o) => o.count || o.value === sourcing);
  const people = new Map<string, { name: string; apps: Set<string> }>();
  for (const a of apps) for (const p of a.people) if (p.personId) (people.get(p.personId) ?? people.set(p.personId, { name: p.name, apps: new Set() }).get(p.personId)!).apps.add(a.code);
  const personOptions = [...people].sort((x, y) => x[1].name.localeCompare(y[1].name)).map(([value, p]) => ({ value, label: p.name, count: p.apps.size }));
  const rows = new Map(inArea.map((a) => [a.code, appRow(a, today)]));
  // Scores only order the list once enough apps have one; until then, what needs attention first.
  const shown = inArea
    .filter(filter.test)
    .sort((a, b) => (cov.scoreReady ? (a.rating.score ?? 101) - (b.rating.score ?? 101) : 0) || byAttention(rows.get(a.code)!, rows.get(b.code)!));
  const areas = [...new Map(shown.map((a) => [a.area.code, a.area])).values()];
  const cols = tableColumns(shown.map((a) => rows.get(a.code)!));
  /** This page with one parameter changed (null removes it) and the others kept. */
  const href = (change: { filter?: string | null; area?: string | null; tech?: string | null; view?: string | null }) => {
    const next = { filter: filter.key === "all" ? null : filter.key, area: areaParam, tech, view: list ? "list" : null, lifecycle: lifecycle || null, sourcing: sourcing || null, person: person || null, ...change };
    const q = new URLSearchParams(Object.entries(next).filter((e): e is [string, string] => !!e[1] && e[1] !== "all"));
    return q.size ? `/applications?${q}` : "/applications";
  };
  // A filter that matches every app or none says nothing; it is shown only while selected.
  const filters = FILTERS.map((f) => ({ ...f, n: inArea.filter(f.test).length })).filter((f) => f.key === "all" || f.key === filter.key || (f.n > 0 && f.n < inArea.length));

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
          <span className="text-[13px] text-mute">{cov.scoreReady ? "Lowest score first" : "Out of support first"}</span>
          <ViewToggle list={list} boardHref={href({ view: null })} listHref={href({ view: "list" })} boardLabel="Cards" />
          <AdminEditLink href="/applications/new" label={`+ Add ${lower(v.application)}`} />
        </div>
      </div>

      <FilterBar
        params={plainParams(sp)}
        filters={[
          { key: "area", label: v.businessArea, options: areaOptions, value: area?.code ?? firstParam(sp.area) ?? "" },
          { key: "lifecycle", label: "Lifecycle", options: lifecycleOptions, value: lifecycle },
          { key: "sourcing", label: "Built by", options: sourcingOptions, value: sourcing },
          { key: "person", label: "Person", options: personOptions, value: person },
        ]}
      />
      <div className="mb-6 flex flex-wrap gap-2">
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
              {f.tone && <span className={`dot ${f.tone}`} />}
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
          const scored = inGroup.filter((a) => a.rating.score !== null);
          const avg = cov.scoreReady && scored.length ? Math.round(scored.reduce((s, a) => s + a.rating.score!, 0) / scored.length) : null;
          return (
            <section key={area.code}>
              <div className="mb-3 flex items-baseline gap-3">
                <span className="dot" style={{ background: area.color }} />
                <h2 className="text-[18px] font-semibold">{area.name}</h2>
                <span className="text-[13px] text-mute">
                  {plural(inGroup.length, "app")}
                  {avg !== null ? ` · avg score ${avg}` : ""}
                </span>
                <Link href={`/explore?area=${encodeURIComponent(area.code)}`} className="link ml-auto text-[13px]">
                  Explore this area →
                </Link>
              </div>
              {list ? (
                <AppTable rows={inGroup.map((a) => rows.get(a.code)!)} showArea={false} cols={cols} vocab={v} />
              ) : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
                  {inGroup.map((a) => (
                    <AppCard key={a.code} app={a} support={appSupport(a, today).band} />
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
