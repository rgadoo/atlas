import Link from "next/link";
import type { ReactNode } from "react";
import { getActivity, getFacts, getSavedViews, getScoreTrend, getPortfolio, getShell, getToday, getVocab } from "@/lib/data";
import { STARTERS } from "@/lib/facts/fields";
import { ask, fromQuery } from "@/lib/facts/query";
import { BAND, ago, appHref, daysBetween, dayMonth, firstParam, monthYear, plural } from "@/lib/format";
import { lastSupportDay, supportStatus } from "@/lib/scoring";
import { appRow, appSupport, byAttention, coverage, SUPPORT_BAND } from "@/lib/coverage";
import { AppTable, ViewToggle } from "@/components/app-table";
import { Avatar, Empty, Panel, Sparkline } from "@/components/ui";
import type { AppSummary } from "@/lib/portfolio";
import { count, lower, roleLabel, type Vocab } from "@/lib/vocab";

export default async function PulsePage({ searchParams }: PageProps<"/">) {
  const sp = await searchParams;
  const list = firstParam(sp.view) === "list";
  const [apps, today, trend, feedAll, shell, v] = await Promise.all([getPortfolio(), getToday(), getScoreTrend(), getActivity(undefined, 60), getShell(), getVocab()]);

  if (apps.length === 0) return <Welcome />;

  const cov = coverage(apps);
  const scored = apps.filter((a) => a.rating.score !== null);
  const index = cov.scoreReady ? Math.round(scored.reduce((s, a) => s + a.rating.score!, 0) / scored.length) : null;
  const lastWeek = trend.length > 1 ? trend.at(-2)! : index;
  const support = new Map(apps.map((a) => [a.code, appSupport(a, today)]));
  const pastEnd = apps.filter((a) => support.get(a.code)!.band === "ended");
  const cliffs = apps.filter((a) => a.flags.some((f) => f.key.startsWith("cliff:")));
  const openApps = apps.filter((a) => a.openPositions > 0);
  const tier1 = apps.filter((a) => a.tier === 1);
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
  // What just lost support first, then what loses it soonest, then what only gets security fixes.
  const rank = { ended: 0, cliff: 1, security_only: 2 } as Record<string, number>;
  const cliffList = [...tech.values()]
    .sort((a, b) => rank[a.status]! - rank[b.status]! || (a.status === "ended" ? b.last.getTime() - a.last.getTime() : a.last.getTime() - b.last.getTime()))
    .slice(0, 6);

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

  // An import writes one line per app plus a summary: show the summary only.
  const runOf = (d: unknown) => (d && typeof d === "object" && "runId" in d ? String((d as { runId: unknown }).runId) : null);
  const summarised = new Set(feedAll.filter((f) => f.kind === "import" && !f.applicationId).map((f) => runOf(f.detail)));
  const feed = feedAll.filter((f) => !(f.kind === "import" && f.applicationId && summarised.has(runOf(f.detail)))).slice(0, 6);

  const weekStart = new Date(today.getTime() - ((today.getUTCDay() + 6) % 7) * 86_400_000);
  const sub = [count(apps.length, v.application, v.applications), count(areas.length, v.businessArea, v.businessAreas), shell.people === 1 ? "1 person" : `${shell.people} ${lower(v.people)}`, hosting ? plural(hosting, "hosting platform") : null].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <div className="lbl mb-2">Week of {dayMonth(weekStart)}, {weekStart.getUTCFullYear()}</div>
          <h1 className="text-[34px] leading-tight font-semibold tracking-tight">Portfolio pulse</h1>
          <p className="mt-1 text-[15px] text-mute">{sub}</p>
        </div>
        <div className="ml-auto">
          <ViewToggle list={list} boardHref="/" listHref="/?view=list" />
        </div>
      </div>

      <Known apps={apps} v={v} />

      {list ? (
        <AppTable rows={apps.map((a) => appRow(a, today)).sort(byAttention)} vocab={v} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(155px,1fr))] sm:gap-4">
            {index !== null && (
              <div className="panel p-4">
                <div className="lbl">Portfolio score</div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-[32px] leading-none font-semibold">{index}</span>
                  <span className="text-mute">/ 100</span>
                  {lastWeek !== null && index !== lastWeek && (
                    <span className={`ml-auto text-[13px] ${index > lastWeek ? "text-active" : "text-critical"}`}>
                      {index > lastWeek ? "▲" : "▼"} {Math.abs(index - lastWeek)}
                    </span>
                  )}
                </div>
                <div className="mt-3">
                  <Sparkline values={trend} width={140} height={24} color="var(--color-accent)" />
                </div>
                <div className="mt-1 text-[12px] text-faint">from {plural(scored.length, "scored app")}</div>
              </div>
            )}
            {cov.withStack > 0 && (
              <Tile href="/applications?filter=ended" label="Outdated software" value={pastEnd.length} tone={pastEnd.length ? "risk" : undefined}>
                {pastEnd.length ? "apps run on something its maker no longer fixes" : "nothing recorded is outdated"}
              </Tile>
            )}
            {cov.withStack > 0 && (
              <Tile href="/find?f=expiring~not~None%7C&cols=area,tier,role.dev_manager,expiring,expiring_on,target&sort=expiring_on" label="Outdated within a year" value={cliffs.length} tone={cliffs.length ? "warn" : undefined}>
                apps with an upgrade to plan
              </Tile>
            )}
            {tier1.length > 0 && (
              <Tile href="/applications?filter=tier1" label="Most critical" value={tier1.length}>
                apps that matter most{cov.withStack ? ` · ${tier1.filter((a) => support.get(a.code)!.band === "ended").length} on outdated software` : ""}
              </Tile>
            )}
            {shell.openPositions > 0 && (
              <Tile href="/people" label="Open positions" value={shell.openPositions}>
                across {plural(openApps.length, "app")}
              </Tile>
            )}
            {cov.withOwners > 0 && (
              <Tile href="/applications?filter=no-architect" label="No architect named" value={apps.filter((a) => !a.hasArchitect).length}>
                apps with no principal architect recorded
              </Tile>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_360px]">
            <Panel
              title="Portfolio map"
              sub={cov.scoreReady ? "Every square is an app, colored by score" : "Every square is an app, colored by whether its software is up to date"}
              action={<Link className="link" href="/explore">Open in Explore →</Link>}
            >
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {areas.map((area) => {
                  const inArea = apps.filter((a) => a.area.code === area.code);
                  return (
                    <div key={area.code} className="rounded-xl border border-line bg-well p-3.5">
                      <div className="mb-2.5 flex items-center gap-2 text-[13.5px] font-medium">
                        <span className="dot" style={{ background: area.color }} />
                        {area.name}
                        <span className="ml-auto font-mono text-[11px] text-faint">{inArea.length}</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {inArea.map((a) => {
                          const band = support.get(a.code)!.band;
                          const color = cov.scoreReady ? BAND[a.rating.band].color : SUPPORT_BAND[band].color;
                          const label = cov.scoreReady ? (a.rating.score !== null ? `score ${a.rating.score}` : "not assessed") : SUPPORT_BAND[band].label.toLowerCase();
                          const muted = cov.scoreReady ? a.rating.band === "not_assessed" : band === "unknown";
                          return (
                            <Link
                              key={a.code}
                              href={appHref(a.code)}
                              title={`${a.name} · ${label}`}
                              aria-label={`${a.name}: ${label}`}
                              className={`flex h-[30px] min-w-[38px] items-center justify-center overflow-hidden rounded-[6px] px-1 font-mono text-[10px] font-semibold transition-transform hover:scale-110 ${muted ? "border border-dashed border-line-2 text-ink-2" : "text-on-fill"}`}
                              style={muted ? undefined : { background: color }}
                            >
                              {a.code}
                            </Link>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-[12.5px] text-mute">
                {cov.scoreReady
                  ? (["good", "watch", "critical", "not_assessed"] as const).map((b) => (
                      <span key={b} className="flex items-center gap-1.5"><span className="dot" style={{ background: BAND[b].color }} /> {BAND[b].label}</span>
                    ))
                  : (["ended", "soon", "ok", "unknown"] as const).map((b) => (
                      <span key={b} className="flex items-center gap-1.5"><span className="dot" style={{ background: SUPPORT_BAND[b].color }} /> {SUPPORT_BAND[b].label}</span>
                    ))}
              </div>
              {!cov.scoreReady && <p className="mt-2 text-[12px] text-faint">Switches to the health score once three or more apps are assessed.</p>}
            </Panel>

            <Panel title="Outdated, or soon" action={<Link className="link" href="/technology">All dates →</Link>}>
              {cliffList.length === 0 && <Empty>{cov.withStack ? "Nothing recorded is outdated, or will be soon." : "No technology recorded yet. A Tech stack column in your sheet fills this in."}</Empty>}
              <div className="flex flex-col gap-2">
                {cliffList.map((t) => {
                  const days = daysBetween(today, t.last);
                  const tone = t.status === "ended" ? "risk" : t.status === "cliff" ? "warn" : "";
                  return (
                    <Link
                      key={t.name}
                      href={`/applications?tech=${encodeURIComponent(t.name)}`}
                      className={`flex gap-3 rounded-[10px] p-2.5 ${tone === "risk" ? "bg-risk-soft" : tone === "warn" ? "bg-warn-soft" : "hover:bg-raise"}`}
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

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <Panel title="Recent changes">
              {feed.length === 0 && <Empty>Nothing has changed yet.</Empty>}
              <ul className="flex flex-col gap-3">
                {feed.map((f) => (
                  <li key={f.id} className="flex items-start gap-3 text-[14px]">
                    <span className={`dot mt-1.5 ${f.kind === "score_change" || f.kind === "alert" ? "bg-critical" : f.kind === "note" || f.kind === "import" ? "bg-accent" : "bg-good"}`} />
                    <span className="flex-1">
                      {f.application && !f.application.archivedAt ? (
                        <Link href={appHref(f.application.code)} className="hover:text-accent-ink">{f.summary}</Link>
                      ) : (
                        f.summary
                      )}
                    </span>
                    <span className="font-mono text-[12px] text-faint">{ago(f.occurredAt, today)}</span>
                  </li>
                ))}
              </ul>
            </Panel>
            {cov.hasDevelopers ? (
              <Panel title="Who carries the most" action={<Link className="link" href="/people">People →</Link>}>
                <p className="-mt-2 mb-4 text-[13.5px] text-mute">Developers spread across the most apps</p>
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
            ) : (
              <section className="rounded-[14px] border border-dashed border-line-2 p-5">
                <h2 className="text-[17px] font-semibold text-ink-2">Coming as data arrives</h2>
                <p className="mt-2 text-[13.5px] leading-relaxed text-mute">
                  Who carries the most{cov.scoreReady ? "" : " and the health score"} stay hidden until there is something real to show. Add developers to your sheet, or link repositories, and they appear here on their own.
                </p>
              </section>
            )}
          </div>
          <Questions />
        </>
      )}
    </div>
  );
}

/** Pinned questions with their answer right now; the ready-made ones until someone pins their own. */
async function Questions() {
  const [{ fields, rows }, saved] = await Promise.all([getFacts(), getSavedViews()]);
  const pinned = saved.filter((s) => s.pinned);
  const shown = (pinned.length ? pinned : STARTERS.filter((s) => s.query.includes("f="))).map((s) => ({ name: s.name, query: s.query, n: ask(rows, fields, fromQuery(new URLSearchParams(s.query), fields).question).rows.length }));
  return (
    <Panel title={pinned.length ? "Questions you’re watching" : "Ask about your portfolio"} action={<Link className="link" href="/find">Ask your own →</Link>}>
      <div className="-my-1 grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-x-8">
        {shown.map((s) => (
          <Link key={s.name} href={`/find?${s.query}`} className="group flex items-baseline gap-3 border-b border-line py-2.5">
            <span className="flex-1 text-[14.5px] group-hover:text-accent-ink">{s.name}</span>
            <span className="text-[14px] text-mute"><b className="text-[18px] font-semibold text-ink">{s.n}</b> of {rows.length}</span>
          </Link>
        ))}
      </div>
    </Panel>
  );
}

function Tile({ href, label, value, tone, children }: { href: string; label: string; value: number; tone?: "risk" | "warn"; children: ReactNode }) {
  return (
    <Link href={href} className={`panel p-4 hover:border-line-2 ${tone === "risk" ? "!border-risk-line !bg-risk-soft" : ""}`}>
      <div className={`lbl ${tone === "risk" ? "!text-risk-ink" : ""}`}>{label}</div>
      <div className={`mt-2 text-[32px] leading-none font-semibold ${tone === "risk" ? "text-critical" : tone === "warn" ? "text-watch" : ""}`}>{value}</div>
      <div className="mt-2 text-[13px] leading-snug text-mute">{children}</div>
    </Link>
  );
}

/** How much is recorded about the applications, kind by kind. Each opens the list of those still missing it. */
function Known({ apps, v }: { apps: AppSummary[]; v: Vocab }) {
  const named = (a: AppSummary, ...roles: string[]) => a.people.some((p) => !p.open && roles.includes(p.role));
  const missing = (f: string) => `/find?f=${f}~empty&cols=area,tier,role.support,role.dev_manager&sort=tier`;
  const items: { label: string; have: number; href: string }[] = [
    { label: "What it does", have: apps.filter((a) => a.description.trim()).length, href: missing("description") },
    { label: roleLabel(v, "business_owner"), have: apps.filter((a) => named(a, "business_owner")).length, href: missing("role.business_owner") },
    { label: roleLabel(v, "dev_manager"), have: apps.filter((a) => named(a, "dev_manager")).length, href: missing("role.dev_manager") },
    { label: roleLabel(v, "support"), have: apps.filter((a) => named(a, "support")).length, href: missing("role.support") },
    { label: "Developers", have: apps.filter((a) => a.developers > 0).length, href: missing("role.developer") },
    { label: v.technology, have: apps.filter((a) => a.stack.some((s) => s.status === "current")).length, href: missing("tech") },
    { label: "Code repository", have: apps.filter((a) => a.links.repository).length, href: missing("repository") },
    { label: "Reviews", have: apps.filter((a) => a.assessment).length, href: missing("assessed") },
  ];
  const total = Math.round((items.reduce((n, i) => n + i.have, 0) / (items.length * apps.length)) * 100);
  return (
    <Panel title="How much we know" sub={<>{total}% filled in<span className="max-sm:hidden">. Click one to see which {lower(v.applications)} are missing it</span></>} action={<Link href="/data" className="link">Add data →</Link>}>
      <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
        {items.map((i) => (
          <Link key={i.label} href={i.have < apps.length ? i.href : "/applications"} className="group">
            <div className="flex items-baseline gap-2 text-[14px]"><span className="flex-1 group-hover:text-accent-ink">{i.label}</span><b className="font-semibold">{i.have}</b><span className="text-[13px] text-mute">of {apps.length}</span></div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-good" style={{ width: `${(i.have / apps.length) * 100}%` }} /></div>
          </Link>
        ))}
      </div>
    </Panel>
  );
}

/** A brand-new Atlas: one clear first step instead of a dashboard of zeros. */
function Welcome() {
  const steps = [
    { n: 1, title: "Your list of applications", body: "Upload the spreadsheet you already keep: one row per application. Atlas matches the columns for you and shows every change before saving.", href: "/import", cta: "Upload it" },
    { n: 2, title: "A staff list with phone numbers", body: "One upload gives everyone you might need to call a number. People who look after nothing are ignored." },
    { n: 3, title: "The holiday or weekend sheet", body: "Names down the side, a yes or no for each date. Atlas then knows who to call on that day." },
  ];
  return (
    <div className="mx-auto flex max-w-[760px] flex-col gap-6 pt-6">
      <div>
        <div className="lbl mb-2">Welcome</div>
        <h1 className="text-[34px] leading-tight font-semibold tracking-tight">Let&apos;s map your portfolio</h1>
        <p className="mt-2 text-[15px] text-mute">Atlas is empty. Three sheets you probably already have fill most of it. The first is enough to start.</p>
      </div>
      <ol className="flex flex-col gap-3">
        {steps.map((s) => (
          <li key={s.n} className={`flex gap-4 rounded-[14px] border p-5 ${s.n === 1 ? "border-accent-line bg-accent-bg" : "border-line bg-panel"}`}>
            <span className={`flex size-8 flex-none items-center justify-center rounded-full font-mono text-[13px] font-semibold ${s.n === 1 ? "bg-accent text-on-bright" : "bg-raise text-ink-2"}`}>{s.n}</span>
            <div className="flex-1">
              <h2 className="text-[16px] font-semibold">{s.title}</h2>
              <p className="mt-1 text-[14px] leading-relaxed text-mute">{s.body}</p>
              {s.href && (
                <Link href={s.href} className={`mt-3 ${s.n === 1 ? "btn btn-pri" : "link inline-block text-[13.5px]"}`}>
                  {s.cta} →
                </Link>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
