import Link from "next/link";
import { notFound } from "next/navigation";
import { getActivity, getAppDetail } from "@/lib/data";
import { appHref, fullDate } from "@/lib/format";
import { AppTabs } from "@/components/app-tabs";
import { AppHeaderSmall } from "@/components/app-header";
import { Empty, Panel, Sparkline } from "@/components/ui";

export default async function HistoryPage({ params }: PageProps<"/applications/[code]/history">) {
  const { code } = await params;
  const detail = await getAppDetail(code);
  if (!detail) notFound();
  const { app, notes, scoreHistory } = detail;
  const events = await getActivity(app.id, 50);
  const scores = scoreHistory.map((h) => h.valueNum ?? 0);
  return (
    <div>
      <AppHeaderSmall app={app} crumb="History" sub="Score over time and everything that changed" />
      <AppTabs code={app.code} active="history" noteCount={notes.length} alert={detail.pulseAlert} />
      <div className="grid grid-cols-[1fr_360px] gap-5">
        <Panel title="What changed" sub="Newest first">
          {events.length === 0 && <Empty>Nothing recorded yet.</Empty>}
          <ul className="flex flex-col">
            {events.map((e) => (
              <li key={e.id} className="flex gap-4 border-b border-line py-3 last:border-0">
                <span className="w-28 flex-none font-mono text-[12.5px] text-faint">{fullDate(e.occurredAt)}</span>
                <span className="flex-1 text-[14px]">{e.summary}</span>
                <span className="text-[12.5px] text-mute">{e.actor}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Score" sub="Nightly score, last 12 weeks">
          {scores.length > 1 ? (
            <>
              <Sparkline values={scores} width={310} height={70} color="var(--color-accent)" />
              <div className="mt-2 flex justify-between font-mono text-[12px] text-faint">
                <span>{fullDate(scoreHistory[0]!.capturedAt)}</span>
                <span>{scores.at(-1)}</span>
              </div>
            </>
          ) : (
            <Empty>No snapshots yet. Scores are saved each night.</Empty>
          )}
          <Link href={appHref(app.code, "/pulse")} className="link mt-4 block text-[13px]">See current signals →</Link>
        </Panel>
      </div>
    </div>
  );
}
