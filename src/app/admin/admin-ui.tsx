import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui";

/**
 * The header every admin list and form uses. The breadcrumb shows where you are; a form inside a section
 * (`back` given) also gets a button back to that section's list.
 */
export function AdminHeader({ title, sub, back, right }: { title: ReactNode; sub?: ReactNode; back?: { href: string; label: string }; right?: ReactNode }) {
  const crumb = "normal-case tracking-normal text-[12.5px] text-mute hover:text-ink";
  return (
    <PageHeader
      eyebrow={
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5">
          <Link href="/admin" className={crumb}>
            Admin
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
        (right || back) && (
          <>
            {right}
            {back && (
              <Link href={back.href} className="btn whitespace-nowrap">
                ← {back.label}
              </Link>
            )}
          </>
        )
      }
    />
  );
}

/** A green note after something was added (the page is opened with ?added=1). */
export function AddedNote({ show, children }: { show: boolean; children: ReactNode }) {
  if (!show) return null;
  return (
    <div role="status" className="mb-5 rounded-[10px] border border-ok-line bg-ok-bg px-4 py-3 text-[13.5px] text-ok-ink">
      {children}
    </div>
  );
}

/** The table on each admin list page. */
export function AdminTable({ head, children, empty }: { head: string[]; children: ReactNode; empty?: ReactNode }) {
  return (
    <section className="panel overflow-hidden">
      <table className="w-full text-[13.5px]">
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
