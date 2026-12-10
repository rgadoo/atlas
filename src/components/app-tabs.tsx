"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export interface AppTab {
  /** Path below the app's own page: "" for Overview, "/people" for People. */
  sub: string;
  label: string;
  count?: number;
  dot?: boolean;
}

/** The app's tabs. Each is its own page under one shared header, so only the content below changes. */
export function AppTabs({ base, tabs }: { base: string; tabs: AppTab[] }) {
  // Codes may be typed in any case (/applications/bhb), so compare without case.
  const path = usePathname().toLowerCase();
  const b = base.toLowerCase();
  const here = path.startsWith(b) ? path.slice(b.length).replace(/\/$/, "") : "";
  // Old links to /history land on Notes & history.
  const active = here === "/history" ? "/notes" : here;
  return (
    <nav aria-label="Application sections" className="mb-5 flex flex-wrap gap-1 border-b border-line">
      {tabs.map((t) => {
        const on = t.sub === active;
        return (
          <Link
            key={t.sub}
            href={`${base}${t.sub}`}
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[14.5px] ${on ? "border-accent font-semibold text-ink" : "border-transparent text-mute hover:text-ink"}`}
          >
            {t.label}
            {t.dot && <span className="dot bg-critical" aria-label="needs attention" />}
            {t.count ? <span className="font-mono text-[12px] text-faint">{t.count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
