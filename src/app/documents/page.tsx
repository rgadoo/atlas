import { pageTitle } from "@/lib/title";
import Link from "next/link";
import { connection } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { hasText } from "@/lib/same-text";
import { getVocab } from "@/lib/data";
import { DOC_KIND_LABEL, DOC_KINDS, type DocKind } from "@/lib/documents";
import { appHref, firstParam, fullDate, plainParams, plural } from "@/lib/format";
import { AdminEditLink } from "@/components/admin-edit";
import { FilterBar } from "@/components/filter-bar";
import { Empty, PageHeader } from "@/components/ui";

const WHOLE = "none";
const SHOWN = 300;

export const generateMetadata = pageTitle("Documents");

/** Everything written down: notes, repository evaluations, decisions, for one app or the whole portfolio. */
export default async function DocumentsPage({ searchParams }: PageProps<"/documents">) {
  await connection();
  const sp = await searchParams;
  const q = (firstParam(sp.q) ?? "").trim().slice(0, 100);
  const kind = DOC_KINDS.find((k) => k === firstParam(sp.kind));
  const app = firstParam(sp.app) ?? "";
  const status = firstParam(sp.status) ?? "";
  const live = { archivedAt: null } satisfies Prisma.DocumentWhereInput;
  const where: Prisma.DocumentWhereInput = {
    ...live,
    ...(kind && { kind }),
    ...(status === "draft" || status === "confirmed" ? { status } : {}),
    ...(app === WHOLE ? { applicationId: null } : app ? { application: { code: app } } : {}),
    AND: q ? q.split(/\s+/).map((w) => ({ OR: [{ title: hasText(w) }, { body: hasText(w) }, { application: { name: hasText(w) } }] })) : [],
  };
  const [v, docs, found, all, kinds, apps] = await Promise.all([
    getVocab(),
    prisma.document.findMany({ where, omit: { body: true }, include: { application: { select: { code: true, name: true, archivedAt: true } } }, orderBy: [{ describesOn: "desc" }, { title: "asc" }], take: SHOWN }),
    prisma.document.count({ where }),
    prisma.document.count({ where: live }),
    prisma.document.groupBy({ by: ["kind"], where: live, _count: { _all: true } }),
    prisma.application.findMany({ where: { documents: { some: live } }, select: { code: true, name: true, _count: { select: { documents: { where: live } } } }, orderBy: { name: "asc" } }),
  ]);
  const n = (k: DocKind) => kinds.find((x) => x.kind === k)?._count._all ?? 0;
  const [added, replaced, same] = [sp.added, sp.replaced, sp.same].map((x) => Number(firstParam(x)) || 0) as [number, number, number];
  return (
    <div>
      <PageHeader eyebrow="Library" title="Documents" sub={`Notes, repository evaluations and decisions, about one ${v.application.toLowerCase()} or all of them.`} right={<AdminEditLink href="/documents/new" label="+ Add a document" />} />
      {added + replaced + same > 0 && (
        <p role="status" className="mb-5 rounded-[10px] border border-ok-line bg-ok-bg px-4 py-3 text-[14px] text-ok-ink">
          {[added && `${added} added`, replaced && `${replaced} replaced by a newer copy`, same && `${same} unchanged`].filter(Boolean).join(", ")}.
        </p>
      )}
      {all === 0 ? (
        <Empty>Nothing here yet. Paste your notes about an app, or drop in the Markdown files from a repository evaluation.</Empty>
      ) : (
        <>
          <FilterBar
            params={Object.fromEntries(Object.entries(plainParams(sp)).filter(([k]) => !["added", "replaced", "same"].includes(k)))}
            search={{ key: "q", placeholder: "Search inside documents", value: q }}
            filters={[
              { key: "app", label: "Application", value: app, options: [{ value: WHOLE, label: "Whole portfolio" }, ...apps.map((a) => ({ value: a.code, label: a.name, count: a._count.documents }))] },
              { key: "kind", label: "Kind", value: kind ?? "", options: DOC_KINDS.filter(n).map((k) => ({ value: k, label: DOC_KIND_LABEL[k], count: n(k) })) },
              { key: "status", label: "Status", value: status, options: [{ value: "draft", label: "Draft" }, { value: "confirmed", label: "Confirmed" }] },
            ]}
            shown={`${found} of ${plural(all, "document")}`}
          />
          {docs.length === 0 && <Empty>No documents match.</Empty>}
          {docs.length > 0 && (
            <ul className="panel divide-y divide-line">
              {docs.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
                  <div className="min-w-0 flex-[1_1_320px]">
                    <Link href={`/documents/${d.id}`} className="text-[15px] font-medium hover:text-accent-ink">{d.title}</Link>
                    <div className="text-[13px] text-mute">
                      {d.application && !d.application.archivedAt ? <Link href={appHref(d.application.code)} className="hover:text-ink">{d.application.name}</Link> : (d.application?.name ?? "Whole portfolio")}
                      {`, ${fullDate(d.describesOn)}`}
                    </div>
                  </div>
                  <span className="text-[13.5px] text-mute">{DOC_KIND_LABEL[d.kind]}</span>
                  <span className={d.status === "confirmed" ? "chip chip-ok" : "chip chip-warn"}>{d.status === "confirmed" ? "Confirmed" : "Draft"}</span>
                </li>
              ))}
            </ul>
          )}
          {found > SHOWN && <p className="mt-3 text-[14px] text-mute">Showing the newest {SHOWN}. Search or filter to see the rest.</p>}
        </>
      )}
    </div>
  );
}
