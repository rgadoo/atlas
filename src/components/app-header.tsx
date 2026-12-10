import Link from "next/link";
import type { AppSummary } from "@/lib/portfolio";
import { appHref } from "@/lib/format";

export function AppHeaderSmall({ app, crumb, sub, right }: { app: AppSummary; crumb: string; sub: string; right?: React.ReactNode }) {
  return (
    <>
      <div className="mb-4 text-[13.5px] text-mute">
        <Link href="/applications" className="hover:text-ink">Applications</Link> /{" "}
        <Link href={appHref(app.code)} className="hover:text-ink">{app.name}</Link> / <span className="text-ink">{crumb}</span>
      </div>
      <div className="mb-5 flex items-center gap-4">
        <span className="flex h-12 w-12 flex-none items-center justify-center rounded-xl border border-[#2c3350] bg-[#1b1f33] font-mono text-[13px] font-semibold text-[#9aa6ff]">{app.code}</span>
        <div>
          <h1 className="text-[28px] leading-tight font-semibold tracking-tight">{app.name}</h1>
          <p className="text-[14px] text-mute">{sub}</p>
        </div>
        {right && <div className="ml-auto">{right}</div>}
      </div>
    </>
  );
}

export function Phase({ phase }: { phase: "MVP" | "Phase 2" | "Placeholder" }) {
  const cls = phase === "MVP" ? "chip-accent" : phase === "Phase 2" ? "border-[#2c3a6b] bg-[#151b33] text-[#9aa6ff]" : "border-dashed text-faint";
  return <span className={`chip text-[11px] ${cls}`}>{phase}</span>;
}
