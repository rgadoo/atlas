import { getPortfolio } from "@/lib/data";
import { FACTOR_LABEL, type Factors } from "@/lib/scoring";
import { PageHeader } from "@/components/ui";
import { firstParam } from "@/lib/format";
import { ExploreView, type ExploreApp } from "./explore-view";

export default async function ExplorePage({ searchParams }: PageProps<"/explore">) {
  const sp = await searchParams;
  const apps = await getPortfolio();
  const areaCode = firstParam(sp.area)?.toUpperCase() ?? null;
  const query = firstParam(sp.q)?.slice(0, 100) ?? "";
  const data: ExploreApp[] = apps.map((a) => {
    const cur = a.stack.filter((s) => s.status === "current");
    return {
      code: a.code,
      name: a.name,
      tier: a.tier,
      score: a.rating.score,
      band: a.rating.band,
      area: a.area.name,
      areaColor: a.area.color,
      team: a.team ?? "",
      runtime: cur.find((s) => s.category === "runtime")?.family ?? "Unknown",
      host: cur.find((s) => s.category === "hosting")?.name ?? "Unknown",
      flags: a.flags.map((f) => f.label),
      factors: (Object.entries(a.rating.factors) as [keyof Factors, number | null][]).map(([k, v]) => ({ label: FACTOR_LABEL[k], value: v })),
      activity: a.activity.status,
      people: a.people.filter((p) => !p.open).map((p) => p.name),
      // Everything the search box can match: code, name, area, team, people, every technology.
      search: [a.code, a.name, a.area.name, a.team ?? "", ...a.people.map((p) => p.name), ...a.stack.map((s) => s.name)].join(" ").toLowerCase(),
    };
  });
  const areaName = areaCode ? (apps.find((a) => a.area.code.toUpperCase() === areaCode)?.area.name ?? null) : null;
  return (
    <div>
      <PageHeader eyebrow="Explore" title="Explore the portfolio" sub="Regroup every app by area, team, technology or hosting, and see where the risk clusters." />
      {/* key: a new search or area from the URL starts a fresh view instead of keeping old state. */}
      <ExploreView key={`${areaName}|${query}`} apps={data} initialArea={areaName} initialQuery={query} />
    </div>
  );
}
