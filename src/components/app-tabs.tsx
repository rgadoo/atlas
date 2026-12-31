"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export interface AppTab {
  /** Path below the app's own page: "" for Overview, "/people" for People. */
  sub: string;
  label: string;
  count?: number;
}

/** The app's tabs. Each is its own page under one shared header, so only the content below changes. */
export function AppTabs({ base, tabs }: { base: string; tabs: AppTab[] }) {
  // Codes may be typed in any case (/applications/bhb), so compare without case.
  const path = usePathname().toLowerCase();
  const b = base.toLowerCase();
  const here = path.startsWith(b) ? path.slice(b.length).replace(/\/$/, "") : "";
  // A document opened inside the app belongs to the Overview, where its documents are listed.
  const active = here.startsWith("/notes/") ? "" : here;
  const row = useRef<HTMLElement>(null);
  // On a phone the row is wider than the screen: the open tab is brought into view.
  useEffect(() => {
    const nav = row.current;
    const on = nav?.querySelector<HTMLElement>("[aria-current]");
    if (nav && on) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2;
  }, [active]);
  return (
    <nav ref={row} aria-label="Application sections" className="mb-5 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => {
        const on = t.sub === active || (t.sub !== "" && active.startsWith(`${t.sub}/`));
        return (
          <Link
            key={t.sub}
            href={`${base}${t.sub}`}
            scroll={false}
            aria-current={on ? "page" : undefined}
            className={`flex flex-none items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[14.5px] ${on ? "border-accent font-semibold text-ink" : "border-transparent text-mute hover:text-ink"}`}
          >
            {t.label}
            {t.count ? <span className="font-mono text-[12px] text-faint">{t.count}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}
