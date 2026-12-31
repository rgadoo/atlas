import { BAND } from "@/lib/format";
import type { AppSummary } from "@/lib/portfolio";
import { FACTOR_HELP, FACTOR_LABEL, type Factors } from "@/lib/scoring";
import { Panel } from "@/components/ui";

const FACTOR_COLOR = (v: number) => (v >= 70 ? "bg-good" : v >= 50 ? "bg-watch" : "bg-critical");

/** What the health score means and what it is made of: where clicking the number leads. */
export function ScoreExplained({ app }: { app: AppSummary }) {
  if (app.rating.score === null) return null;
  const factors = Object.entries(app.rating.factors) as [keyof Factors, number | null][];
  return (
    <div id="score" className="mb-7 scroll-mt-4">
      <Panel title="What the health score is made of">
        <p className="-mt-2 mb-3 text-[14px] text-ink-2"><b className="font-semibold">{app.rating.score} of 100, {BAND[app.rating.band].label.toLowerCase()}.</b> 70 or more is good, 50 to 69 needs watching, under 50 is at risk.{app.rating.held && " It is held just under good while a build, scan or library alert is failing."}</p>
        {factors.map(([k, n]) => (
          <div key={k} className="py-1.5 text-[14px]">
            <div className="flex items-center gap-3">
              <span className="w-[190px] flex-none text-ink-2">{FACTOR_LABEL[k]}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">{n !== null && <div className={`h-full ${FACTOR_COLOR(n)}`} style={{ width: `${n}%` }} />}</div>
              <span className="w-7 text-right font-mono text-[12.5px]">{n === null ? "–" : Math.round(n)}</span>
            </div>
            <div className="text-[13px] text-mute">{n === null ? `Not counted: ${FACTOR_HELP[k].missing}.` : FACTOR_HELP[k].about}</div>
          </div>
        ))}
        <p className="mt-2 text-[13px] text-mute">The score is the average of the parts that have data, so it moves when a part starts or stops counting.</p>
      </Panel>
    </div>
  );
}
