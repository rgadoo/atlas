import { notFound } from "next/navigation";
import { FIELD_LABEL, fieldLabel, showValue } from "@/lib/changes";
import { prisma } from "@/lib/db";
import { getActivity, getAppDetail, getVocab } from "@/lib/data";
import { dayMonth, fullDate } from "@/lib/format";
import { Panel, Sparkline } from "@/components/ui";
import { DocumentList } from "@/components/document-list";

export default async function AppNotesPage({ params }: PageProps<"/applications/[code]/notes">) {
  const { code } = await params;
  const detail = await getAppDetail(code);
  if (!detail) notFound();
  const { app, notes, documents, scoreHistory } = detail;
  const [events, sets, v, fields] = await Promise.all([
    getActivity(app.id, 50),
    // Change sets that touched this app, newest first, with just this app's field changes.
    prisma.changeSet.findMany({
      where: {
        status: "applied",
        changes: { some: { applicationId: app.id } },
      },
      orderBy: [{ appliedAt: "desc" }, { createdAt: "desc" }],
      take: 30,
      select: {
        id: true,
        actor: true,
        appliedAt: true,
        createdAt: true,
        changes: {
          where: { applicationId: app.id },
          orderBy: { createdAt: "asc" },
        },
      },
    }),
    getVocab(),
    prisma.customField.findMany({ select: { key: true, label: true } }),
  ]);
  const added = new Map(fields.map((f) => [f.key, f.label]));
  const order = Object.keys(FIELD_LABEL);
  const scores = scoreHistory.map((h) => h.valueNum ?? 0);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-5">
        <DocumentList docs={documents} code={app.code} />
        {notes.length > 0 && (
        <Panel title="Short notes" sub={`${notes.length} total`}>
            <div className="flex flex-col gap-2.5">
              {notes.map((n) => (
                <div key={n.id} className="rounded-[10px] bg-well p-3">
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className={`chip capitalize ${n.kind === "question" ? "chip-warn" : n.kind === "risk" ? "chip-risk" : ""}`}>{n.kind}</span>
                    <span className="font-mono text-[11.5px] text-faint">{dayMonth(n.createdAt)}</span>
                  </div>
                  <p className="text-[14px] leading-snug">{n.body}</p>
                </div>
              ))}
            </div>
        </Panel>
        )}
        {scores.length > 1 && (
          <Panel title="Score over time" sub="Nightly score, last 12 weeks">
            <Sparkline values={scores} width={420} height={70} color="var(--color-accent)" />
            <div className="mt-2 flex justify-between font-mono text-[12px] text-faint">
              <span>{fullDate(scoreHistory[0]!.capturedAt)}</span>
              <span>now {scores.at(-1)}</span>
            </div>
          </Panel>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Field history" sub="Every change to this app's details, newest first">
          {sets.length === 0 ? (
            <p className="text-[13.5px] text-faint">No changes recorded yet. Imports and edits made from now on show here, field by field.</p>
          ) : (
            <ol className="-mt-1">
              {sets.map((s) => (
                <li key={s.id} className="border-b border-line py-3 last:border-0">
                  <div className="mb-1.5 flex items-baseline gap-3">
                    <span className="font-mono text-[12px] text-faint">{fullDate(s.appliedAt ?? s.createdAt)}</span>
                    <span className="ml-auto text-[12px] text-faint">{s.actor}</span>
                  </div>
                  <dl className="grid grid-cols-[150px_1fr] gap-x-3 gap-y-1 text-[13.5px]">
                    {[...s.changes]
                      .sort((x, y) => order.indexOf(x.field) - order.indexOf(y.field))
                      .map((c) => {
                        const was = showValue(c.field, c.oldValue);
                        const now = showValue(c.field, c.newValue);
                        return (
                          <div key={c.id} className="contents">
                            <dt className="text-mute">{fieldLabel(c.field, v, added)}</dt>
                            <dd className="min-w-0">
                              {was !== null && <span className="text-faint line-through decoration-line-2">{was}</span>}
                              {was !== null && <span className="mx-1.5 text-faint">→</span>}
                              {now !== null ? <span className="text-ink">{now}</span> : <span className="text-faint italic">cleared</span>}
                            </dd>
                          </div>
                        );
                      })}
                  </dl>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel title="Activity" sub="Newest first">
          {events.length === 0 ? (
            <p className="text-[13.5px] text-faint">Nothing recorded yet.</p>
          ) : (
            <ol className="-mt-1">
              {events.map((e) => (
                <li key={e.id} className="flex gap-4 border-b border-line py-2.5 last:border-0">
                  <span className="w-24 flex-none font-mono text-[12px] text-faint">{fullDate(e.occurredAt)}</span>
                  <span className="flex-1 text-[14px]">{e.summary}</span>
                  <span className="text-[12px] text-faint">{e.actor}</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </div>
  );
}
