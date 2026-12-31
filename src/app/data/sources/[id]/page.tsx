import { pageTitle } from "@/lib/title";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { isAdmin, requireAdmin } from "@/lib/admin";
import { prisma } from "@/lib/db";
import { getToday } from "@/lib/data";
import { ago, firstParam, fullDate, plural } from "@/lib/format";
import { calendarDay } from "@/lib/scoring";
import { FEED_KIND_LABEL, FEED_KINDS, feedKindLabel, isDue, REFRESH } from "@/lib/forms/feeds";
import { uuid } from "@/lib/forms/common";
import { Fresh } from "@/components/fresh";
import { ActionForm, ConfirmButton } from "@/components/form-kit";
import { Field, INPUT } from "@/components/fields";
import { FormHeader } from "@/components/form-header";
import { Panel } from "@/components/ui";
import { deleteFeedAction, saveFeedAction } from "../../actions";

export const generateMetadata = pageTitle("Data source");

/** One place data comes from: where it is, who to ask, and every time it was used. ?edit=1 changes it; "new" adds one. */
export default async function SourcePage({ params, searchParams }: PageProps<"/data/sources/[id]">) {
  await connection();
  const { id: idParam } = await params;
  const isNew = idParam === "new";
  const id = isNew ? null : uuid(idParam);
  if (!isNew && !id) notFound();
  const editing = isNew || !!firstParam((await searchParams).edit);
  if (editing) await requireAdmin(isNew ? "/data/sources/new" : `/data/sources/${id}?edit=1`);
  const [feed, today, admin] = await Promise.all([
    id ? prisma.dataFeed.findUnique({ where: { id }, include: { changeSets: { where: { status: "applied" }, orderBy: { appliedAt: "desc" }, take: 50, include: { _count: { select: { changes: true } } }, omit: { rows: true, decisions: true, columnMap: true } } } }) : null,
    getToday(),
    isAdmin(),
  ]);
  if (!isNew && !feed) notFound();
  const section = { href: "/data", label: "Add data" };

  if (editing)
    return (
      <div className="flex max-w-[980px] flex-col gap-5">
        <FormHeader in={section} title={feed ? `Edit ${feed.name}` : "Add a source"} sub={feed ? undefined : "Anything you take data from. Only the name is needed."} />
        <Panel>
          <Fresh><ActionForm action={saveFeedAction} submit={feed ? "Save" : "Add source"} back={feed ? `/data/sources/${feed.id}` : "/data"}>
            {feed && <input type="hidden" name="id" value={feed.id} />}
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
              <Field label="Name">
                <input name="name" required maxLength={80} defaultValue={feed?.name} placeholder="Security tracker" autoComplete="off" className={INPUT} />
              </Field>
              <Field label="What it is">
                <select name="kind" defaultValue={feed?.kind ?? "spreadsheet"} className={INPUT}>
                  {FEED_KINDS.map((k) => <option key={k} value={k}>{FEED_KIND_LABEL[k]}</option>)}
                </select>
              </Field>
              <Field label="Where it is" hint="a link or folder, optional" className="sm:col-span-2">
                <input name="location" maxLength={500} defaultValue={feed?.location} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Who to ask" hint="optional">
                <input name="contact" maxLength={200} defaultValue={feed?.contact} autoComplete="off" className={INPUT} />
              </Field>
              <Field label="Refresh it" hint="Atlas says when it’s time">
                <select name="refreshDays" defaultValue={feed?.refreshDays ?? ""} className={INPUT}>
                  <option value="">No reminder</option>
                  {REFRESH.map((r) => <option key={r.days} value={r.days}>{r.label}</option>)}
                </select>
              </Field>
              <Field label="Notes" hint="optional" className="sm:col-span-2">
                <textarea name="notes" rows={3} maxLength={1000} defaultValue={feed?.notes} className={`${INPUT} resize-y leading-relaxed`} />
              </Field>
            </div>
          </ActionForm></Fresh>
        </Panel>
        {feed && (
          <Panel title="Remove">
            <p className="mb-3 text-[14px] text-mute">Takes it off the list. Everything it filled in stays.</p>
            <ConfirmButton action={deleteFeedAction} fields={{ id: feed.id }} label="Remove this source" confirm={`Remove ${feed.name} from the list of sources?`} />
          </Panel>
        )}
      </div>
    );

  const f = feed!;
  const last = f.changeSets[0]?.appliedAt ?? null;
  const facts: [string, React.ReactNode][] = [
    ["What it is", feedKindLabel(f.kind)],
    ["Where it is", /^https?:\/\//.test(f.location) ? <a key="l" href={f.location} target="_blank" rel="noopener noreferrer" className="link break-all">{f.location}</a> : f.location],
    ["Who to ask", f.contact],
    ["Refresh", REFRESH.find((r) => r.days === f.refreshDays)?.label ?? "No reminder"],
    ["Notes", f.notes && <span key="n" className="whitespace-pre-line">{f.notes}</span>],
  ];
  return (
    <div className="flex max-w-[980px] flex-col gap-5">
      <FormHeader
        in={section}
        title={<span className="inline-block first-letter:uppercase">{f.name}</span>}
        sub={isDue(f, last, today) ? <span className="text-watch">Time to refresh{last ? `: last updated ${ago(last, today)}` : ""}</span> : last ? `Last updated ${ago(last, today)}` : "No data taken from it yet"}
        right={
          <>
            <Link href={f.kind === "spreadsheet" ? `/import?source=${f.id}` : `/data/type?from=${encodeURIComponent(f.name)}`} className="btn btn-pri">{f.kind === "spreadsheet" ? "Upload a newer copy" : "Type in from it"}</Link>
            {admin && <Link href={`/data/sources/${f.id}?edit=1`} className="btn">Edit</Link>}
          </>
        }
      />
      <Panel title="About">
        <dl className="-mt-1 text-[14px]">
          {facts.map(([k, x]) => (
            <div key={k} className="grid grid-cols-[minmax(0,1fr)_minmax(0,3fr)] gap-4 border-b border-line py-2.5 last:border-0">
              <dt className="text-faint">{k}</dt>
              <dd className="break-words text-ink-2">{x || <span className="text-faint">Not recorded</span>}</dd>
            </div>
          ))}
        </dl>
      </Panel>
      <Panel title="Each time it was used">
        {f.changeSets.length === 0 ? (
          <p className="text-[14px] text-mute">Not yet.</p>
        ) : (
          <ul className="-mt-1">
            {f.changeSets.map((c) => (
              <li key={c.id} className="flex flex-wrap gap-x-4 border-b border-line py-2.5 text-[14px] last:border-0">
                <span className="w-32 text-mute">{fullDate(calendarDay(c.appliedAt!))}</span>
                <span className="flex-1">{c.source === "import" ? c.fileName : "Typed in"}</span>
                <span className="text-mute">{plural(c._count.changes, "change")}</span>
                {c.source === "import" && admin && <Link className="link" href={`/import/${c.id}`}>See what changed</Link>}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
