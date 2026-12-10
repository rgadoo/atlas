import Link from "next/link";
import type { AppSummary } from "@/lib/portfolio";
import { ACTIVITY_COLOR, ACTIVITY_LABEL, BAND, appHref } from "@/lib/format";
import { SUPPORT_BAND, type SupportBand } from "@/lib/rows";
import { AvatarStack, FlagChip, ScoreRing, Sparkline } from "./ui";

/** The one-line stack shown on cards: runtime · database · hosting. */
export function stackLine(app: AppSummary): string {
  const cur = app.stack.filter((s) => s.status === "current");
  const pickCat = (cats: string[]) => cur.filter((s) => cats.includes(s.category)).map((s) => s.name);
  const main = [...pickCat(["runtime"]), ...pickCat(["database"]), ...pickCat(["hosting"])];
  return (main.length ? main : cur.map((s) => s.name)).join(" · ");
}

const TONE_ORDER = { risk: 0, warn: 1, info: 2 } as const;

/** One app as a card. Only what is known is shown: no score ring until scored, no activity until a repo is linked. */
export function AppCard({ app, support }: { app: AppSummary; support: SupportBand }) {
  const devs = app.people.filter((p) => p.role === "developer" && !p.open);
  const manager = app.people.find((p) => p.role === "dev_manager" && !p.open)?.name;
  const act = app.activity.status;
  // Cards show real risks only; gaps such as "no architect" live on the app page and in filters.
  const flags = app.flags.filter((f) => f.tone !== "info").sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
  const sup = SUPPORT_BAND[support];
  const stack = stackLine(app);
  return (
    <Link href={appHref(app.code)} className="panel flex flex-col gap-3 p-4 transition-colors hover:border-line-2">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 flex-none items-center justify-center overflow-hidden rounded-[10px] border border-[#2c3350] bg-[#1b1f33] font-mono text-[11px] font-semibold text-[#9aa6ff]" title={app.code}>
          {app.code}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] font-semibold">{app.name}</div>
          <div className="text-[12.5px] text-mute">
            {app.tier ? `Tier ${app.tier}` : "Tier not set"}
            {app.rating.score !== null && (
              <>
                {" "}· <span className={BAND[app.rating.band].text}>{BAND[app.rating.band].label}</span>
              </>
            )}
          </div>
        </div>
        {app.rating.score !== null ? <ScoreRing score={app.rating.score} band={app.rating.band} /> : <span className={sup.chip}>{sup.label}</span>}
      </div>
      <div className="font-mono text-[12px] leading-relaxed text-ink-2">{stack || <span className="text-faint">No stack recorded</span>}</div>
      {flags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {flags.slice(0, 3).map((f) => (
            <FlagChip key={f.key} flag={f} />
          ))}
          {flags.length > 3 && <span className="chip">+{flags.length - 3}</span>}
        </div>
      )}
      {(app.links.repository || devs.length > 0 || manager) && (
        <div className="mt-auto flex items-center gap-3 border-t border-line pt-3">
          {devs.length > 0 ? <AvatarStack people={devs} /> : manager ? <span className="text-[12.5px] text-mute">Dev manager · <span className="text-ink-2">{manager}</span></span> : null}
          {app.links.repository && (
            <>
              <span className="ml-auto">
                <Sparkline values={app.activity.weekly} color={ACTIVITY_COLOR[act]} />
              </span>
              <span className="w-16 text-right text-[12.5px]" style={{ color: ACTIVITY_COLOR[act] }}>
                {ACTIVITY_LABEL[act]}
              </span>
            </>
          )}
        </div>
      )}
    </Link>
  );
}
