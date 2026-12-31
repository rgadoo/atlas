import Link from "next/link";
import { prisma } from "@/lib/db";
import { appHref, plural, shortText } from "@/lib/format";
import type { AppSummary } from "@/lib/portfolio";
import { lower, type Vocab } from "@/lib/vocab";
import { Panel } from "@/components/ui";

/** For somebody new: the few that matter most, by how critical they are and how much hangs on them. */
export async function StartHere({ apps, v }: { apps: AppSummary[]; v: Vocab }) {
  const flows = await prisma.integration.findMany({ select: { fromApplicationId: true, toApplicationId: true } });
  const links = new Map<string, Set<string>>();
  const add = (a: string | null, b: string | null) => { if (a && b && a !== b) links.set(a, (links.get(a) ?? new Set()).add(b)); };
  for (const f of flows) { add(f.fromApplicationId, f.toApplicationId); add(f.toApplicationId, f.fromApplicationId); }
  const n = (a: AppSummary) => links.get(a.id)?.size ?? 0;
  const top = apps.filter((a) => a.tier === 1 || n(a) > 1).sort((a, b) => Number(b.tier === 1) - Number(a.tier === 1) || n(b) - n(a) || a.name.localeCompare(b.name)).slice(0, 6);
  if (top.length < 3) return null;
  return (
    <Panel title="New here? Start with these" sub={`The most critical ${lower(v.applications)}, and the ones most others connect to`}>
      <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
        {top.map((a) => (
          <li key={a.id} className="border-b border-line py-3">
            <Link href={appHref(a.code)} className="text-[15px] font-semibold hover:text-accent-ink">{a.name}</Link>
            <span className="ml-2 text-[13px] text-mute">{[a.tier === 1 && "Most critical", n(a) > 0 && `connects to ${plural(n(a), "other")}`].filter(Boolean).join(", ")}</span>
            <p className="mt-0.5 text-[14px] text-ink-2">{a.description.trim() ? shortText(a.description, 130) : <span className="text-faint">Nobody has written down what it does yet.</span>}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
