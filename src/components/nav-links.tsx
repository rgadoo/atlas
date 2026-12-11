"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { NavLabels } from "@/lib/vocab";

const ICON: Record<string, ReactNode> = {
  pulse: <path d="M2 8h3l2-5 3 10 2-5h2" />,
  explore: <><circle cx="8" cy="8" r="6" /><path d="m10.5 5.5-1.5 3.5-3.5 1.5 1.5-3.5z" /></>,
  apps: <><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></>,
  tech: <path d="m8 2 6 3-6 3-6-3zM2 8l6 3 6-3M2 11l6 3 6-3" />,
  integrations: <><circle cx="4" cy="8" r="2" /><circle cx="12" cy="4" r="2" /><circle cx="12" cy="12" r="2" /><path d="m6 7 4-2M6 9l4 2" /></>,
  people: <><circle cx="6" cy="5" r="2.5" /><path d="M1.5 14c.5-3 2.3-4.5 4.5-4.5S10 11 10.5 14" /><path d="M11 3a2.5 2.5 0 0 1 0 5M12.5 9.7c1.2.6 2 2 2.2 4.3" /></>,
  import: <path d="M8 10V2M5 5l3-3 3 3M2 10v3a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3" />,
  sources: <path d="M6 2v4M10 2v4M4 6h8v2a4 4 0 0 1-8 0zM8 12v2" />,
  admin: <><rect x="3" y="7" width="10" height="7" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" /></>,
};

export interface NavCounts {
  apps: number | null;
  openPositions: number | null;
  liveSources: number | null;
}

export function NavLinks({ counts, labels }: { counts: NavCounts; labels: NavLabels }) {
  return <NavItems counts={counts} labels={labels} path={usePathname()} />;
}

/** The links themselves; `path` marks the active one ("" while loading). */
export function NavItems({ counts, labels, path }: { counts: NavCounts; labels: NavLabels; path: string }) {
  const items = [
    { href: "/", label: "Pulse", icon: "pulse" },
    { href: "/explore", label: "Explore", icon: "explore" },
    { href: "/applications", label: labels.applications, icon: "apps", badge: counts.apps },
    { href: "/technology", label: labels.technology, icon: "tech" },
    { href: "/integrations", label: labels.integrations, icon: "integrations" },
    { href: "/people", label: labels.people, icon: "people", badge: counts.openPositions ? `${counts.openPositions} open` : null, warn: true },
    { href: "/import", label: "Import", icon: "import" },
    { href: "/sources", label: "Data sources", icon: "sources", badge: counts.liveSources ? `${counts.liveSources} live` : null, live: true },
    { href: "/admin", label: "Admin", icon: "admin" },
  ];
  return (
    <nav className="flex flex-col gap-0.5" aria-label="Main">
      {items.map((it) => {
        const on = path !== "" && (it.href === "/" ? path === "/" : path.startsWith(it.href));
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={on ? "page" : undefined}
            className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] whitespace-nowrap ${on ? "bg-raise text-ink" : "text-mute hover:bg-raise hover:text-ink"}`}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 flex-none" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
              {ICON[it.icon]}
            </svg>
            {it.label}
            {it.badge !== undefined && it.badge !== null && (
              <span className={`ml-auto font-mono text-[11px] ${it.warn ? "text-watch" : it.live ? "text-active" : "text-faint"}`}>{it.badge}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
