import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui";

/**
 * The header every settings page uses. The breadcrumb shows where you are and leads back.
 */
export function AdminHeader({ title, sub, back, right }: { title: ReactNode; sub?: ReactNode; back?: { href: string; label: string }; right?: ReactNode }) {
  const crumb = "normal-case tracking-normal text-[12.5px] text-mute hover:text-ink";
  return (
    <PageHeader
      eyebrow={
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5">
          <Link href="/admin" className={crumb}>
            Settings
          </Link>
          {back && (
            <>
              <span aria-hidden="true">/</span>
              <Link href={back.href} className={crumb}>
                {back.label}
              </Link>
            </>
          )}
        </nav>
      }
      title={title}
      sub={sub}
      right={
        right
      }
    />
  );
}

/** The table on each settings list page. */
export function AdminTable({ head, children, empty }: { head: string[]; children: ReactNode; empty?: ReactNode }) {
  return (
    <section className="panel overflow-x-auto">
      <table className="w-full min-w-[520px] text-[13.5px]">
        <thead>
          <tr className="border-b border-line text-left text-[12px] text-faint">
            {head.map((h, i) => (
              <th key={i} className="px-4 py-2.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {empty}
    </section>
  );
}

/** A table row that opens its edit page; the first cell holds the link so keyboards can reach it. */
export const ROW = "border-b border-line last:border-0 hover:bg-panel-2";
export const CELL = "px-4 py-2.5 align-middle";
