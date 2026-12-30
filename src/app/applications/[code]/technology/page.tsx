import { stackStamp } from "@/lib/forms/apps";
import { Fresh } from "@/components/fresh";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { getAppDetail, getToday, getVocab } from "@/lib/data";
import { prisma } from "@/lib/db";
import { TECH_CATEGORIES, TECH_CATEGORY_LABEL } from "@/lib/forms/catalog";
import { LAYER, type AppSummary } from "@/lib/portfolio";
import { lower, type Vocab } from "@/lib/vocab";
import { StackEditor } from "../../_forms/stack-editor";
import { ago, appHref, daysBetween, firstParam, fullDate, monthYear, plural, primaryLink, repoName } from "@/lib/format";
import { lastSupportDay, supportStatus, SUPPORT_LABEL } from "@/lib/scoring";
import { Runway } from "@/components/runway";
import { Panel, RepoLink } from "@/components/ui";

const LAYERS = ["Web", "Runtime", "Data", "Host"];

export default async function AppTechnologyPage({ params, searchParams }: PageProps<"/applications/[code]/technology">) {
  const { code } = await params;
  const [detail, today, v] = await Promise.all([getAppDetail(code), getToday(), getVocab()]);
  if (!detail) notFound();
  const { app, links } = detail;
  const base = appHref(app.code, "/technology");
  if (firstParam((await searchParams).edit)) {
    await requireAdmin(`${base}?edit=1`);
    return <EditStack app={app} v={v} back={base} />;
  }

  const current = app.stack.filter((s) => s.status === "current");
  const target = app.stack.find((s) => s.status === "target");
  const ended = current.find((s) => supportStatus(s, today) === "ended");
  const dated = current.filter((s) => lastSupportDay(s));
  const runwayRows = [
    ...dated.map((s) => ({ ...s, key: s.id, sub: LAYER[s.category] })),
    ...(target && lastSupportDay(target) ? [{ ...target, key: `t-${target.id}`, name: `${target.name} (target)`, sub: "Recommended upgrade", target: true }] : []),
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
      {ended && (
        <div className="flex items-start gap-3 rounded-[14px] border border-risk-line bg-risk-soft px-5 py-4 text-[14.5px]">
          <span className="dot mt-2 bg-critical" />
          <span>
            <b className="text-critical">{ended.name} reached end of support on {fullDate(lastSupportDay(ended)!)}</b>, {plural(Math.max(0, daysBetween(lastSupportDay(ended)!, today)), "day")} ago. No security patches since.
            {target && lastSupportDay(target) && <> Suggested next step: upgrade to {target.name} (supported to {monthYear(lastSupportDay(target)!)}).</>}
          </span>
        </div>
      )}

      <Panel title="Stack" sub={current.length ? "Each part and how long its vendor keeps patching it" : undefined}>
        {current.length === 0 ? (
          <p className="text-[13.5px] text-faint">No technology recorded yet.</p>
        ) : (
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
                    <span className={st.cls}>{st.text}</span>
                  </div>
                );
              });
            })}
          </div>
        )}
        {target && <p className="mt-3 text-[13px] text-mute">Planned upgrade: <span className="text-accent-ink">{target.name}</span></p>}
      </Panel>

      {runwayRows.length >= 2 && (
        <Panel title="Support runway" sub="How long each dated part stays patched">
          <Runway rows={runwayRows} today={today} from={fromYear} to={toYear} labelWidth={200} />
        </Panel>
      )}

      <Panel title="Repository">
        {repo ? (
          <dl className="-mt-1 text-[14px]">
            <div className="flex justify-between gap-4 border-b border-line py-2.5">
              <dt className="text-faint">GitHub</dt>
              <dd>
                <RepoLink name={repoName(repo.externalRef, repo.dataSource.settings)} />
              </dd>
            </div>
            <div className="flex justify-between gap-4 py-2.5">
              <dt className="text-faint">Last commit</dt>
              <dd className="text-ink-2">{app.activity.lastCommitAt ? ago(app.activity.lastCommitAt, today) : "Appears after the next GitHub sync"}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-[13.5px] text-faint">No repository linked. Link one under Code & tools on the Overview tab.</p>
        )}
      </Panel>
    </div>
  );
}

async function EditStack({ app, v, back }: { app: AppSummary; v: Vocab; back: string }) {
  const [techs, used] = await Promise.all([
    prisma.technology.findMany({ select: { id: true, name: true, category: true }, orderBy: [{ category: "asc" }, { name: "asc" }] }),
    prisma.applicationTechnology.findMany({ where: { applicationId: app.id }, select: { technologyId: true, status: true } }),
  ]);
  return (
    <div className="max-w-[880px]">
      <Panel title={`Edit ${lower(v.technology)}`} sub="What it runs on today, and what it is moving to">
        <Fresh><StackEditor
          appId={app.id}
          back={back}
          was={stackStamp(used)}
          techs={techs.map((t) => ({ id: t.id, name: t.name, group: TECH_CATEGORY_LABEL[t.category] }))}
          categories={TECH_CATEGORIES.map((c) => ({ key: c, label: TECH_CATEGORY_LABEL[c] }))}
          current={used.filter((s) => s.status === "current").map((s) => s.technologyId)}
          target={used.find((s) => s.status === "target")?.technologyId ?? null}
        /></Fresh>
      </Panel>
    </div>
  );
}
