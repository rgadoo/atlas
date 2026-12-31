import { isAdmin } from "@/lib/admin";
import { DECISION_LABEL, NOTE_KINDS, NOTE_LABEL } from "@/lib/forms/review";
import { calendarDay } from "@/lib/scoring";
import { AddHere, InPlace } from "@/components/in-place";
import { NoteForm } from "../_forms/review-forms";
import { M } from "@/lib/metrics";
import { FIELD_LABEL, fieldLabel, showValue } from "@/lib/changes";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { getActivity, getVocab, type getAppDetail } from "@/lib/data";
import { clock, dayMonth, fullDate } from "@/lib/format";
import { ConfirmButton } from "@/components/form-kit";
import { undoChangeAction } from "../_forms/actions";
import { Panel, Sparkline } from "@/components/ui";

type Detail = NonNullable<Awaited<ReturnType<typeof getAppDetail>>>;

/** Short notes, reviews, the score over time, and every change to an app. */
export async function History({ detail }: { detail: Detail }) {
  const admin = await isAdmin();
  const { app, notes, scoreHistory } = detail;
  const [events, sets, v, fields] = await Promise.all([
    getActivity(app.id, 50),
    // Change sets that touched this app, newest first, with just this app's field changes.
    prisma.changeSet.findMany({
      where: {
        status: { in: ["applied", "undone"] },
        changes: { some: { applicationId: app.id } },
      },
      orderBy: [{ appliedAt: "desc" }, { createdAt: "desc" }],
      take: 30,
      select: {
        id: true,
        actor: true,
        status: true,
        source: true,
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
  const [undoable, reviews] = await Promise.all([
    admin ? prisma.changeSet.findMany({ where: { id: { in: sets.map((s) => s.id) }, status: "applied", source: "screen", undo: { not: Prisma.DbNull } }, select: { id: true } }).then((r) => new Set(r.map((x) => x.id))) : new Set<string>(),
    prisma.assessment.findMany({ where: { applicationId: app.id }, orderBy: [{ assessedOn: "desc" }, { createdAt: "desc" }] }),
  ]);
  const release = detail.signals.get(M.deployVersion);
  const released = (release?.detail as { deployedAt?: unknown } | null)?.deployedAt;
  const day = typeof released === "string" ? new Date(released) : null;
  const releasedAt = day && !Number.isNaN(day.getTime()) ? calendarDay(day) : null;
  const kinds = NOTE_KINDS.map((k) => ({ value: k, label: NOTE_LABEL[k] }));
  const added = new Map(fields.map((f) => [f.key, f.label]));
  const order = Object.keys(FIELD_LABEL);
  const scores = scoreHistory.map((h) => h.valueNum ?? 0);
  const all = app.rating.score === null ? scores : [...scores, app.rating.score];

  return (
    <section id="history" className="scroll-mt-4">
      <h2 className="mb-4 text-[20px] font-semibold tracking-tight">What changed</h2>
      {release?.valueText && <p className="-mt-2 mb-4 text-[15px] text-ink-2">Last release to users: version {release.valueText.replace(/^v(?=\d)/i, "")}{releasedAt ? `, on ${fullDate(releasedAt)}` : ""}.</p>}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-5">
        {(sets.length > 0 || !events.length || admin) && (
        <Panel title="Edits to this record" sub="Who changed what in Atlas, newest first">
          {sets.length === 0 ? (
            <p className="text-[13.5px] text-faint">No changes recorded yet. Imports and edits made from now on show here, field by field.</p>
          ) : (
            <ol className="-mt-1">
              {sets.map((s) => (
                <li key={s.id} className="border-b border-line py-3 last:border-0">
                  <div className="mb-1.5 flex items-baseline gap-3">
                    <span className="font-mono text-[12px] text-faint">{fullDate(calendarDay(s.appliedAt ?? s.createdAt))}, {clock(s.appliedAt ?? s.createdAt)}</span>
                    <span className="ml-auto text-[12px] text-faint">{s.actor}{s.status === "undone" ? ", undone" : ""}</span>
                    {undoable.has(s.id) && <ConfirmButton action={undoChangeAction} fields={{ id: s.id }} label="Undo" className="link cursor-pointer text-[13px]" confirm="Undo this change? What it changed goes back to how it was, on every app it touched." />}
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
        )}

        {events.length > 0 && (
        <Panel title="Events" sub="Newest first">
            <ol className="-mt-1">
              {events.map((e) => (
                <li key={e.id} className="flex gap-4 border-b border-line py-2.5 last:border-0">
                  <span className="w-24 flex-none font-mono text-[12px] text-faint">{fullDate(e.occurredAt)}</span>
                  <span className="flex-1 text-[14px]">{e.summary}</span>
                  <span className="text-[12px] text-faint">{e.actor}</span>
                </li>
              ))}
            </ol>
        </Panel>
        )}
        {reviews.length > 0 && (
          <div id="reviews" className="scroll-mt-4">
          <Panel title="Reviews" sub="Newest first">
            <ol className="-mt-1">
              {reviews.map((r) => (
                <li key={r.id} className="border-b border-line py-2.5 text-[14px] last:border-0">
                  <span className="font-medium">{fullDate(r.assessedOn)}</span>
                  <span className="text-mute">{` · understood ${r.knowledgeScore} of 100${r.timeDecision ? ` · ${DECISION_LABEL[r.timeDecision]}` : ""}${r.assessedBy ? ` · ${r.assessedBy}` : ""}`}</span>
                  {r.summary && <p className="mt-1 whitespace-pre-line text-ink-2">{r.summary}</p>}
                </li>
              ))}
            </ol>
          </Panel>
          </div>
        )}
        {scores.length > 1 && (
          <Panel title="Score over time" sub="Nightly score, last 12 weeks">
            <Sparkline values={scores} width={420} height={70} color="var(--color-accent-ink)" />
            <p className="mt-1 text-[13px] text-mute">Lowest {Math.min(...all)}, highest {Math.max(...all)}, out of 100</p>
            <div className="mt-2 flex justify-between font-mono text-[12px] text-faint">
              <span>{fullDate(scoreHistory[0]!.capturedAt)}</span>
              <span>{fullDate(scoreHistory.at(-1)!.capturedAt)}: {scores.at(-1)}{app.rating.score !== null && app.rating.score !== scores.at(-1) ? `, now ${app.rating.score}` : ""}</span>
            </div>
          </Panel>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-5">
        {(notes.length > 0 || admin) && (
        <Panel title="Short notes" sub={notes.length ? `${notes.length} total` : "One thought, question or risk at a time"}>
            <div className="flex flex-col gap-2.5">
              {notes.map((n) => {
                const shown = (<>
                  <div className="mb-1.5 flex items-center gap-2">
                    <span className={`chip ${n.kind === "question" ? "chip-warn" : n.kind === "risk" ? "chip-risk" : ""}`}>{NOTE_LABEL[n.kind]}</span>
                    <span className="font-mono text-[11.5px] text-faint">{dayMonth(n.createdAt)}</span>
                  </div>
                  <p className="text-[14px] leading-snug whitespace-pre-line">{n.body}</p>
                </>);
                return (
                  <div key={n.id} className="flex rounded-[10px] bg-well p-3">
                    {admin ? <InPlace holds label={`note: ${n.body.slice(0, 40)}`} form={<NoteForm appId={app.id} kinds={kinds} note={{ id: n.id, kind: n.kind, body: n.body }} />}>{shown}</InPlace> : <div className="min-w-0 flex-1">{shown}</div>}
                  </div>
                );
              })}
            </div>
            {admin && <AddHere label="+ Add a note" title="New note" form={<NoteForm appId={app.id} kinds={kinds} />} />}
        </Panel>
        )}
      </div>
      </div>
    </section>
  );
}
