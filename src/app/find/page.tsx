import { pageTitle } from "@/lib/title";
import Link from "next/link";
import { isAdmin } from "@/lib/admin";
import { getFacts, getSavedViews, getThings, getToday, getVocab } from "@/lib/data";
import { prisma } from "@/lib/db";
import { hasText } from "@/lib/same-text";
import { appHref, fullDate } from "@/lib/format";
import { DOC_KIND_LABEL } from "@/lib/documents";
import { STARTERS } from "@/lib/facts/fields";
import { suggest } from "@/lib/suggest";
import { ask, choices, describe, fromQuery, showFact, toQuery, unanswered, whyMatched, type FactField, type FactRow, type Question } from "@/lib/facts/query";
import { lower } from "@/lib/vocab";
import { Empty, Panel } from "@/components/ui";
import { Builder, TakeAway } from "./builder";

export const generateMetadata = pageTitle("Find and report");

/** Ask anything of everything Atlas knows: filter, choose columns, group, save, export. */
export default async function FindPage({ searchParams }: PageProps<"/find">) {
  const [sp, { fields, rows }, saved, v, admin, today] = await Promise.all([searchParams, getFacts(), getSavedViews(), getVocab(), isAdmin(), getToday()]);
  const { question: x, dropped } = fromQuery(sp, fields);
  const query = toQuery(x);
  const answer = ask(rows, fields, x);
  const same = (q: string) => toQuery(fromQuery(new URLSearchParams(q), fields).question) === query;
  const view = query ? (saved.find((s) => same(s.query)) ?? null) : null;
  const known = view ?? (query ? STARTERS.find((s) => same(s.query)) : undefined);
  // A ready-made question narrowed further keeps its name, with what was added.
  const base = known || !query ? null : ([...saved, ...STARTERS]
    .map((s) => ({ name: s.name, q: fromQuery(new URLSearchParams(s.query), fields).question }))
    .find(({ q }) => q.columns.join() === x.columns.join() && q.group === x.group && x.filters.length > q.filters.length && q.filters.every((f) => x.filters.some((g) => JSON.stringify(f) === JSON.stringify(g)))) ?? null);
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const columns = x.columns.map((c) => byKey.get(c)!);
  const docs = x.q
    ? await prisma.document.findMany({
        where: { archivedAt: null, AND: x.q.split(/\s+/).map((w) => ({ OR: [{ title: hasText(w) }, { body: hasText(w) }] })) },
        select: { id: true, title: true, kind: true, application: { select: { name: true } } },
        orderBy: { describesOn: "desc" },
        take: 6,
      })
    : [];

  // People and technologies have pages of their own: looking for one should lead there, not to a list of apps.
  const direct = x.q ? suggest(await getThings(), x.q, 6).filter((t) => t.kind === "person" || t.kind === "technology") : [];

  return (
    <div>
      <div className="mb-5">
        <h1 className="text-[28px] leading-tight sm:text-[34px] font-semibold tracking-tight">{known?.name ?? base?.name ?? "Find and report"}</h1>
        <p className="mt-1 text-[15px] text-mute print:hidden">{known?.description || (base && x.filters.filter((f) => !base.q.filters.some((g) => JSON.stringify(f) === JSON.stringify(g))).map((f) => describe(f, byKey.get(f.field)!)).join(", ")) || `Ask anything about your ${lower(v.applications)}, then save, share or download the answer.`}</p>
        <p className="mt-1 hidden text-[13px] print:block">
          {known?.description || [...x.filters.map((f) => describe(f, byKey.get(f.field)!)), x.q && `contains “${x.q}”`].filter(Boolean).join("; ") || "Every application"}. {fullDate(today)}.
        </p>
      </div>

      {dropped.length > 0 && (
        <p role="alert" className="mb-4 rounded-[10px] border border-warn-line bg-warn-bg px-4 py-3 text-[14px] text-warn-ink">
          Part of this question no longer works and was left out: {dropped.join(", ")}. The answer below may include more than you expect.
        </p>
      )}

      {rows.length === 0 ? (
        <Empty>
          No {lower(v.applications)} yet. <Link href="/data" className="link">Add your list</Link>
        </Empty>
      ) : (
        <>
          <Builder query={query} fields={fields} choices={choices(rows, fields, x)} view={view && { id: view.id, name: view.name, description: view.description, pinned: view.pinned }} admin={admin} />
          {direct.length > 0 && (
            <div className="mb-5 flex flex-wrap items-center gap-2 text-[14px] print:hidden">
              <span className="text-mute">Go to</span>
              {direct.map((t) => (
                <Link key={t.href} href={t.href} className="chip px-3 py-1.5 text-[13.5px] hover:border-faint">
                  <b className="font-semibold text-ink">{t.name}</b> {t.kind === "person" ? t.sub || "person" : "technology"}
                </Link>
              ))}
            </div>
          )}
          {!query && <Ready saved={saved} fields={fields} rows={rows} />}

          <div className="mb-3 flex flex-wrap items-center gap-3">
            <p className="text-[14px]" role="status">
              <b className="font-semibold">{answer.rows.length}</b> of {rows.length} {lower(v.applications)}
              {answer.groups && ` in ${answer.groups.length} group${answer.groups.length === 1 ? "" : "s"} by ${lower(byKey.get(x.group!)!.label)}`}
              {unanswered(rows, fields, x).map((u) => (
                <span key={u.field.key} className="text-mute">
                  . <Link href={`/find?${toQuery(u.question)}`} className="link">{u.count} more</Link> where {lower(u.field.label)} is not known
                </span>
              ))}
            </p>
            {answer.rows.length > 0 && <TakeAway query={query} />}
          </div>
          {answer.rows.length === 0 ? (
            <Empty>Nothing matches. Remove a filter, or check whether the fact is “Not known” for these apps.</Empty>
          ) : (
            <>
              {answer.groups && <Bars groups={answer.groups} field={byKey.get(x.group!)!} x={x} />}
              <Table
                sections={answer.groups?.map((g) => ({ title: showFact(byKey.get(x.group!)!, g.value), rows: g.rows })) ?? [{ title: null, rows: answer.rows }]}
                columns={columns}
                x={x}
                appLabel={v.application}
                why={x.q ? (r) => whyMatched(r, x.q, fields) : undefined}
              />
            </>
          )}
          {docs.length > 0 && (
            <Panel title="In documents and notes" className="mt-6 print:hidden">
              <ul className="-mt-1">
                {docs.map((d) => (
                  <li key={d.id} className="border-b border-line py-2.5 text-[14px] last:border-0">
                    <Link href={`/documents/${d.id}`} className="link">{d.title}</Link>
                    <span className="ml-2 text-mute">{DOC_KIND_LABEL[d.kind]}, {d.application?.name ?? "whole portfolio"}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}

function Ready({ saved, fields, rows }: { saved: { id: string; name: string; description: string; query: string }[]; fields: FactField[]; rows: FactRow[] }) {
  const card = (s: { name: string; description: string; query: string }) => {
    // A question about every app has no number worth showing.
    const n = s.query.includes("f=") ? ask(rows, fields, fromQuery(new URLSearchParams(s.query), fields).question).rows.length : null;
    return (
      <Link key={s.name} href={`/find?${s.query}`} className="panel group flex items-start gap-3 p-4 hover:border-line-2 hover:bg-panel-2">
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-semibold group-hover:text-accent-ink">{s.name}</span>
          {s.description && <span className="mt-0.5 block text-[13px] leading-snug text-mute">{s.description}</span>}
        </span>
        {n !== null && <span className="text-[20px] leading-none font-semibold text-ink-2">{n}</span>}
      </Link>
    );
  };
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3";
  return (
    <div className="mb-7 flex flex-col gap-6 print:hidden">
      {saved.length > 0 && (
        <section>
          <h2 className="mb-2.5 text-[16px] font-semibold">Saved questions</h2>
          <div className={grid}>{saved.map(card)}</div>
        </section>
      )}
      <section>
        <h2 className="mb-2.5 text-[16px] font-semibold">Ready-made questions</h2>
        <div className={grid}>{STARTERS.map(card)}</div>
      </section>
    </div>
  );
}

function Bars({ groups, field, x }: { groups: { value: string; rows: FactRow[] }[]; field: FactField; x: Question }) {
  const max = Math.max(...groups.map((g) => g.rows.length));
  return (
    <section className="panel mb-7 grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-x-10 p-5">
      {groups.map((g) => (
        <Link
          key={g.value}
          href={`/find?${toQuery({ ...x, group: null, filters: [...x.filters.filter((f) => f.field !== field.key), { field: field.key, op: "is", values: [g.value] }] })}`}
          className="group grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-1.5 text-[14px]"
        >
          <span className={`truncate group-hover:text-accent-ink ${g.value ? "" : "text-mute italic"}`}>{showFact(field, g.value)}</span>
          <b className="font-semibold">{g.rows.length}</b>
          <span className="col-span-2 mt-1 h-2 overflow-hidden rounded-full bg-raise">
            <span className="block h-full rounded-full" style={{ width: `${(g.rows.length / max) * 100}%`, background: g.value ? "var(--color-good)" : "var(--color-na)" }} />
          </span>
        </Link>
      ))}
    </section>
  );
}

/** One table even when grouped, so every group's columns line up. */
function Table({ sections, columns, x, appLabel, why }: { why?: (r: FactRow) => string | null; sections: { title: string | null; rows: FactRow[] }[]; columns: FactField[]; x: Question; appLabel: string }) {
  const head = "border-b border-line bg-panel-2 px-3 py-2.5 text-left text-[13px] font-medium whitespace-nowrap text-mute";
  const sortLink = (key: string | null, label: string) => {
    const on = x.sort === key;
    const next = toQuery({ ...x, sort: key, desc: on && key !== null && !x.desc });
    return (
      <Link href={next ? `/find?${next}` : "/find"} scroll={false} className={`hover:text-ink ${on ? "text-ink" : ""}`}>
        {label}
        {on && <span aria-hidden="true"> {x.desc ? "↓" : "↑"}</span>}
      </Link>
    );
  };
  const sorted = (key: string | null) => (x.sort === key ? (x.desc ? "descending" : "ascending") : undefined);
  return (
    <div className="overflow-x-auto rounded-[14px] border border-line bg-panel print:overflow-visible print:border-0">
      <table className="w-full border-separate border-spacing-0 text-[14px]">
        <thead>
          <tr>
            <th scope="col" aria-sort={sorted(null)} className={`${head} sticky left-0 z-10 pl-4`}>{sortLink(null, appLabel)}</th>
            {columns.map((c) => (
              <th key={c.key} scope="col" aria-sort={sorted(c.key)} title={c.help} className={head}>{sortLink(c.key, c.label)}</th>
            ))}
          </tr>
        </thead>
        {sections.map((s) => (
        <tbody key={s.title ?? ""} className="[&:last-child>tr:last-child>*]:border-b-0">
          {s.title !== null && (
            <tr>
              <th scope="rowgroup" colSpan={columns.length + 1} className="border-b border-line bg-panel px-4 pt-6 pb-2 text-left text-[16px] font-semibold">
                <span className="sticky left-4">{s.title} <span className="font-normal text-faint">{s.rows.length}</span></span>
              </th>
            </tr>
          )}
          {s.rows.map((r) => (
            <tr key={r.id} data-href={appHref(r.code)} className="group cursor-pointer">
              <th scope="row" className="sticky left-0 z-10 max-w-[260px] min-w-[180px] border-b border-line bg-panel py-2.5 pr-3 pl-4 text-left align-top font-medium group-hover:bg-raise">
                <Link href={appHref(r.code)} className="hover:text-accent-ink">{r.name}</Link>
                {why?.(r) && <span className="mt-0.5 block text-[12.5px] font-normal text-mute">{why(r)}</span>}
              </th>
              {columns.map((c) => (
                <td key={c.key} className="max-w-[320px] min-w-[90px] border-b border-line px-3 py-2.5 align-top text-ink-2 group-hover:bg-raise">
                  <Value field={c} values={r.values[c.key]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        ))}
      </table>
    </div>
  );
}

function Value({ field, values }: { field: FactField; values?: string[] }) {
  if (!values?.length) return <span className="text-faint">Not known</span>;
  if (field.kind === "link" && /^https?:\/\//.test(values[0]!))
    return (
      <a href={values[0]} target="_blank" rel="noopener noreferrer" className="link break-all">
        {values[0]!.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)}
      </a>
    );
  const text = values.map((v) => showFact(field, v)).join(", ");
  return <span className="line-clamp-3 break-words print:line-clamp-none" title={text.length > 90 ? text : undefined}>{text}</span>;
}
