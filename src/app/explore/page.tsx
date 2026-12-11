import { getPortfolio, getToday, getVocab } from "@/lib/data";
import { FACTOR_LABEL, type Factors } from "@/lib/scoring";
import { appRow, coverage } from "@/lib/coverage";
import { PageHeader } from "@/components/ui";
import { firstParam } from "@/lib/format";
import { ExploreView, type ExploreApp } from "./explore-view";

export default async function ExplorePage({ searchParams }: PageProps<"/explore">) {
  const sp = await searchParams;
  const [apps, today, v] = await Promise.all([getPortfolio(), getToday(), getVocab()]);
  const cov = coverage(apps);
  const areaCode = firstParam(sp.area)?.toUpperCase() ?? null;
  const query = firstParam(sp.q)?.slice(0, 100) ?? "";
  const data: ExploreApp[] = apps.map((a) => {
    const cur = a.stack.filter((s) => s.status === "current");
    const missing = [
      a.people.some((p) => !p.open && p.role === "dev_manager") ? null : "dev manager",
      a.hasArchitect ? null : "architect",
      a.developers ? null : "developers",
      cur.length ? null : "tech stack",
      a.links.repository ? null : "repository",
    ].filter((x): x is string => x !== null);
    return {
      row: appRow(a, today),
      team: a.team ?? "",
      runtime: cur.find((s) => s.category === "runtime")?.family ?? "",
      host: cur.find((s) => s.category === "hosting")?.name ?? "",
      flags: a.flags.map((f) => ({ label: f.label, tone: f.tone })),
      factors: (Object.entries(a.rating.factors) as [keyof Factors, number | null][]).map(([k, v]) => ({ label: FACTOR_LABEL[k], value: v })),
      missing,
      // Everything the search box can match: code, name, area, team, people, every technology.
      search: [a.code, a.name, a.area.name, a.team ?? "", ...a.people.map((p) => p.name), ...a.stack.map((s) => s.name)].join(" ").toLowerCase(),
    };
  });
  const areaName = areaCode ? (apps.find((a) => a.area.code.toUpperCase() === areaCode)?.area.name ?? null) : null;
  return (
    <div>
      <PageHeader eyebrow="Explore" title="Explore the portfolio" sub="Every app as a bubble, grouped and coloured by what Atlas knows." />
      {apps.length === 0 ? (
        <p className="rounded-[14px] border border-dashed border-line-2 p-6 text-[14px] text-mute">No applications yet. Import your inventory to see them here.</p>
      ) : (
        // key: a new search or area from the URL starts a fresh view instead of keeping old state.
        <ExploreView key={`${areaName}|${query}`} apps={data} initialArea={areaName} initialQuery={query} scoreReady={cov.scoreReady} hasTeams={apps.some((a) => a.team)} vocab={v} />
      )}
    </div>
  );
}
