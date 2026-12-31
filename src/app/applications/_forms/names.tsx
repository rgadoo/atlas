import Link from "next/link";
import type { ReactNode } from "react";
import { telHref } from "@/lib/contacts";
import { Avatar } from "@/components/ui";

type Someone = { key: string; name: string; initials: string; personId: string | null; open: boolean; isPrimary: boolean; email?: string | null; phone?: string | null };

/** The people (and open positions) in one role, each linking to their own page. */
export function Names({ people, primary = "main", after }: { people: Someone[]; primary?: string; after?: (p: Someone) => ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      {people.map((p) => (
        <div key={p.key} className={`flex flex-wrap items-center gap-x-3 text-[14px] ${p.open ? "text-watch" : ""}`}>
          <Avatar name={p.name} initials={p.open ? "+" : p.initials} open={p.open} />
          {p.open ? `${p.name} · open position` : <Link href={`/people/${p.personId}`} className="hover:text-accent-ink">{p.name}</Link>}
          {p.isPrimary && people.length > 1 && <span className="text-[12.5px] text-accent-ink">{primary}</span>}
          {!p.open && p.phone && <a href={telHref(p.phone)} className="link text-[13px] whitespace-nowrap">{p.phone}</a>}
          {!p.open && p.email && <a href={`mailto:${p.email}`} className="link text-[13px] break-all">{p.email}</a>}
          {after?.(p)}
        </div>
      ))}
    </div>
  );
}
