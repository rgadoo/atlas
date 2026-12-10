import Link from "next/link";
import type { AppSummary } from "@/lib/portfolio";
import { ACTIVITY_COLOR, ACTIVITY_LABEL, BAND, appHref } from "@/lib/format";
import { AvatarStack, FlagChip, ScoreRing, Sparkline } from "./ui";

/** The one-line stack shown on cards: runtime · database · hosting. */
export function stackLine(app: AppSummary): string {
  const cur = app.stack.filter((s) => s.status === "current");
  const pickCat = (cats: string[]) => cur.filter((s) => cats.includes(s.category)).map((s) => s.name);
  return [...pickCat(["runtime"]), ...pickCat(["database"]), ...pickCat(["hosting"])].join(" · ");
}

export function AppCard({ app }: { app: AppSummary }) {
  const devs = app.people.filter((p) => p.role === "developer" && !p.open);
  const act = app.activity.status;
  return (
    <Link href={appHref(app.code)} className="panel flex flex-col gap-3 p-4 transition-colors hover:border-line-2">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 flex-none items-center justify-center overflow-hidden rounded-[10px] border border-[#2c3350] bg-[#1b1f33] font-mono text-[11px] font-semibold text-[#9aa6ff]" title={app.code}>
          {app.code}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">{app.name}</div>
          <div className="text-[12.5px] text-mute">
            {app.tier ? `Tier ${app.tier}` : "Tier not set"} · <span className={BAND[app.rating.band].text}>{BAND[app.rating.band].label}</span>
          </div>
        </div>
        <ScoreRing score={app.rating.score} band={app.rating.band} />
      </div>
      <div className="font-mono text-[12px] leading-relaxed text-ink-2">{stackLine(app)}</div>
      <div className="flex min-h-[26px] flex-wrap gap-1.5">
        {app.flags.length === 0 && (app.stack.length ? <span className="chip chip-ok">Up to date</span> : <span className="chip">No stack recorded</span>)}
        {app.flags.slice(0, 3).map((f) => (
          <FlagChip key={f.key} flag={f} />
        ))}
        {app.flags.length > 3 && <span className="chip">+{app.flags.length - 3}</span>}
      </div>
      <div className="mt-auto flex items-center gap-3 border-t border-line pt-3">
        <AvatarStack people={devs} />
        <span className="ml-auto">
          <Sparkline values={app.activity.weekly} color={ACTIVITY_COLOR[act]} />
        </span>
        <span className="w-16 text-right text-[12.5px]" style={{ color: ACTIVITY_COLOR[act] }}>
          {ACTIVITY_LABEL[act]}
        </span>
      </div>
    </Link>
  );
}
