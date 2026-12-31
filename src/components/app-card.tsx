import Link from "next/link";
import { firstContact } from "@/lib/attention";
import { tierText } from "@/lib/contacts";
import type { AppSummary } from "@/lib/portfolio";
import { appHref, shortText } from "@/lib/format";
import { lower, roleLabel, type Vocab } from "@/lib/vocab";

/** The one-line stack shown on cards: runtime · database · hosting. */
export function stackLine(app: AppSummary): string {
  const cur = app.stack.filter((s) => s.status === "current");
  const pickCat = (cats: string[]) => cur.filter((s) => cats.includes(s.category)).map((s) => s.name);
  const main = [...pickCat(["runtime"]), ...pickCat(["database"]), ...pickCat(["hosting"])];
  return (main.length ? main : cur.map((s) => s.name)).join(" · ");
}

/** One app at a glance: what it does, what it is built with, who to ask. How it is doing is on its Health tab. */
export function AppCard({ app, v }: { app: AppSummary; v: Vocab }) {
  const call = firstContact(app);
  const stack = stackLine(app);
  return (
    <Link href={appHref(app.code)} className="panel flex flex-col gap-3 p-4 transition-colors hover:border-line-2">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 flex-none items-center justify-center overflow-hidden rounded-[10px] border border-code-line bg-code-bg font-mono text-[11px] font-semibold text-code-ink" aria-hidden="true">
          {app.code}
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] leading-snug font-semibold">{app.name}</div>
          <div className="text-[13px] text-mute">{tierText(app.tier)}</div>
        </div>
      </div>
      <p className="text-[14px] leading-relaxed text-ink-2">{app.description.trim() ? shortText(app.description, 110) : <span className="text-faint">Nobody has written down what it does yet.</span>}</p>
      {stack && <div className="text-[13px] leading-relaxed text-mute">{stack}</div>}
      <div className="mt-auto border-t border-line pt-3 text-[13.5px] text-mute">
        {call ? <>Ask <span className="font-medium text-ink-2">{call.name}</span>, {lower(roleLabel(v, call.role))}</> : "Nobody named to ask"}
      </div>
    </Link>
  );
}
