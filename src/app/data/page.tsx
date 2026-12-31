import { pageTitle } from "@/lib/title";
import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { isAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getCoverDays, getCustomFields, getPortfolio, getToday, getVocab } from "@/lib/data";
import { gaps } from "@/lib/gaps";
import { fieldLabel } from "@/lib/changes";
import { ago, plural } from "@/lib/format";
import { feedKindLabel, isDue } from "@/lib/forms/feeds";
import { lower } from "@/lib/vocab";
import { PageHeader, Panel } from "@/components/ui";

const TOOL_KINDS: Record<string, string> = {
  github: "Commits, pull requests, releases",
  jenkins: "Builds, tests, deploys",
  veracode: "Security scan results",
  dependabot: "Vulnerable packages, exposed secrets",
  endoflife: "Vendor support dates",
};

export const generateMetadata = pageTitle("Add data");

/** Everything about getting data in: three ways to add it, and where what is already here came from. */
export default async function DataPage() {
  await connection();
  const [feeds, fields, v, today, admin, drafts, suggested, tools, linked] = await Promise.all([
    prisma.dataFeed.findMany({ include: { changeSets: { where: { status: "applied" }, orderBy: { appliedAt: "desc" }, select: { id: true, appliedAt: true, source: true } } }, orderBy: { name: "asc" } }),
    getCustomFields(),
    getVocab(),
    getToday(),
    isAdmin(),
    prisma.changeSet.findMany({ where: { source: "import", status: "draft" }, orderBy: { createdAt: "desc" }, select: { id: true, fileName: true, createdAt: true }, take: 5 }),
    prisma.sourceLink.count({ where: { status: "suggested", application: { archivedAt: null } } }),
    prisma.dataSource.findMany({ where: { kind: { notIn: ["manual", "atlas"] } }, orderBy: { name: "asc" } }),
    prisma.sourceLink.groupBy({ by: ["dataSourceId"], where: { status: "linked" }, _count: true }),
  ]);
  const [apps, days] = await Promise.all([getPortfolio(), getCoverDays()]);
  const next = gaps(apps, days.length, v).slice(0, 3);
  const filled = await prisma.change.findMany({ where: { changeSet: { feedId: { not: null } } }, distinct: ["field", "changeSetId"], select: { field: true, changeSet: { select: { feedId: true } } } });
  const labels = new Map(fields.map((f) => [f.key, f.label]));
  const fills = new Map<string, Set<string>>();
  for (const c of filled) (fills.get(c.changeSet.feedId!) ?? fills.set(c.changeSet.feedId!, new Set()).get(c.changeSet.feedId!)!).add(fieldLabel(c.field, v, labels));
  const live = tools.filter((t) => t.status === "connected");
  const rest = tools.filter((t) => t.status !== "connected");

  return (
    <div>
      <PageHeader eyebrow="Keep it current" title="Add data" sub={`How do you have it? Pick whichever is easiest. ${admin ? "" : "You’ll be asked for the editing key first."}`} />

      <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Way href="/import" title="In a spreadsheet" what={`Upload it, or paste the rows: a list of ${lower(v.applications)}, a staff list with phone numbers, or a holiday sheet. Atlas works out which it is.`} cta="Upload or paste" icon={<path d="M3 3h14v14H3zM3 8h14M3 12.5h14M8 3v14" />} />
        <Way href="/data/type" title="In my head, or on a call" what={`Pick one fact and type it for every ${lower(v.application)} in one list. It also shows what is still missing.`} cta="Type it in" icon={<path d="M3 5h14v10H3zM6 8h.01M9 8h.01M12 8h.01M15 8h.01M6 12h8" />} />
        <Way href="/documents/new" title="In notes or a document" what="Paste an evaluation or meeting notes, or upload text files. Every word can be searched." cta="Add a document" icon={<path d="M5 2h7l4 4v12H5zM12 2v4h4M8 10h5M8 13h5" />} />
      </div>
      <p className="-mt-4 mb-8 text-[14px] text-mute">
        Just one {lower(v.application)}? Open <Link href="/applications" className="link">its page</Link> and click what you want to change, or <Link href="/applications/new" className="link">add a new one</Link>.
      </p>

      {next.length > 0 && (
        <Panel title="Worth filling next" sub="What would answer the most questions for the least work" className="mb-5">
          <ol className="-mt-1">
            {next.map((g) => (
              <li key={g.key} className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-line py-3.5 last:border-0">
                <div className="min-w-0 flex-[1_1_320px]">
                  <div className="text-[15px]"><b className="font-semibold">{g.title}.</b> <span className="text-ink-2">{g.missing}.</span></div>
                  <div className="mt-0.5 text-[13.5px] text-mute">{g.how}</div>
                </div>
                <Link href={g.href} className="btn px-3 py-1.5 text-[13px]">{g.cta}</Link>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      {drafts.length > 0 && (
        <Panel title="Waiting for your review" sub="Read, but not saved yet" className="mb-5 !border-warn-line">
          <ul className="-mt-1">
            {drafts.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-3 border-b border-line py-2.5 text-[14px] last:border-0">
                <span className="font-medium">{d.fileName}</span>
                <span className="text-mute">uploaded {ago(d.createdAt, today)}</span>
                <Link href={`/import/${d.id}`} className="link ml-auto">Continue →</Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Where the data came from" action={<Link className="link" href="/data/sources/new">+ Add a source</Link>} className="mb-5">
        {feeds.length === 0 ? (
          <p className="text-[14px] text-mute">Nothing yet. A spreadsheet of applications is listed here once it’s uploaded. You can also list anything else you rely on, such as another system or a person to ask, and how often to check it.</p>
        ) : (
          <ul className="-mt-1">
            {feeds.map((f) => {
              const last = f.changeSets[0]?.appliedAt ?? null;
              const what = [...(fills.get(f.id) ?? [])];
              return (
                <li key={f.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3.5 last:border-0">
                  <div className="min-w-0 flex-[1_1_320px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/data/sources/${f.id}`} className="text-[15px] font-medium first-letter:uppercase hover:text-accent-ink">{f.name}</Link>
                      <span className="chip text-[11px]">{feedKindLabel(f.kind)}</span>
                      {isDue(f, last, today) && <span className="chip chip-warn text-[11px]">Time to refresh</span>}
                    </div>
                    <div className="mt-0.5 text-[13px] text-mute">{what.length ? `Filled ${what.slice(0, 5).join(", ")}${what.length > 5 ? ` and ${what.length - 5} more` : ""}` : f.notes || "No data taken from it yet"}</div>
                  </div>
                  <span className="text-[13px] text-mute">{last ? `Updated ${ago(last, today)}` : "Never updated"}</span>
                  <Link href={f.kind === "spreadsheet" ? `/import?source=${f.id}` : `/data/type?from=${encodeURIComponent(f.name)}`} className="btn px-3 py-1.5 text-[13px]">{f.kind === "spreadsheet" ? "Upload a newer copy" : "Type in from it"}</Link>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel title="Tools that update by themselves" sub={live.length ? `${live.length} connected` : "None connected"}>
        <p className="mb-3 text-[14px] text-mute">Linking an app to its code repository, build or scan brings in their results. You link one app under Code & tools on its page.</p>
        {suggested > 0 && (
          <Link href="/data/links" className="mb-3 flex items-center gap-3 rounded-[10px] border border-warn-line bg-warn-soft px-4 py-3 text-[14px] hover:border-faint">
            <span>{plural(suggested, "link")} matched by name, waiting for someone to confirm</span>
            <span className="link ml-auto">Check →</span>
          </Link>
        )}
        {live.length > 0 && (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((t) => (
              <li key={t.id} className="rounded-[10px] border border-line p-3.5 text-[14px]">
                <span className="flex items-center gap-2 font-medium"><span className="dot bg-active" />{t.name}</span>
                <span className="mt-1 block text-[13px] text-mute">{TOOL_KINDS[t.kind]}</span>
                <span className="mt-1.5 block text-[13px] text-faint">{[linked.find((l) => l.dataSourceId === t.id) && `${plural(linked.find((l) => l.dataSourceId === t.id)!._count, "link")}`, t.lastSyncAt && `updated ${ago(t.lastSyncAt, today)}`].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        )}
        {rest.length > 0 && (
          <details className="mt-4 text-[14px]">
            <summary className="link inline-block cursor-pointer">Not connected ({rest.length})</summary>
            <p className="mt-2 text-mute">{rest.map((t) => t.name).join(", ")}. Until someone builds or sets up a connection, export a spreadsheet from the tool and upload it.</p>
          </details>
        )}
      </Panel>
    </div>
  );
}

function Way({ href, title, what, cta, icon }: { href: string; title: string; what: string; cta: string; icon: ReactNode }) {
  return (
    <Link href={href} className="panel group flex flex-col p-5 hover:border-accent-line hover:bg-panel-2">
      <span className="flex size-10 items-center justify-center rounded-[10px] bg-accent-bg text-accent-ink">
        <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{icon}</svg>
      </span>
      <span className="mt-4 text-[17px] font-semibold">{title}</span>
      <span className="mt-1.5 flex-1 text-[14px] leading-relaxed text-mute">{what}</span>
      <span className="link mt-4 text-[14px] font-medium">{cta} →</span>
    </Link>
  );
}
