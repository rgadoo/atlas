import { notFound } from "next/navigation";
import { getActivity, getAppDetail } from "@/lib/data";
import { dayMonth, fullDate } from "@/lib/format";
import { Panel, Sparkline } from "@/components/ui";

export default async function AppNotesPage({ params }: PageProps<"/applications/[code]/notes">) {
  const { code } = await params;
  const detail = await getAppDetail(code);
  if (!detail) notFound();
  const { app, notes, scoreHistory } = detail;
  const events = await getActivity(app.id, 50);
  const scores = scoreHistory.map((h) => h.valueNum ?? 0);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-5">
        <Panel title="Notes" sub={notes.length ? `${notes.length} total` : undefined}>
          {notes.length === 0 ? (
            <p className="text-[13.5px] text-faint">No notes yet. Interview notes, risks, questions and decisions about this app collect here.</p>
          ) : (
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
          )}
        </Panel>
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

      <Panel title="What changed" sub="Newest first">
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
  );
}
