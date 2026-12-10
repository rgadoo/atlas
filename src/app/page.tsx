import Link from "next/link";
import { getActivity, getScoreTrend, getPortfolio, getShell, getToday } from "@/lib/data";
import { BAND, ago, appHref, daysBetween, dayMonth, monthYear, plural } from "@/lib/format";
import { lastSupportDay, supportStatus } from "@/lib/scoring";
import { Avatar, Empty, Panel, Sparkline } from "@/components/ui";

export default async function PulsePage() {
  const [apps, today, trend, feed, shell] = await Promise.all([getPortfolio(), getToday(), getScoreTrend(), getActivity(undefined, 6), getShell()]);

  const scored = apps.filter((a) => a.rating.score !== null);
  const index = scored.length ? Math.round(scored.reduce((s, a) => s + a.rating.score!, 0) / scored.length) : null;
  const lastWeek = trend.length > 1 ? trend.at(-2)! : index;
  const pastEnd = apps.filter((a) => a.flags.some((f) => f.key.startsWith("ended:")));
  const cliffs = apps.filter((a) => a.flags.some((f) => f.key.startsWith("cliff:")));
  const openApps = apps.filter((a) => a.openPositions > 0);
  const people = shell.people;
  const hosting = new Set(apps.flatMap((a) => a.stack.filter((s) => s.category === "hosting").map((s) => s.name))).size;
  const areas = [...new Map(apps.map((a) => [a.area.code, a.area])).values()];

  // Technologies past or near end of support, with how many apps use them.
  const tech = new Map<string, { name: string; last: Date; status: string; apps: number }>();
  for (const a of apps)
    for (const s of a.stack.filter((x) => x.status === "current")) {
      const st = supportStatus(s, today);
      const last = lastSupportDay(s);
      if (!last || !["ended", "cliff", "security_only"].includes(st)) continue;
      const t = tech.get(s.name) ?? { name: s.name, last, status: st, apps: 0 };
      t.apps++;
      tech.set(s.name, t);
    }
  const cliffList = [...tech.values()].sort((a, b) => a.last.getTime() - b.last.getTime()).slice(0, 6);

  // Developers carrying the most apps.
  const devLoad = new Map<string, { id: string; name: string; initials: string; apps: number }>();
  for (const a of apps)
    for (const p of a.people.filter((x) => x.role === "developer" && !x.open)) {
      const d = devLoad.get(p.personId!) ?? { id: p.personId!, name: p.name, initials: p.initials, apps: 0 };
      d.apps++;
      devLoad.set(p.personId!, d);
    }
  const keyPeople = [...devLoad.values()].sort((a, b) => b.apps - a.apps).slice(0, 3);
  const maxLoad = keyPeople[0]?.apps ?? 1;

  const weekStart = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * 86_400_000);

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className="lbl mb-2">Week of {dayMonth(weekStart)}, {weekStart.getUTCFullYear()}</div>
        <h1 className="text-[34px] leading-tight font-semibold tracking-tight">Portfolio pulse</h1>
        <p className="mt-1 text-[15px] text-mute">
          {apps.length} applications · {areas.length} business areas · {people} people · {hosting} hosting platforms
        </p>
      </div>

      <div className="grid grid-cols-5 gap-4">
        <div className="panel p-4">
          <div className="lbl">Portfolio score</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-[32px] leading-none font-semibold">{index ?? "–"}</span>
            <span className="text-mute">/ 100</span>
            {index !== null && lastWeek !== null && index !== lastWeek && (
              <span className={`ml-auto text-[13px] ${index > lastWeek ? "text-active" : "text-critical"}`}>
                {index > lastWeek ? "▲" : "▼"} {Math.abs(index - lastWeek)}
              </span>
            )}
          </div>
          <div className="mt-3">
            {index === null ? (
              <span className="text-[12.5px] text-mute">No assessed apps yet</span>
            ) : (
              <Sparkline values={trend} width={140} height={24} color="var(--color-accent)" />
            )}
          </div>
        </div>
        <Link href="/applications?filter=ended" className="panel p-4 hover:border-line-2">
          <div className="lbl">Past end of support</div>
          <div className="mt-2 text-[32px] leading-none font-semibold text-critical">{pastEnd.length}</div>
          <div className="mt-2 text-[13px] leading-snug text-mute">apps on runtimes or databases vendors no longer patch</div>
        </Link>
        <Link href="/technology" className="panel p-4 hover:border-line-2">
          <div className="lbl">Support cliffs · 12 mo</div>
          <div className="mt-2 text-[32px] leading-none font-semibold text-watch">{cliffs.length}</div>
          <div className="mt-2 text-[13px] leading-snug text-mute">apps whose stack loses support within a year</div>
        </Link>
        <Link href="/people" className="panel p-4 hover:border-line-2">
          <div className="lbl">Open positions</div>
          <div className="mt-2 text-[32px] leading-none font-semibold">{shell.openPositions}</div>
          <div className="mt-2 text-[13px] leading-snug text-mute">
            across {plural(openApps.length, "app")} · {openApps.filter((a) => a.tier === 1).length} on Tier 1
          </div>
        </Link>
        <div className="panel p-4">
          <div className="lbl">Assessed</div>
          <div className="mt-2 flex items-baseline gap-1.5">
            <span className="text-[32px] leading-none font-semibold">{apps.filter((a) => a.assessment).length}</span>
            <span className="text-mute">of {apps.length}</span>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full bg-accent" style={{ width: `${(apps.filter((a) => a.assessment).length / Math.max(1, apps.length)) * 100}%` }} />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-[1fr_360px] gap-5">
        <Panel title="Portfolio map" sub="Every square is an app, coloured by score" action={<Link className="link" href="/explore">Open in Explore →</Link>}>
          {apps.length === 0 && <Empty>No applications yet. <Link href="/import" className="link">Import your inventory →</Link></Empty>}
          <div className="grid grid-cols-2 gap-3">
            {areas.map((area) => {
              const list = apps.filter((a) => a.area.code === area.code);
              return (
                <div key={area.code} className="rounded-xl border border-line bg-[#0f1216] p-3.5">
                  <div className="mb-2.5 flex items-center gap-2 text-[13.5px] font-medium">
                    <span className="dot" style={{ background: area.color }} />
                    {area.name}
                    <span className="ml-auto font-mono text-[11px] text-faint">{list.length}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((a) => (
                      <Link
                        key={a.code}
                        href={appHref(a.code)}
                        title={`${a.name} · ${a.rating.score ?? "not assessed"}`}
                        aria-label={`${a.name}: ${BAND[a.rating.band].label}${a.rating.score !== null ? `, score ${a.rating.score}` : ""}`}
                        className="size-[22px] rounded-[5px] transition-transform hover:scale-110"
                        style={{ background: BAND[a.rating.band].color }}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="mt-4 flex gap-5 text-[12.5px] text-mute">
            {(["good", "watch", "critical", "not_assessed"] as const).map((b) => (
              <span key={b} className="flex items-center gap-1.5">
                <span className="dot" style={{ background: BAND[b].color }} /> {BAND[b].label}
              </span>
            ))}
          </div>
        </Panel>

        <Panel title="Support cliffs" action={<Link className="link" href="/technology">Runway →</Link>}>
          {cliffList.length === 0 && <Empty>Nothing past or near end of support.</Empty>}
          <div className="flex flex-col gap-2">
            {cliffList.map((t) => {
              const days = daysBetween(today, t.last);
              const tone = t.status === "ended" ? "risk" : t.status === "cliff" ? "warn" : "";
              return (
                <Link
                  key={t.name}
                  href="/technology"
                  className={`flex gap-3 rounded-[10px] p-2.5 ${tone === "risk" ? "bg-[#231614]" : tone === "warn" ? "bg-[#211b12]" : "hover:bg-raise"}`}
                >
                  <div className={`w-[88px] flex-none font-mono text-[12px] leading-tight ${tone === "risk" ? "text-critical" : tone === "warn" ? "text-watch" : "text-faint"}`}>
                    {t.status === "ended" ? "ENDED" : t.status === "cliff" ? (days === 0 ? "ENDS TODAY" : `IN ${plural(days, "DAY", "DAYS")}`) : t.last.getUTCFullYear()}
                    <br />
                    {monthYear(t.last)}
                  </div>
                  <div>
                    <div className="text-[14px] font-semibold">{t.name}</div>
                    <div className="text-[12.5px] text-mute">
                      {plural(t.apps, "app")}
                      {t.status === "security_only" ? " · security fixes only" : ""}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-2 gap-5">
        <Panel title="This week">
          {feed.length === 0 && <Empty>Nothing has changed yet.</Empty>}
          <ul className="flex flex-col gap-3">
            {feed.map((f) => (
              <li key={f.id} className="flex items-start gap-3 text-[14px]">
                <span className={`dot mt-1.5 ${f.kind === "score_change" || f.kind === "alert" ? "bg-critical" : f.kind === "note" ? "bg-accent" : "bg-good"}`} />
                <span className="flex-1">
                  {f.application && !f.application.archivedAt ? (
                    <Link href={appHref(f.application.code)} className="hover:text-accent">
                      {f.summary}
                    </Link>
                  ) : (
                    f.summary
                  )}
                </span>
                <span className="font-mono text-[12px] text-faint">{ago(f.occurredAt, today)}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Key-person risk" action={<Link className="link" href="/people">People →</Link>}>
          <p className="-mt-2 mb-4 text-[13.5px] text-mute">Developers spread across the most apps</p>
          {keyPeople.length === 0 && <Empty>No developers recorded yet.</Empty>}
          <div className="flex flex-col gap-3.5">
            {keyPeople.map((p, i) => (
              <div key={p.id} className="flex items-center gap-3">
                <Avatar name={p.name} initials={p.initials} />
                <span className="w-32 text-[14px]">{p.name}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                  <div className={`h-full ${i === 0 ? "bg-critical" : "bg-watch"}`} style={{ width: `${(p.apps / maxLoad) * 90}%` }} />
                </div>
                <span className="w-14 text-right font-mono text-[12.5px]">{plural(p.apps, "app")}</span>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
