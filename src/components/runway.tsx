import Link from "next/link";
import { lastSupportDay, supportStatus, type SupportDates } from "@/lib/scoring";
import { monthYear } from "@/lib/format";

export interface RunwayRow extends SupportDates {
  key: string;
  name: string;
  /** Where its name links to. */
  href?: string;
  sub?: string;
  target?: boolean;
  right?: React.ReactNode;
}

/** Horizontal support runway: full support (blue), security fixes only (striped amber), ended (red). */
export function Runway({ rows, today, from, to, labelWidth = 190, rightWidth = 150, showRightLabel = true }: { rows: RunwayRow[]; today: Date; from: number; to: number; labelWidth?: number; rightWidth?: number; showRightLabel?: boolean }) {
  const t0 = Date.UTC(from, 0, 1);
  const t1 = Date.UTC(to + 1, 0, 1);
  const x = (d: Date) => `${Math.min(100, Math.max(0, ((d.getTime() - t0) / (t1 - t0)) * 100))}%`;
  const years = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const stripes = "repeating-linear-gradient(135deg,#d99a2b 0 6px,#6b4a14 6px 12px)";
  return (
    <div className="overflow-x-auto">
     <div className="sm:min-w-[640px]" style={{ "--lw": `${labelWidth}px`, "--rw": `${rightWidth}px` } as React.CSSProperties}>
      <div className="hidden text-[11.5px] text-faint sm:flex">
        <div style={{ width: labelWidth }} className="flex-none" />
        <div className="relative h-5 flex-1 font-mono">
          {/* Every other year once the span is long, so the labels never run together. */}
          {years.map((y, i) =>
            years.length > 7 && i % 2 ? null : (
              <span key={y} className="absolute" style={{ left: x(new Date(Date.UTC(y, 0, 1))) }}>
                {y}
              </span>
            ),
          )}
        </div>
        {showRightLabel && <div style={{ width: rightWidth }} className="flex-none" />}
      </div>
      <div className="relative">
        {rows.map((r) => {
          const st = supportStatus(r, today);
          const last = lastSupportDay(r);
          const ended = st === "ended";
          const label =
            st === "note" ? r.supportNote : st === "unknown" ? "Confirm vendor support" : ended ? `Ended ${monthYear(last!)}` : r.target ? `Supported to ${monthYear(last!)}` : st === "cliff" ? `Ends ${monthYear(last!)}` : r.supportEnd && r.supportEnd < today ? `Security fixes to ${monthYear(last!)}` : `Supported to ${monthYear(last!)}`;
          const color = st === "note" ? "text-faint" : st === "unknown" ? "text-watch" : ended ? "text-critical" : r.target ? "text-accent-ink" : st === "cliff" || (r.supportEnd && r.supportEnd < today) ? "text-watch" : "text-good";
          return (
            <div key={r.key} className="flex items-center border-b border-line py-2 last:border-0 sm:border-0 sm:py-1.5">
              <div className="min-w-0 flex-1 pr-3 sm:w-(--lw) sm:flex-none">
                <div className="text-[14px] font-medium">{r.href ? <Link href={r.href} className="hover:text-accent-ink">{r.name}</Link> : r.name}</div>
                {r.sub && <div className="truncate text-[12px] text-mute">{r.sub}</div>}
              </div>
              <div className="relative hidden h-7 flex-1 rounded-md bg-well sm:block">
                {last && !r.target && (
                  <>
                    {/* With only a security end date, the whole span is drawn as supported. Min width keeps very old end dates visible. */}
                    <div
                      className="absolute top-1.5 h-4 min-w-[3px] rounded-l"
                      style={{ left: 0, width: x(ended ? last : (r.supportEnd ?? last)), background: ended ? "var(--color-bar-end)" : "var(--color-bar-ok)" }}
                    />
                    {r.supportEnd && r.securityEnd && r.securityEnd > r.supportEnd && !ended && (
                      <div className="absolute top-1.5 h-4 rounded-r" style={{ left: x(r.supportEnd), width: `calc(${x(r.securityEnd)} - ${x(r.supportEnd)})`, background: stripes }} />
                    )}
                  </>
                )}
                {last && r.target && (
                  <div className="absolute top-1.5 h-4 rounded border border-dashed border-accent" style={{ left: x(today), width: `calc(${x(last)} - ${x(today)})` }} />
                )}
                {!last && <div className="absolute inset-x-0 top-3 border-t border-dashed border-line-2" />}
              </div>
              {showRightLabel && <div className={`max-w-[55%] flex-none pl-3 text-right text-[12.5px] sm:w-(--rw) sm:max-w-none sm:truncate ${color}`} title={typeof label === "string" ? label : undefined}>{r.right ?? label}</div>}
            </div>
          );
        })}
        <div className="pointer-events-none absolute top-0 bottom-0 hidden sm:flex" style={{ left: labelWidth, right: showRightLabel ? rightWidth : 0 }}>
          <div className="absolute top-0 bottom-0 w-px bg-ink/70" style={{ left: x(today) }}>
            <span className="absolute -bottom-6 -translate-x-1/2 rounded bg-ink px-1.5 py-px font-mono text-[10px] text-bg">TODAY</span>
          </div>
        </div>
      </div>
      <div className="hidden h-6 sm:block" />
     </div>
    </div>
  );
}
