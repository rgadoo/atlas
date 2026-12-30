import Link from "next/link";
import { getPortfolio, getToday, getVocab } from "@/lib/data";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { lastSupportDay, supportStatus } from "@/lib/scoring";
import { monthYear, daysBetween, plainParams, plural } from "@/lib/format";
import { FilterBar } from "@/components/filter-bar";
import { Runway } from "@/components/runway";
import { PageHeader } from "@/components/ui";
import { AdminEditLink } from "@/components/admin-edit";

/** Every category belongs to exactly one group, so every dated technology gets a row. */
const GROUPS = [
  { label: "Runtimes", cats: ["runtime", "data_access"] },
  { label: "Frameworks, languages & tools", cats: ["framework", "language", "tool"] },
  { label: "Databases", cats: ["database"] },
  { label: "Servers & hosting", cats: ["os", "hosting"] },
];

/** Support filter: each choice covers one or more support statuses. */
const SUPPORT = [
  { value: "ended", label: "Out of support", statuses: ["ended"] },
  { value: "cliff", label: "Ending within 12 months", statuses: ["cliff"] },
  { value: "supported", label: "Supported", statuses: ["full", "security_only"] },
  { value: "undated", label: "No end date", statuses: ["note", "unknown"] },
] as const;

export default async function TechnologyPage({ searchParams }: PageProps<"/technology">) {
  const sp = plainParams(await searchParams);
  const [allApps, today, v, admin] = await Promise.all([getPortfolio(), getToday(), getVocab(), isAdmin()]);
  const techs = await prisma.technology.findMany({ orderBy: [{ family: "asc" }, { name: "asc" }] });

  // Filters: which apps count (area), which groups and support states show.
  const fArea = sp.area?.toUpperCase() ?? "";
  const apps = allApps.filter((a) => !fArea || a.area.code.toUpperCase() === fArea);
  const fGroup = GROUPS.some((g) => g.label === sp.group) ? sp.group! : "";
  const fSupport = SUPPORT.find((s) => s.value === sp.support) ?? null;
  const keep = (t: (typeof techs)[number]) => (!fGroup || GROUPS.find((g) => g.label === fGroup)!.cats.includes(t.category)) && (!fSupport || (fSupport.statuses as readonly string[]).includes(supportStatus(t, today)));
  const appsHref = (name: string) => `/applications?tech=${encodeURIComponent(name)}${fArea ? `&area=${encodeURIComponent(fArea)}` : ""}`;

  const usage = new Map<string, Set<string>>();
  const targets = new Set<string>();
  for (const a of apps)
    for (const s of a.stack) {
      if (s.status === "target") targets.add(s.id);
      else {
        if (!usage.has(s.id)) usage.set(s.id, new Set());
        usage.get(s.id)!.add(a.code);
      }
    }
  const inUse = techs.filter((t) => usage.has(t.id) || targets.has(t.id));
  const used = inUse.filter(keep);
  const unused = admin && !fArea ? techs.filter((t) => !usage.has(t.id) && !targets.has(t.id) && keep(t)) : [];
  const areaOptions = [...new Map(allApps.map((a) => [a.area.code, a.area])).values()].sort((x, y) => x.name.localeCompare(y.name)).map((ar) => ({ value: ar.code, label: ar.name }));

  const endedTech = inUse.filter((t) => usage.has(t.id) && supportStatus(t, today) === "ended");
  const endedApps = new Set(endedTech.flatMap((t) => [...usage.get(t.id)!]));
  const cliffTech = inUse.filter((t) => usage.has(t.id) && supportStatus(t, today) === "cliff");
  const cliffApps = new Set(cliffTech.flatMap((t) => [...usage.get(t.id)!]));
  const common = inUse.filter((t) => t.category !== "hosting" && usage.has(t.id)).sort((a, b) => usage.get(b.id)!.size - usage.get(a.id)!.size)[0];
  const undated = used.filter((t) => !lastSupportDay(t));

  return (
    <div>
      <PageHeader eyebrow={v.technology} title="Support runway" sub="Every technology in the portfolio against its vendor support dates. Click a name for its details, or a count for the apps." right={<AdminEditLink href="/technology/new" label="+ Add technology" />} />
      <FilterBar
        params={sp}
        filters={[
          { key: "area", label: v.businessArea, options: areaOptions, value: areaOptions.find((o) => o.value.toUpperCase() === fArea)?.value ?? sp.area ?? "" },
          { key: "group", label: "Kind", options: GROUPS.map((g) => ({ value: g.label, label: g.label, count: inUse.filter((t) => g.cats.includes(t.category)).length })), value: fGroup },
          { key: "support", label: "Support", options: SUPPORT.map((s) => ({ value: s.value, label: s.label, count: inUse.filter((t) => (s.statuses as readonly string[]).includes(supportStatus(t, today))).length })), value: fSupport?.value ?? "" },
        ]}
        shown={`${plural(used.length, "technology", "technologies")} of ${inUse.length}`}
      />

      <div className="mb-5 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="panel bg-gradient-to-br from-risk-soft to-panel p-5">
          <div className="lbl">Out of support now</div>
          <div className="mt-2 text-[15px] text-ink-2"><span className="mr-1 text-[32px] font-semibold text-ink">{endedApps.size}</span> {endedApps.size === 1 ? "app" : "apps"} on {plural(endedTech.length, "technology", "technologies")}</div>
        </div>
        <div className="panel bg-gradient-to-br from-warn-soft to-panel p-5">
          <div className="lbl">Cliff in the next 12 months</div>
          <div className="mt-2 text-[15px] text-ink-2"><span className="mr-1 text-[32px] font-semibold text-ink">{cliffApps.size}</span> {cliffApps.size === 1 ? "app" : "apps"} · {cliffTech.map((t) => t.name).join(", ") || "none"}</div>
        </div>
        <div className="panel p-5">
          <div className="lbl">Most common</div>
          {common && <div className="mt-2 text-[15px] text-mute"><span className="mr-2 text-[28px] font-semibold text-ink">{common.name}</span>{plural(usage.get(common.id)!.size, "app")}</div>}
        </div>
      </div>

      <section className="panel p-5 sm:p-6">
        <div className="mb-3 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-mute">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-bar-ok" />Full support</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm" style={{ background: "repeating-linear-gradient(135deg,#d99a2b 0 4px,#6b4a14 4px 8px)" }} />Security fixes only</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-bar-end" />Already ended</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm border border-dashed border-accent" />Upgrade target</span>
        </div>
        {(fArea || fGroup || fSupport) && !used.some((t) => lastSupportDay(t)) && <p className="mt-4 text-[13.5px] text-mute">No dated technology matches these filters.</p>}
        {GROUPS.map((g) => {
          const rows = used.filter((t) => g.cats.includes(t.category) && lastSupportDay(t));
          if (!rows.length) return null;
          return (
            <div key={g.label} className="mt-4">
              <div className="lbl mb-1">{g.label}</div>
              <Runway
                today={today}
                from={today.getUTCFullYear() - 4}
                to={today.getUTCFullYear() + 5}
                labelWidth={230}
                rightWidth={250}
                rows={rows.map((t) => {
                  const n = usage.get(t.id)?.size ?? 0;
                  const isTarget = !usage.has(t.id) && targets.has(t.id);
                  const last = lastSupportDay(t);
                  const st = supportStatus(t, today);
                  return {
                    ...t,
                    key: t.id,
                    href: `/technology/${t.id}`,
                    target: isTarget,
                    name: isTarget ? `${t.name} · target` : t.name,
                    sub: isTarget ? "recommended upgrade" : undefined,
                    right: (
                      <Link href={appsHref(t.name)} className="hover:underline">
                        {n ? `${plural(n, "app")} · ` : ""}
                        {st === "ended" ? `Ended ${monthYear(last!)}` : st === "cliff" ? (daysBetween(today, last!) === 0 ? "Ends today" : `${plural(daysBetween(today, last!), "day")} left`) : st === "note" ? t.supportNote : st === "unknown" ? "Confirm vendor support" : isTarget ? `to ${monthYear(last!)}` : t.supportEnd && t.supportEnd < today ? `Extended to ${last!.getUTCFullYear()}` : `to ${monthYear(last!)}`}
                      </Link>
                    ),
                  };
                })}
              />
            </div>
          );
        })}
      </section>

      <section className="panel mt-5 p-5">
        <h2 className="mb-3 text-[17px] font-semibold">No fixed end date</h2>
        {undated.length === 0 && <p className="text-[13.5px] text-mute">Every technology in use has vendor dates.</p>}
        <div className="flex flex-wrap gap-2">
          {undated.map((t) => (
            <Link key={t.id} href={`/technology/${t.id}`} className="chip hover:border-faint">
              {t.name} · {usage.has(t.id) ? plural(usage.get(t.id)!.size, "app") : "upgrade target"} <span className="text-faint">· {t.supportNote ?? "confirm vendor support"}</span>
            </Link>
          ))}
        </div>
      </section>
      {unused.length > 0 && (
        <details className="panel mt-5 p-5">
          <summary className="cursor-pointer text-[15px] font-semibold">Known, but on no app ({unused.length})</summary>
          <div className="mt-3 flex flex-wrap gap-2">
            {unused.map((t) => (
              <Link key={t.id} href={`/technology/${t.id}`} className="chip hover:border-faint">{t.name}</Link>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
