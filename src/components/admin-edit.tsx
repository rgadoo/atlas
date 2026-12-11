import Link from "next/link";
import { isAdmin } from "@/lib/admin";

/** A button into the admin form for what a page shows, only for a browser that unlocked the admin area. */
export async function AdminEditLink({ href, label = "Edit" }: { href: string; label?: string }) {
  if (!(await isAdmin())) return null;
  return (
    <Link href={href} className="btn whitespace-nowrap">
      {label}
    </Link>
  );
}
