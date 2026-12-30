"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** The admin sections, one row of tabs on every admin page. A section stays marked on its add and edit pages. */
export function AdminTabs({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav aria-label="Settings sections" className="mb-6 flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_var(--color-line)] [scrollbar-width:none]">
      {items.map((t) => {
        const on = t.href === "/admin" ? path === "/admin" : path === t.href || path.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`flex-none border-b-2 px-3 py-2.5 text-[14px] whitespace-nowrap ${on ? "border-accent font-semibold text-ink" : "border-transparent text-mute hover:text-ink"}`}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
