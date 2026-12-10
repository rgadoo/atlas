import Link from "next/link";
import { getPortfolio, getToday } from "@/lib/data";
import type { AppSummary } from "@/lib/portfolio";
import { appRow, appSupport, byAttention, coverage } from "@/lib/coverage";
import { AppCard } from "@/components/app-card";
import { AppTable, tableColumns, ViewToggle } from "@/components/app-table";
import { Empty } from "@/components/ui";
import { firstParam, plural } from "@/lib/format";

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
  const [apps, today] = await Promise.all([getPortfolio(), getToday()]);
  const cov = coverage(apps);
  const filter = FILTERS.find((f) => f.key === filterKey) ?? FILTERS[0]!;
  const area = areaParam ? (apps.find((a) => a.area.code.toUpperCase() === areaParam)?.area ?? null) : null;
  const inArea = apps
    .filter((a) => !areaParam || a.area.code.toUpperCase() === areaParam)
    // Apps running this technology now (planned upgrade targets don't count).
    .filter((a) => !tech || a.stack.some((s) => s.name === tech && s.status === "current"));
  const rows = new Map(inArea.map((a) => [a.code, appRow(a, today)]));
  // Scores only order the list once enough apps have one; until then, what needs attention first.
  const shown = inArea
    .filter(filter.test)
    .sort((a, b) => (cov.scoreReady ? (a.rating.score ?? 101) - (b.rating.score ?? 101) : 0) || byAttention(rows.get(a.code)!, rows.get(b.code)!));
  const areas = [...new Map(shown.map((a) => [a.area.code, a.area])).values()];
  const cols = tableColumns(shown.map((a) => rows.get(a.code)!));
  /** This page with one parameter changed (null removes it) and the others kept. */
  const href = (change: { filter?: string | null; area?: string | null; tech?: string | null; view?: string | null }) => {
    const next = { filter: filter.key === "all" ? null : filter.key, area: areaParam, tech, view: list ? "list" : null, ...change };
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
          <h1 className="text-[34px] leading-tight font-semibold tracking-tight">
            Applications <span className="text-faint">{shown.length}</span>
          </h1>
        </div>
        <div className="ml-auto flex items-center gap-4">
          <span className="text-[13px] text-mute">{cov.scoreReady ? "Lowest score first" : "Out of support first"}</span>
          <ViewToggle list={list} boardHref={href({ view: null })} listHref={href({ view: "list" })} boardLabel="Cards" />
        </div>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        {areaParam && (
          <Link href={href({ area: null })} className="chip chip-accent" aria-label={`Remove area filter ${area?.name ?? areaParam}`}>
            {area?.name ?? `Unknown area “${areaParam}”`} ×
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

      {apps.length === 0 && <Empty>No applications yet. <Link href="/import" className="link">Import your inventory →</Link></Empty>}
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
                <AppTable rows={inGroup.map((a) => rows.get(a.code)!)} showArea={false} cols={cols} />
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
    </div>
  );
}
