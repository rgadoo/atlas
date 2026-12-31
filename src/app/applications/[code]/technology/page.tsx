import Link from "next/link";
import { notFound } from "next/navigation";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { getAppDetail, getToday, getVocab } from "@/lib/data";
import { LAYER } from "@/lib/portfolio";
import { shownLinks } from "@/lib/links";
import { EditStack, EditValue } from "../../_forms/editors";
import { ago, appHref, daysBetween, firstParam, fullDate, monthYear, plural, primaryLink, repoName } from "@/lib/format";
import { lastSupportDay, supportStatus, SUPPORT_LABEL } from "@/lib/scoring";
import { appTitle } from "@/lib/title";
import { connectionsTab, connectionsWord } from "@/lib/vocab";
import { Connections } from "../../_parts/connections";
import { Runway } from "@/components/runway";
import { Panel, RepoLink } from "@/components/ui";

const LAYERS = ["Web", "Runtime", "Data", "Host"];

export const generateMetadata = appTitle(connectionsTab);

export default async function AppTechnologyPage({ params, searchParams }: PageProps<"/applications/[code]/technology">) {
  const { code } = await params;
  const [detail, today, admin, v] = await Promise.all([getAppDetail(code), getToday(), isAdmin(), getVocab()]);
  if (!detail) notFound();
  const { app, links } = detail;
  // An old link to the separate form: turn editing on if needed, then the stack is changed right here.
  if (firstParam((await searchParams).edit)) await requireAdmin(appHref(app.code, "/technology"));

  const current = app.stack.filter((s) => s.status === "current");
  const target = app.stack.find((s) => s.status === "target");
  const ended = current.find((s) => supportStatus(s, today) === "ended");
  const dated = current.filter((s) => lastSupportDay(s));
  const runwayRows = [
    ...dated.map((s) => ({ ...s, key: s.id, sub: LAYER[s.category] })),
    ...(target && lastSupportDay(target) ? [{ ...target, key: `t-${target.id}`, name: `${target.name} `, sub: "What it is moving to", target: true }] : []),
  ];
  const years = runwayRows.map((r) => lastSupportDay(r)!.getUTCFullYear());
  const fromYear = today.getUTCFullYear() - 2;
  // At least 3 years ahead, at most 8, so one mistyped date (say 2099) can't squash the chart.
  const toYear = Math.min(today.getUTCFullYear() + 8, Math.max(today.getUTCFullYear() + 3, ...years));
  const repo = primaryLink(links, "repository");

  const statusText = (s: (typeof current)[number]) => {
    const st = supportStatus(s, today);
    const last = lastSupportDay(s);
    if (st === "ended") return { text: `Ended ${monthYear(last!)}`, cls: "chip chip-risk" };
    if (st === "cliff") return { text: `Ends ${monthYear(last!)}`, cls: "chip chip-warn" };
    if (st === "security_only") return { text: `Security fixes to ${monthYear(last!)}`, cls: "chip" };
    if (st === "full") return { text: `Supported to ${monthYear(last!)}`, cls: "chip chip-ok" };
    if (st === "note") return { text: s.supportNote ?? SUPPORT_LABEL.note, cls: "chip border-dashed text-mute" };
    return { text: "Support dates unknown", cls: "chip border-dashed text-mute" };
  };

  return (
    <div className="flex flex-col gap-5">
      <Connections detail={detail} title={connectionsWord(v)} />
      <h2 className="mt-3 text-[20px] font-semibold tracking-tight">Technology</h2>
      {ended && (
        <div className="flex items-start gap-3 rounded-[14px] border border-risk-line bg-risk-soft px-5 py-4 text-[14.5px]">
          <span className="dot mt-2 bg-critical" />
          <span>
            <b className="text-critical">{ended.name} is outdated.</b> Its maker stopped fixing security problems on {fullDate(lastSupportDay(ended)!)}, {plural(Math.max(0, daysBetween(lastSupportDay(ended)!, today)), "day")} ago.
            {target && lastSupportDay(target) && <> Moving to {target.name} (kept up to {monthYear(lastSupportDay(target)!)}).</>}
          </span>
        </div>
      )}

      <Panel title="What it runs on" sub={current.length ? "Each part, and how long its maker keeps fixing security problems" : undefined}>
        <EditStack appId={app.id} label="What it runs on">
        {(current.length > 0 || target) && (
          <div className="-mt-1">
            {LAYERS.map((layer) => {
              const items = current.filter((s) => LAYER[s.category] === layer);
              if (!items.length) return null;
              return items.map((s, i) => {
                const st = statusText(s);
                return (
                  <div key={s.id} className="flex flex-wrap items-center gap-3 border-b border-line py-2.5 text-[14px] last:border-0">
                    <span className="lbl w-16 sm:w-20">{i === 0 ? layer : ""}</span>
                    <Link href={`/technology/${s.id}`} className="flex-1 hover:text-accent-ink">{s.name}</Link>
                    {admin && st.text === "Support dates unknown" ? <Link href={`/technology/${s.id}?edit=1&back=${encodeURIComponent(appHref(app.code, "/technology"))}`} className={`${st.cls} hover:text-ink`}>Support dates unknown: add them</Link> : <span className={st.cls}>{st.text}</span>}
                  </div>
                );
              });
            })}
            {target && <p className="mt-3 text-[13px] text-mute">Moving to <Link href={`/technology/${target.id}`} className="text-accent-ink hover:underline">{target.name}</Link></p>}
          </div>
        )}
        </EditStack>
        {admin && app.stackText && <p className="mt-4 border-t border-line pt-3 text-[13px] text-mute">As the spreadsheet first had it: <span className="text-ink-2">{app.stackText}</span></p>}
      </Panel>

      {runwayRows.length >= 2 && (
        <details className="group">
          <summary className="link w-fit cursor-pointer list-none text-[14.5px] [&::-webkit-details-marker]:hidden"><span className="group-open:hidden">Show these dates as a timeline</span><span className="hidden group-open:inline">Hide the timeline</span></summary>
          <Panel title="How long each part lasts" sub="Security fixes stop where the bar ends. Striped: security fixes only" className="mt-3">
          <Runway rows={runwayRows} today={today} from={fromYear} to={toYear} labelWidth={200} rightWidth={190} />
          </Panel>
        </details>
      )}

      <Panel title="Repository">
        <dl className="-mt-1 text-[14px]">
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,3fr)] gap-4 border-b border-line py-2.5 last:border-0">
            <dt className="text-faint">GitHub</dt>
            <dd className="flex min-w-0">
              <EditValue appId={app.id} field="repository" label="Repository" value={shownLinks(links).repository} holds={!!repo} max={200} mono placeholder="org/repo or a github.com link" hint="Leave it empty to unlink.">
                {repo && <RepoLink name={repoName(repo.externalRef, repo.dataSource.settings)} />}
              </EditValue>
            </dd>
          </div>
          {repo && (
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,3fr)] gap-4 py-2.5">
              <dt className="text-faint">Last commit</dt>
              <dd className="text-ink-2">{app.activity.lastCommitAt ? ago(app.activity.lastCommitAt, today) : "Appears after the next GitHub sync"}</dd>
            </div>
          )}
        </dl>
      </Panel>
    </div>
  );
}
