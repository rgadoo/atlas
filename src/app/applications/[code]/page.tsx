import Link from "next/link";
import { notFound } from "next/navigation";
import { getAppDetail, getToday } from "@/lib/data";
import { LAYER } from "@/lib/portfolio";
import { appHref, daysBetween, fullDate, monthYear, plural, ROLE_LABEL, dayMonth } from "@/lib/format";
import { SETTINGS } from "@/lib/settings";
import { FACTOR_LABEL, lastSupportDay, supportStatus, type Factors } from "@/lib/scoring";
import { M } from "@/lib/metrics";
import { AppTabs } from "@/components/app-tabs";
import { Runway } from "@/components/runway";
import { Avatar, Empty, ScoreRing, Panel } from "@/components/ui";

const METHOD: Record<string, string> = { rest_api: "REST API", file: "File", sftp: "SFTP", database_link: "DB link", message_queue: "Queue", other: "Other" };
const FACTOR_COLOR = (v: number) => (v >= 70 ? "bg-good" : v >= 50 ? "bg-watch" : "bg-critical");

export default async function AppDetailPage({ params }: PageProps<"/applications/[code]">) {
  const { code } = await params;
  const [detail, today] = await Promise.all([getAppDetail(code), getToday()]);
  if (!detail) notFound();
  const { app, integrations, notes, signals } = detail;

  const current = app.stack.filter((s) => s.status === "current");
  const target = app.stack.find((s) => s.status === "target");
  const ended = current.filter((s) => supportStatus(s, today) === "ended" && s.category === "runtime")[0] ?? current.find((s) => supportStatus(s, today) === "ended");
  const dated = current.filter((s) => lastSupportDay(s));
  const runwayRows = [
    ...dated.map((s) => ({ ...s, key: s.id, sub: s.category === "runtime" ? current.filter((x) => x.category === "framework" || x.category === "data_access").map((x) => x.name).join(" · ") : LAYER[s.category] === "Host" ? "OS" : LAYER[s.category] === "Data" ? "Database" : undefined })),
    ...(target ? [{ ...target, key: `t-${target.id}`, name: `${target.name} (target)`, sub: "Recommended upgrade", target: true }] : []),
  ];
  const years = runwayRows.map((r) => lastSupportDay(r)?.getUTCFullYear() ?? today.getUTCFullYear());
  const fromYear = today.getUTCFullYear() - 2;
  // At least 3 years ahead, at most 8, so one mistyped date (say 2099) can't squash the chart.
  const toYear = Math.min(today.getUTCFullYear() + 8, Math.max(today.getUTCFullYear() + 3, ...years));

  const byRole = (role: string) => app.people.filter((p) => p.role === role);
  const staff = app.people.filter((p) => ["developer", "dba", "analyst", "other"].includes(p.role));
  const loadFor = (personId: string | null) => (app.lead && personId === app.lead.personId ? app.lead.appCount : null);
  const hosting = current.filter((s) => s.category === "hosting").map((s) => s.name);
  const alertParts = [signals.get(M.depsAlerts)?.valueNum, signals.get(M.veracodeFindings)?.valueNum].filter((v): v is number => typeof v === "number" && Number.isFinite(v));
  const alerts = alertParts.length ? alertParts.reduce((a, b) => a + b, 0) : null;
  const prs = signals.get(M.prsOpen)?.valueNum;
  const contributors = signals.get(M.contributors90d)?.valueNum;
  const layers = ["Web", "Runtime", "Data", "Host"];
  const factors = Object.entries(app.rating.factors) as [keyof Factors, number | null][];

  return (
    <div>
      <div className="mb-4 text-[13.5px] text-mute">
        <Link href="/applications" className="hover:text-ink">Applications</Link> /{" "}
        <Link href={`/applications?area=${app.area.code}`} className="hover:text-ink">{app.area.name}</Link> / <span className="text-ink">{app.name}</span>
      </div>

      <section className="panel mb-5 flex gap-8 bg-gradient-to-br from-[#171b26] to-panel p-6">
        <span className="flex h-16 w-16 flex-none items-center justify-center rounded-2xl border border-[#2c3350] bg-[#1b1f33] font-mono text-[15px] font-semibold text-[#9aa6ff]">{app.code}</span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[32px] leading-tight font-semibold tracking-tight">{app.name}</h1>
          <p className="mt-1 max-w-[560px] text-[15px] text-ink-2">{app.description}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <span className="chip"><span className="dot" style={{ background: app.area.color }} />{app.area.name}</span>
            <span className="chip">{app.tier ? `Tier ${app.tier}` : "Tier not set"}</span>
            {hosting.map((h) => <span key={h} className="chip">{h}</span>)}
            <span className="chip">{app.sourcing === "in_house" ? "In-house" : app.sourcing === "vendor" ? "Vendor" : "SaaS"}</span>
            {app.lifecycle !== "active" && <span className="chip chip-warn">{app.lifecycle}</span>}
            {app.dataTags.length > 0 && <span className="chip">Data: {app.dataTags.join(" · ")}</span>}
            <span className="chip"><span className="dot" style={{ background: app.links.repository ? "var(--color-active)" : "var(--color-na)" }} />{app.links.repository ? (app.activity.status === "active" ? "Active repo" : `${app.activity.status === "slow" ? "Slow" : "Dormant"} repo`) : "No repo linked"}</span>
          </div>
        </div>
        <div className="flex flex-none items-center gap-6">
          <ScoreRing score={app.rating.score} band={app.rating.band} size={96} label />
          <div className="w-[260px]">
            {factors.map(([k, v]) => (
              <div key={k} className="flex items-center gap-3 py-[3px] text-[13px]">
                <span className="w-24 text-ink-2">{FACTOR_LABEL[k]}</span>
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                  {v !== null && <div className={`h-full ${FACTOR_COLOR(v)}`} style={{ width: `${v}%` }} />}
                </div>
                <span className="w-7 text-right font-mono text-[12px]">{v === null ? "–" : Math.round(v)}</span>
              </div>
            ))}
            <Link href={appHref(app.code, "/pulse")} className="link mt-1 block text-[12.5px]">
              Score = average of the factors with data · see signals →
            </Link>
          </div>
        </div>
      </section>

      {ended && (
        <div className="mb-5 flex items-center gap-3 rounded-[14px] border border-[#5a2a26] bg-[#1d1211] px-5 py-4 text-[14.5px]">
          <svg viewBox="0 0 16 16" className="size-5 flex-none text-critical" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M8 2 1.5 13.5h13zM8 6.5v3.5M8 11.8v.2" /></svg>
          <span>
            <b className="text-critical">{ended.name} reached end of support on {fullDate(lastSupportDay(ended)!)}</b> · {daysBetween(lastSupportDay(ended)!, today) <= 0 ? "today" : `${plural(daysBetween(lastSupportDay(ended)!, today), "day")} ago`}. No security patches since.
            {target && lastSupportDay(target) && <> Suggested next step: plan the upgrade to {target.name} (supported to {monthYear(lastSupportDay(target)!)}).</>}
          </span>
        </div>
      )}

      <AppTabs code={app.code} active="overview" noteCount={notes.length} alert={detail.pulseAlert} />

      <div className="grid grid-cols-[1fr_360px] gap-5">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel title="Support runway" sub="How long each part of the stack stays patched">
            {runwayRows.length ? <Runway rows={runwayRows} today={today} from={fromYear} to={toYear} labelWidth={200} /> : <Empty>No dated technology on this app yet.</Empty>}
          </Panel>

          <div id="stack">
            <Panel title="Stack">
              <div className="flex flex-col gap-2">
                {layers.map((layer, i) => {
                  const items = current.filter((s) => LAYER[s.category] === layer);
                  if (!items.length) return null;
                  return (
                    <div key={layer} className="flex items-center gap-4 rounded-[10px] bg-[#0f1216] px-3 py-2.5" style={{ marginLeft: i * 14, marginRight: (3 - i) * 0 }}>
                      <span className="lbl w-20">{layer}</span>
                      <div className="flex flex-wrap gap-2">
                        {items.map((s) => {
                          const st = supportStatus(s, today);
                          const tone = st === "ended" ? "border-[#5a2a26] text-[#ff8a7c]" : st === "cliff" || st === "security_only" || st === "unknown" ? "border-[#5a4320] text-[#ffc56e]" : "border-line-2 text-ink-2";
                          return (
                            <span key={s.id} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[13px] ${tone}`} title={st === "note" ? s.supportNote ?? "" : ""}>
                              {st === "ended" && <span className="dot bg-critical" />}
                              {(st === "cliff" || st === "security_only") && <span className="dot bg-watch" />}
                              {s.name}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>

          <div id="integrations">
            <Panel title="Integrations" action={<Link className="link" href={`/integrations?focus=${app.code}`}>See on map →</Link>}>
              {integrations.length === 0 && <Empty>No integrations recorded.</Empty>}
              <div className="grid grid-cols-3 gap-3">
                {integrations.map((f) => {
                  const out = f.fromApplicationId === app.id;
                  const other = out ? f.toApplication?.name ?? f.toExternal?.name : f.fromApplication?.name ?? f.fromExternal?.name;
                  return (
                    <div key={f.id} className="rounded-[10px] bg-[#0f1216] p-3">
                      <div className="font-mono text-[11.5px] text-accent">{out ? "→ SENDS TO" : "← RECEIVES FROM"}</div>
                      <div className="mt-1 text-[14px] font-semibold">{other}</div>
                      <div className="mt-0.5 text-[12.5px] text-mute">
                        {METHOD[f.method]} · {f.frequency}
                        {f.dataTags.length ? ` · ${f.dataTags.join(", ")}` : ""}
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>
        </div>

        <div className="flex flex-col gap-5">
          <div id="people">
            <Panel title="People">
              {(["business_owner", "dev_manager", "principal_architect"] as const).map((role) => (
                <div key={role} className="mb-4">
                  <div className="lbl mb-2">{ROLE_LABEL[role]}</div>
                  {byRole(role).length === 0 ? (
                    <div className="flex items-center gap-3 rounded-[10px] border border-dashed border-line-2 px-3 py-2.5 text-[13.5px] text-mute">
                      <span className="flex size-6 items-center justify-center rounded-full bg-raise text-[11px]">?</span> Unassigned
                    </div>
                  ) : (
                    byRole(role).map((p) => (
                      <div key={p.key} className="flex items-center gap-3 py-1 text-[14px]">
                        <Avatar name={p.name} initials={p.initials} /> {p.name}
                        {p.isPrimary && <span className="text-[12.5px] text-accent">★ primary</span>}
                      </div>
                    ))
                  )}
                </div>
              ))}
              <div className="lbl mb-2">
                Staff · {staff.filter((p) => !p.open).length}
                {staff.some((p) => p.open) ? ` + ${staff.filter((p) => p.open).length} open` : ""}
              </div>
              {staff.map((p) =>
                p.open ? (
                  <div key={p.key} className="mt-1.5 flex items-center gap-3 rounded-[10px] border border-dashed border-[#5a4320] px-3 py-2 text-[13.5px] text-watch">
                    <Avatar name={p.name} initials="+" open /> {p.name} · open position
                  </div>
                ) : (
                  <div key={p.key} className="flex items-center gap-3 py-1 text-[14px]">
                    <Avatar name={p.name} initials={p.initials} /> {p.name}
                    {p.isPrimary && <span className="text-[12.5px] text-accent">★ lead</span>}
                    {p.role !== "developer" && <span className="text-[12px] text-faint">{ROLE_LABEL[p.role]}</span>}
                    {loadFor(p.personId) !== null && <span className={`ml-auto text-[12.5px] ${loadFor(p.personId)! > SETTINGS.leadOverloadApps ? "text-critical" : "text-mute"}`}>on {plural(loadFor(p.personId)!, "app")}</span>}
                  </div>
                ),
              )}
            </Panel>
          </div>

          <Panel title="Activity" action={<span className="font-mono text-[12px] text-faint">26 weeks</span>}>
            {app.links.repository ? (
              <>
                <div className="flex h-14 items-end gap-[3px]">
                  {app.activity.weekly.map((v, i) => {
                    const max = Math.max(1, ...app.activity.weekly);
                    return <div key={i} className={`flex-1 rounded-sm ${i >= app.activity.weekly.length - 4 ? "bg-accent" : "bg-[#3a404b]"}`} style={{ height: `${Math.max(4, (v / max) * 100)}%` }} />;
                  })}
                </div>
                <div className="mt-4 grid grid-cols-2 gap-y-3">
                  <div><div className="lbl">Commits · 90d</div><div className="text-[20px] font-semibold">{app.activity.commits90d ?? "–"}</div></div>
                  <div><div className="lbl">Contributors</div><div className="text-[20px] font-semibold">{contributors ?? "–"}</div></div>
                  <div><div className="lbl">Open PRs</div><div className="text-[20px] font-semibold">{prs ?? "–"}</div></div>
                  <div><div className="lbl">Security findings</div><div className={`text-[20px] font-semibold ${alerts ? "text-critical" : ""}`}>{alerts ?? "–"}</div></div>
                </div>
              </>
            ) : (
              <Empty>No repository linked yet. Repositories are linked once the GitHub connector runs. <Link href="/sources" className="link">Data sources →</Link></Empty>
            )}
          </Panel>

          <div id="notes">
            <Panel title="Notes" action={<span className="text-[12.5px] text-mute">{notes.length} total</span>}>
              {notes.length === 0 && <Empty>No notes yet.</Empty>}
              <div className="flex flex-col gap-2.5">
                {notes.map((n) => (
                  <div key={n.id} className="rounded-[10px] bg-[#0f1216] p-3">
                    <div className="mb-1.5 flex items-center gap-2">
                      <span className={`chip capitalize ${n.kind === "question" ? "chip-warn" : n.kind === "risk" ? "chip-risk" : ""}`}>{n.kind}</span>
                      <span className="font-mono text-[11.5px] text-faint">{dayMonth(n.createdAt)}</span>
                    </div>
                    <p className="text-[14px] leading-snug">{n.body}</p>
                  </div>
                ))}
              </div>
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}
