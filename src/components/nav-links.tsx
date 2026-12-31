"use client";

import { plural } from "@/lib/format";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import type { NavLabels } from "@/lib/vocab";

const ICON: Record<string, ReactNode> = {
  pulse: <path d="M2 8h3l2-5 3 10 2-5h2" />,
  find: <><circle cx="7" cy="7" r="4.5" /><path d="m10.5 10.5 3.5 3.5M5 7h4" /></>,
  documents: <path d="M4 2h5l3 3v9H4zM9 2v3h3M6 8.5h4M6 11h4" />,
  explore: <><circle cx="8" cy="8" r="6" /><path d="m10.5 5.5-1.5 3.5-3.5 1.5 1.5-3.5z" /></>,
  apps: <><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></>,
  tech: <path d="m8 2 6 3-6 3-6-3zM2 8l6 3 6-3M2 11l6 3 6-3" />,
  integrations: <><circle cx="4" cy="8" r="2" /><circle cx="12" cy="4" r="2" /><circle cx="12" cy="12" r="2" /><path d="m6 7 4-2M6 9l4 2" /></>,
  people: <><circle cx="6" cy="5" r="2.5" /><path d="M1.5 14c.5-3 2.3-4.5 4.5-4.5S10 11 10.5 14" /><path d="M11 3a2.5 2.5 0 0 1 0 5M12.5 9.7c1.2.6 2 2 2.2 4.3" /></>,
  import: <path d="M8 10V2M5 5l3-3 3 3M2 10v3a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-3" />,
  admin: <path d="M2 5h6M12 5h2M2 11h2M8 11h6M10 3v4M6 9v4" />,
};

export interface NavCounts {
  apps: number | null;
  openPositions: number | null;
}

export function NavLinks({ counts, labels }: { counts: NavCounts; labels: NavLabels }) {
  return <NavItems counts={counts} labels={labels} path={usePathname()} />;
}

/** The links themselves; `path` marks the active one ("" while loading). */
export function NavItems({ counts, labels, path }: { counts: NavCounts; labels: NavLabels; path: string }) {
  const look = [
    { href: "/", label: "Pulse", icon: "pulse" },
    { href: "/explore", label: "Explore", icon: "explore" },
    { href: "/applications", label: labels.applications, icon: "apps", badge: counts.apps },
    { href: "/people", label: labels.people, icon: "people", badge: counts.openPositions ? plural(counts.openPositions, "open job") : null, warn: true, also: ["/call"] },
    { href: "/technology", label: labels.technology, icon: "tech" },
    { href: "/integrations", label: labels.integrations, icon: "integrations" },
    { href: "/documents", label: "Documents", icon: "documents" },
    { href: "/find", label: "Find and report", icon: "find" },
  ];
  const keep = [
    { href: "/data", label: "Add data", icon: "import", also: ["/import"] },
    { href: "/admin", label: "Settings", icon: "admin" },
  ];
  return (
    <nav className="flex flex-none flex-col gap-0.5" aria-label="Main">
      {look.map((it) => <Item key={it.href} {...it} path={path} />)}
      <div className="mx-2.5 my-2 border-t border-line" />
      {keep.map((it) => <Item key={it.href} {...it} path={path} />)}
    </nav>
  );
}

function Item({ href, label, icon, badge, warn, also = [], path }: { href: string; label: string; icon: string; badge?: string | number | null; warn?: boolean; also?: string[]; path: string }) {
  const under = (h: string) => path === h || path.startsWith(`${h}/`);
  const on = path !== "" && (href === "/" ? path === "/" : [href, ...also].some(under));
  return (
    <Link
      href={href}
      aria-current={on ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] whitespace-nowrap ${on ? "bg-raise font-medium text-ink" : "text-mute hover:bg-raise hover:text-ink"}`}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 flex-none" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        {ICON[icon]}
      </svg>
      {label}
      {badge !== undefined && badge !== null && <span className={`ml-auto font-mono text-[11px] ${warn ? "text-watch" : "text-faint"}`}>{badge}</span>}
    </Link>
  );
}
