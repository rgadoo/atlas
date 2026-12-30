import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui";

/** The header of a page inside a section: a link back to the section, then the title. */
export function FormHeader({ in: section, title, sub, right }: { in: { href: string; label: string }; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <PageHeader
      eyebrow={
        <Link href={section.href} className="text-[13px] tracking-normal text-mute normal-case hover:text-ink">
          ← {section.label}
        </Link>
      }
      title={title}
      sub={sub}
      right={right}
    />
  );
}
